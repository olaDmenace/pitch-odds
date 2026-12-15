// Live match tick as a Supabase Edge Function — the reliable clock GitHub's cron never was.
//
// Scheduled by pg_cron (migration 0030) every 5 minutes. Mirrors model/scripts/live_tick.py:
//   1. Sweep: any live_state row whose match is already FINISHED gets its final state.
//   2. Window: matches kicking off [now-3h, now+10m], plus laggards back to 12h, not FINISHED.
//   3. One football-data /v4/matches?ids= call; live_state + live_probs updated; matches
//      that reached FINISHED are closed (status/score/winner) immediately.
//   4. Score the predictions and settle the slips for anything that finished (postmatch.ts),
//      right here: the public record must not depend on GitHub being up. Runs whenever a
//      match closed, and once an hour regardless to catch results that arrived another way.
//   0b. Daily self-heal (daily.ts): past 06:00 UTC with no model run today means GitHub's
//      cron skipped the daily pipeline, so dispatch pipeline.yml (needs the vault token).
//   0c. Weekly digest (weekly.ts): Monday from 08:00 UTC, dispatch weekly.yml unless this
//      week's digest is already claimed in ops_state.
//   5. If anything closed AND a GITHUB_DISPATCH_TOKEN secret exists, dispatch the `live`
//      workflow for what still lives in Python (Telegram receipts, result pushes). Its own
//      scoring and settlement steps are then no-ops: both are idempotent.
//
// Config lives in Vault, read through public.get_config (service_role-only, migration 0031):
//   tick_secret (required — pg_cron sends it as the x-tick-secret header),
//   football_data_api_key (required),
//   github_dispatch_token (optional — fine-grained PAT, actions:write, enables dispatch).
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are injected automatically. No dashboard
// secrets to configure — everything ships via SQL.

import {
  HEAL_FROM_HOUR_UTC,
  HEAL_STATE_KEY,
  nextHealState,
  shouldHealDaily,
  utcDay,
  type HealState,
} from './daily.ts'
import {
  DIGEST_DISPATCH_KEY,
  DIGEST_STATE_KEY,
  inDigestWindow,
  nextDispatchState,
  shouldDispatchDigest,
  type DigestState,
  type DispatchState,
} from './weekly.ts'
import { runPostMatch, type Db } from './postmatch.ts'

const FULL_TIME = 90.0
const MAX_GOALS = 10
const LIVE_STATUSES = new Set(['IN_PLAY', 'PAUSED'])
const GITHUB_REPO = 'olaDmenace/pitch-odds'
const SITE = 'https://pitchodds.app'
const CHANNEL = '@pitchOddsPredictions'

type MatchRow = { id: number; utc_date: string; status: string }
type FdMatch = {
  id: number
  status: string
  utcDate: string
  score?: {
    winner?: string | null
    duration?: string | null
    fullTime?: Goals
    regularTime?: Goals
    extraTime?: Goals
    penalties?: Goals
  }
}
type Goals = { home?: number | null; away?: number | null }

// Faithful port of pitchodds.ingest.mappers.ninety_minute_score - change one, change both.
// football-data's fullTime is the FINAL score: after extra time or a shoot-out it includes
// those goals, but 1X2 / Over-Under / BTTS all settle on 90 minutes.
function ninetyMinuteScore(score: FdMatch['score']): [number | null, number | null] {
  const full = score?.fullTime ?? {}
  let home = full.home ?? null
  let away = full.away ?? null
  const duration = score?.duration ?? null
  if (duration === null || duration === 'REGULAR') return [home, away]
  const regular = score?.regularTime ?? {}
  if (regular.home != null && regular.away != null) return [regular.home, regular.away]
  if (home === null || away === null) return [home, away]
  for (const extra of [score?.extraTime, score?.penalties]) {
    home -= extra?.home ?? 0
    away -= extra?.away ?? 0
  }
  return [Math.max(home, 0), Math.max(away, 0)]
}

function poissonPmf(lam: number, k: number): number {
  let p = Math.exp(-lam)
  for (let i = 1; i <= k; i++) p *= lam / i
  return p
}

// Faithful port of pitchodds.inplay.inplay_1x2.
function inplay1x2(
  lambdaHome: number,
  lambdaAway: number,
  minute: number,
  homeGoals: number,
  awayGoals: number
): [number, number, number] {
  const remaining = Math.max(0, (FULL_TIME - minute) / FULL_TIME)
  const lh = lambdaHome * remaining
  const la = lambdaAway * remaining
  let pHome = 0,
    pDraw = 0,
    pAway = 0
  for (let i = 0; i <= MAX_GOALS; i++) {
    const pi = poissonPmf(lh, i)
    for (let j = 0; j <= MAX_GOALS; j++) {
      const p = pi * poissonPmf(la, j)
      const th = homeGoals + i
      const ta = awayGoals + j
      if (th > ta) pHome += p
      else if (th === ta) pDraw += p
      else pAway += p
    }
  }
  const norm = pHome + pDraw + pAway
  return [pHome / norm, pDraw / norm, pAway / norm]
}

// Faithful port of pitchodds.inplay.estimate_minute.
function estimateMinute(elapsedMinutes: number, status: string): number {
  if (status === 'PAUSED') return 45
  const minute = elapsedMinutes > 60 ? elapsedMinutes - 15 : elapsedMinutes
  return Math.floor(Math.max(0, Math.min(FULL_TIME, minute)))
}

function currentScore(m: FdMatch): [number, number] {
  // A finished match shows its 90-minute score, the one every market settled on.
  const [h, a] = m.status === 'FINISHED' ? ninetyMinuteScore(m.score) : [m.score?.fullTime?.home, m.score?.fullTime?.away]
  return [h ?? 0, a ?? 0]
}

async function rest(
  base: string,
  key: string,
  path: string,
  init?: RequestInit
): Promise<Response> {
  return await fetch(`${base}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  })
}

async function select<T>(base: string, key: string, path: string): Promise<T[]> {
  const res = await rest(base, key, path)
  if (!res.ok) throw new Error(`select ${path}: ${res.status} ${await res.text()}`)
  return (await res.json()) as T[]
}

async function upsert(
  base: string,
  key: string,
  table: string,
  onConflict: string,
  rows: unknown[]
): Promise<void> {
  if (rows.length === 0) return
  const res = await rest(base, key, `${table}?on_conflict=${onConflict}`, {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify(rows),
  })
  if (!res.ok) throw new Error(`upsert ${table}: ${res.status} ${await res.text()}`)
}

async function config(base: string, key: string, name: string): Promise<string | null> {
  const res = await rest(base, key, 'rpc/get_config', {
    method: 'POST',
    body: JSON.stringify({ secret_name: name }),
  })
  if (!res.ok) return null
  const v = await res.json()
  return typeof v === 'string' && v.length > 0 ? v : null
}

// Kickoff alerts to the public channel, ported from post_telegram.py kickoff mode. The tick
// runs every 5 minutes, so a 5-minute slice exactly 2h before kickoff alerts each match
// once — pg_cron's punctuality (observed sub-second) is what makes slicing safe. This runs
// on EVERY tick, before any early return: alerts must fire even when nothing is in play.
async function kickoffAlerts(base: string, key: string, now: Date, log: string[]): Promise<void> {
  const from = new Date(now.getTime() + 120 * 60_000)
  const to = new Date(now.getTime() + 125 * 60_000)
  const matches = await select<{
    id: number
    home_team_id: number | null
    away_team_id: number | null
    utc_date: string
  }>(
    base,
    key,
    `matches?select=id,home_team_id,away_team_id,utc_date&status=in.(SCHEDULED,TIMED)&utc_date=gte.${from.toISOString()}&utc_date=lt.${to.toISOString()}&order=utc_date&limit=20`
  )
  if (matches.length === 0) return
  const token = await config(base, key, 'telegram_bot_token')
  if (!token) log.push('kickoff: telegram_bot_token not in vault')
  const ids = matches.map((m) => m.id)
  const preds = await select<{ match_id: number; p_home: number; p_draw: number; p_away: number }>(
    base,
    key,
    `predictions?select=match_id,p_home,p_draw,p_away&match_id=in.(${ids.join(',')})&order=id.desc&limit=200`
  )
  const latest = new Map<number, { p_home: number; p_draw: number; p_away: number }>()
  for (const p of preds) if (!latest.has(p.match_id)) latest.set(p.match_id, p)
  const teamIds = [
    ...new Set(matches.flatMap((m) => [m.home_team_id, m.away_team_id]).filter(Boolean)),
  ] as number[]
  const teams = await select<{ id: number; name: string; short_name: string | null }>(
    base,
    key,
    `teams?select=id,name,short_name&id=in.(${teamIds.join(',')})`
  )
  const nm = new Map(teams.map((t) => [t.id, t.short_name ?? t.name]))
  const hhmmOf = (iso: string) => {
    const when = new Date(iso)
    return `${String(when.getUTCHours()).padStart(2, '0')}:${String(when.getUTCMinutes()).padStart(2, '0')}`
  }
  if (token) {
    const pct = (x: number) => `${Math.round(x * 100)}%`
    const lines = ['<b>Kicking off soon</b> ⏱']
    for (const m of matches) {
      const p = latest.get(m.id)
      const home = nm.get(m.home_team_id ?? -1) ?? '?'
      const away = nm.get(m.away_team_id ?? -1) ?? '?'
      lines.push(
        `⚽ <b>${home}</b> vs <b>${away}</b> (${hhmmOf(m.utc_date)} UTC)` +
          (p
            ? `\n   ${pct(p.p_home)} / ${pct(p.p_draw)} / ${pct(p.p_away)} · <a href="${SITE}/match/${m.id}">the model's read</a>`
            : '')
      )
    }
    lines.push('\nCalibrated probabilities — never betting advice.')
    const resp = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: CHANNEL,
        text: lines.join('\n'),
        parse_mode: 'HTML',
        disable_web_page_preview: true,
      }),
    })
    log.push(
      resp.ok ? `kickoff alert: ${matches.length} match(es)` : `kickoff post failed ${resp.status}`
    )
  }

  // Personal kickoff PUSH to entitled followers (Pro subs, admins, running passes) — the
  // same 5-minute slice means each match pushes exactly once, minute-accurate. The python
  // batch job remains as fallback only; this is the authoritative path.
  try {
    const follows = await select<{ profile_id: string; team_id: number }>(
      base,
      key,
      `team_follows?select=profile_id,team_id&team_id=in.(${teamIds.join(',')})`
    )
    if (follows.length === 0) return
    const pids = [...new Set(follows.map((f) => f.profile_id))]
    const inList = pids.join(',')
    const nowIso = now.toISOString()
    const subs = await select<{ profile_id: string; current_period_end: string | null }>(
      base,
      key,
      `subscriptions?select=profile_id,current_period_end&status=in.(active,trialing)&profile_id=in.(${inList})`
    )
    const entitled = new Set(
      subs
        .filter((s) => !s.current_period_end || s.current_period_end > nowIso)
        .map((s) => s.profile_id)
    )
    const profs = await select<{ id: string; role: string; pro_pass_until: string | null }>(
      base,
      key,
      `profiles?select=id,role,pro_pass_until&id=in.(${inList})`
    )
    for (const p of profs) {
      if (p.role === 'admin' || (p.pro_pass_until && p.pro_pass_until > nowIso)) entitled.add(p.id)
    }
    const entitledPids = pids.filter((p) => entitled.has(p))
    if (entitledPids.length === 0) return
    const tokens = await select<{ token: string; profile_id: string }>(
      base,
      key,
      `push_tokens?select=token,profile_id&profile_id=in.(${entitledPids.join(',')})`
    )
    const byProfile = new Map<string, string[]>()
    for (const t of tokens) {
      const l = byProfile.get(t.profile_id) ?? []
      l.push(t.token)
      byProfile.set(t.profile_id, l)
    }
    const messages: Record<string, unknown>[] = []
    for (const m of matches) {
      const title = `${nm.get(m.home_team_id ?? -1) ?? '?'} vs ${nm.get(m.away_team_id ?? -1) ?? '?'}`
      for (const f of follows) {
        if (f.team_id === m.home_team_id || f.team_id === m.away_team_id) {
          for (const tok of byProfile.get(f.profile_id) ?? []) {
            messages.push({
              to: tok,
              title,
              body: `Kicks off ${hhmmOf(m.utc_date)} UTC — see the model's read first.`,
              data: { url: `${SITE}/match/${m.id}` },
              sound: 'default',
            })
          }
        }
      }
    }
    for (let i = 0; i < messages.length; i += 100) {
      const pr = await fetch('https://exp.host/--/api/v2/push/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(messages.slice(i, i + 100)),
      })
      if (!pr.ok) {
        log.push(`kickoff push failed ${pr.status}`)
        return
      }
    }
    if (messages.length > 0) log.push(`kickoff push: ${messages.length} notification(s)`)
  } catch (e) {
    log.push(`kickoff push error: ${String(e)}`) // push is best-effort; never break the tick
  }
}

// Start a workflow on main. Returns GitHub's status code; 204 means accepted.
async function dispatchWorkflow(
  token: string,
  workflow: string,
  inputs?: Record<string, string>
): Promise<number> {
  const res = await fetch(
    `https://api.github.com/repos/${GITHUB_REPO}/actions/workflows/${workflow}/dispatches`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ ref: 'main', ...(inputs ? { inputs } : {}) }),
    }
  )
  return res.status
}

// Send Monday's digest on time. See weekly.ts for the rule and for what stops a double send.
async function weeklyDigest(base: string, key: string, now: Date, log: string[]): Promise<void> {
  if (!inDigestWindow(now)) return // cheap exit before any query
  const rows = await select<{ key: string; value: unknown }>(
    base,
    key,
    `ops_state?select=key,value&key=in.(${DIGEST_STATE_KEY},${DIGEST_DISPATCH_KEY})`
  )
  const stored = (k: string) => rows.find((r) => r.key === k)?.value ?? null
  const sent = stored(DIGEST_STATE_KEY) as DigestState | null
  const state = stored(DIGEST_DISPATCH_KEY) as DispatchState | null
  if (!shouldDispatchDigest(now, sent, state)) return
  const gh = await config(base, key, 'github_dispatch_token')
  if (!gh) {
    log.push('weekly digest due, but no github_dispatch_token to dispatch it')
    return
  }
  const status = await dispatchWorkflow(gh, 'weekly.yml', { only: 'all' })
  if (status !== 204) {
    log.push(`weekly digest: dispatch failed ${status}`) // not recorded, so the next tick retries
    return
  }
  const next = nextDispatchState(now, state)
  await upsert(base, key, 'ops_state', 'key', [
    { key: DIGEST_DISPATCH_KEY, value: next, updated_at: now.toISOString() },
  ])
  log.push(`weekly digest due: dispatched weekly.yml (attempt ${next.count} this week)`)
}

// Dispatch the full pipeline when the daily run never happened. See daily.ts for the rule.
async function healDaily(base: string, key: string, now: Date, log: string[]): Promise<void> {
  if (now.getUTCHours() < HEAL_FROM_HOUR_UTC) return // cheap exit before any query
  const ran = await select<{ id: number }>(
    base,
    key,
    `model_runs?select=id&run_at=gte.${utcDay(now)}T00:00:00Z&limit=1`
  )
  const stored = await select<{ value: HealState }>(
    base,
    key,
    `ops_state?select=value&key=eq.${HEAL_STATE_KEY}`
  )
  const state = stored[0]?.value ?? null
  if (!shouldHealDaily(now, ran.length > 0, state)) return
  const gh = await config(base, key, 'github_dispatch_token')
  if (!gh) {
    log.push('daily run missing, but no github_dispatch_token to dispatch it')
    return
  }
  const status = await dispatchWorkflow(gh, 'pipeline.yml')
  if (status !== 204) {
    log.push(`daily heal: dispatch failed ${status}`) // not recorded, so the next tick retries
    return
  }
  const next = nextHealState(now, state)
  await upsert(base, key, 'ops_state', 'key', [
    { key: HEAL_STATE_KEY, value: next, updated_at: now.toISOString() },
  ])
  log.push(`daily run missing: dispatched pipeline.yml (attempt ${next.count} today)`)
}

Deno.serve(async (req: Request) => {
  const base = Deno.env.get('SUPABASE_URL')!
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  const secret = await config(base, key, 'tick_secret')
  if (!secret || req.headers.get('x-tick-secret') !== secret) {
    return new Response('forbidden', { status: 403 })
  }
  const fdKey = await config(base, key, 'football_data_api_key')
  if (!fdKey) return new Response('football_data_api_key not in vault', { status: 500 })

  try {
    return await tick(base, key, fdKey, req)
  } catch (e) {
    // Surface the real failure — an opaque 500 cost us a night of silent crashes.
    console.error('tick failed:', e)
    return Response.json(
      { ok: false, error: String(e), stack: (e as Error)?.stack ?? null },
      { status: 500 }
    )
  }
})

// Statuses that mean a match is not being played as scheduled.
const OFF_STATUSES = new Set(['POSTPONED', 'CANCELLED', 'SUSPENDED', 'AWARDED'])

async function tick(base: string, key: string, fdKey: string, _req: Request): Promise<Response> {
  const now = new Date()
  const iso = (d: Date) => d.toISOString()
  const hoursAgo = (h: number) => new Date(now.getTime() - h * 3_600_000)
  const log: string[] = []

  const db: Db = {
    select: (path) => select(base, key, path),
    upsert: (table, onConflict, rows) => upsert(base, key, table, onConflict, rows),
    patch: async (path, body) => {
      const res = await rest(base, key, path, {
        method: 'PATCH',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify(body),
      })
      if (!res.ok) throw new Error(`patch ${path}: ${res.status} ${await res.text()}`)
    },
  }
  // Scoring + slip settlement. Forced when this tick closed a match; otherwise only on the
  // first tick of each hour, as a catch-up for results that arrived another way (the daily
  // ingest, a manual run). Never throws: runPostMatch logs its own failures.
  const postMatch = async (force: boolean) => {
    if (force || now.getUTCMinutes() < 5) await runPostMatch(db, now, log)
  }

  // 0. Kickoff alerts (must run every tick, before any early return).
  try {
    await kickoffAlerts(base, key, now, log)
  } catch (e) {
    log.push(`kickoff alerts failed: ${e}`)
  }

  // 0b. Daily self-heal (every tick, before any early return). Best-effort like the alerts.
  try {
    await healDaily(base, key, now, log)
  } catch (e) {
    log.push(`daily heal failed: ${e}`)
  }

  // 0c. Monday's email digest. Best-effort, and before any early return, for the same reasons.
  try {
    await weeklyDigest(base, key, now, log)
  } catch (e) {
    log.push(`weekly digest trigger failed: ${e}`)
  }

  // 1. Sweep: finalize live_state rows whose match already FINISHED in `matches`.
  const staleLive = await select<{ match_id: number }>(
    base,
    key,
    'live_state?select=match_id&status=neq.FINISHED&limit=100'
  )
  if (staleLive.length > 0) {
    const ids = staleLive.map((r) => r.match_id).join(',')
    const done = await select<{ id: number; home_goals: number | null; away_goals: number | null }>(
      base,
      key,
      `matches?select=id,home_goals,away_goals&id=in.(${ids})&status=eq.FINISHED`
    )
    await upsert(
      base,
      key,
      'live_state',
      'match_id',
      done.map((m) => ({
        match_id: m.id,
        status: 'FINISHED',
        minute_est: null,
        home_goals: m.home_goals ?? 0,
        away_goals: m.away_goals ?? 0,
        updated_at: iso(now),
      }))
    )
    if (done.length > 0) log.push(`swept ${done.length} stale live rows`)
  }

  // 2. Window + laggards.
  const win = await select<MatchRow>(
    base,
    key,
    `matches?select=id,utc_date,status&utc_date=gte.${iso(hoursAgo(3))}&utc_date=lte.${iso(
      new Date(now.getTime() + 600_000)
    )}&status=neq.FINISHED&limit=50`
  )
  const lag = await select<MatchRow>(
    base,
    key,
    `matches?select=id,utc_date,status&utc_date=gte.${iso(hoursAgo(12))}&utc_date=lt.${iso(
      hoursAgo(3)
    )}&status=neq.FINISHED&limit=50`
  )
  if (lag.length > 0) log.push(`${lag.length} laggard(s): ${lag.map((m) => m.id).join(',')}`)
  const seen = new Set(win.map((m) => m.id))
  const watch = [...win, ...lag.filter((m) => !seen.has(m.id))]
  if (watch.length === 0) {
    await postMatch(false)
    return Response.json({ ok: true, note: 'no matches in window', log })
  }

  // 3. One football-data call for everything watched.
  const ids = watch.map((m) => m.id).sort((a, b) => a - b)
  const fdRes = await fetch(`https://api.football-data.org/v4/matches?ids=${ids.join(',')}`, {
    headers: { 'X-Auth-Token': fdKey },
  })
  if (!fdRes.ok) {
    await postMatch(false)
    return Response.json({ ok: false, error: `football-data ${fdRes.status}`, log }, { status: 502 })
  }
  const live = ((await fdRes.json()).matches ?? []) as FdMatch[]

  // Latest prediction rates per match, for in-play probabilities.
  const preds = await select<{
    match_id: number
    created_at: string
    lambda_home: number
    lambda_away: number
  }>(
    base,
    key,
    `predictions?select=match_id,created_at,lambda_home,lambda_away&match_id=in.(${ids.join(
      ','
    )})&order=created_at.desc&limit=500`
  )
  const latest = new Map<number, { lambda_home: number; lambda_away: number }>()
  for (const p of preds) if (!latest.has(p.match_id)) latest.set(p.match_id, p)

  const states = []
  const probs = []
  const closed = []
  // Matches the feed now reports as not being played. `matches.status` has to say so, because
  // slip settlement voids their legs from it (postmatch.ts legIsVoid).
  const was = new Map(watch.map((w) => [w.id, w.status]))
  const calledOff: { id: number; status: string }[] = []
  for (const m of live) {
    const [hg, ag] = currentScore(m)
    const elapsed = (now.getTime() - new Date(m.utcDate).getTime()) / 60_000
    const isLive = LIVE_STATUSES.has(m.status)
    const minute = isLive ? estimateMinute(elapsed, m.status) : null
    states.push({
      match_id: m.id,
      status: m.status,
      minute_est: minute,
      home_goals: hg,
      away_goals: ag,
      updated_at: iso(now),
    })
    if (OFF_STATUSES.has(m.status) && was.get(m.id) !== m.status) {
      calledOff.push({ id: m.id, status: m.status })
    }
    if (m.status === 'FINISHED') {
      const [finalHome, finalAway] = ninetyMinuteScore(m.score)
      closed.push({
        id: m.id,
        status: 'FINISHED',
        home_goals: finalHome,
        away_goals: finalAway,
        winner: m.score?.winner ?? null,
      })
    }
    const pred = latest.get(m.id)
    if (isLive && pred) {
      const [ph, pd, pa] = inplay1x2(pred.lambda_home, pred.lambda_away, minute ?? 0, hg, ag)
      probs.push({
        match_id: m.id,
        p_home: Math.round(ph * 1e4) / 1e4,
        p_draw: Math.round(pd * 1e4) / 1e4,
        p_away: Math.round(pa * 1e4) / 1e4,
        updated_at: iso(now),
      })
    }
  }

  await upsert(base, key, 'live_state', 'match_id', states)
  await upsert(base, key, 'live_probs', 'match_id', probs)
  for (const c of calledOff) {
    await db.patch(`matches?id=eq.${c.id}`, { status: c.status })
  }
  if (calledOff.length > 0) {
    log.push(`called off: ${calledOff.map((c) => `${c.id} ${c.status}`).join(', ')}`)
  }
  if (closed.length > 0) {
    // UPDATE, not upsert: a partial upsert trips the NOT NULL columns on the insert path
    // (23502 on season_year — the crash that silently 500'd every tick of 2026-07-26's
    // first live evening). The row always exists; PATCH is the honest operation.
    for (const c of closed) {
      const res = await rest(base, key, `matches?id=eq.${c.id}`, {
        method: 'PATCH',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({
          status: c.status,
          home_goals: c.home_goals,
          away_goals: c.away_goals,
          winner: c.winner,
        }),
      })
      if (!res.ok) throw new Error(`close match ${c.id}: ${res.status} ${await res.text()}`)
    }
    log.push(`closed ${closed.length}: ${closed.map((c) => c.id).join(',')}`)

    // 4. Score and settle here, so the record never waits on GitHub.
    await postMatch(true)

    // 5. Dispatch what still lives in Python (Telegram receipts, result pushes) on GitHub.
    // Optional: works only when the vault token exists.
    const gh = await config(base, key, 'github_dispatch_token')
    if (gh) {
      const dispatch = await fetch(
        `https://api.github.com/repos/${GITHUB_REPO}/actions/workflows/live.yml/dispatches`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${gh}`,
            Accept: 'application/vnd.github+json',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ ref: 'main' }),
        }
      )
      log.push(dispatch.status === 204 ? 'dispatched live.yml' : `dispatch failed ${dispatch.status}`)
    } else {
      log.push('no GITHUB_DISPATCH_TOKEN — Telegram receipts wait for the 2-hourly refresh')
    }
  } else {
    // A match called off this tick voids its slip legs now, not at the top of the hour.
    await postMatch(calledOff.length > 0)
  }

  return Response.json({
    ok: true,
    watched: watch.length,
    inPlay: states.filter((s) => LIVE_STATUSES.has(s.status)).length,
    closed: closed.length,
    log,
  })
}
