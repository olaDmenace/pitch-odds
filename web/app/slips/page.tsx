import type { Metadata } from 'next'
import Link from 'next/link'
import { supabase } from '@/lib/supabase'
import { supabaseAuth } from '@/lib/supabaseAuth'
import { isPro } from '@/lib/entitlement'
import { getNextFixture, getTeams } from '@/lib/queries'
import { pct } from '@/lib/format'
import CopySlipButton from '@/components/CopySlipButton'
import ProPassButton from '@/components/ProPassButton'

export const metadata: Metadata = {
  title: 'Daily Slips',
  description:
    'The Call of the Day — our single strongest call, which lands most days — plus The Banker and accumulators at 3 and 5 combined odds. Short slips win often and pay little; long ones the other way round. Every slip settles publicly, wins and losses alike.',
}

// Ordered by how often each tier lands, most-frequent first: the Call of the Day (1 leg)
// and The Banker (2 legs) are the tiers built to win most days, then the accumulators for
// people who want the bigger return. Nothing is retired — the trade is shown, not made for
// the reader (owner decision 2026-09-07).
const TIER_ORDER: Record<number, number> = { 1: 0, 2: 1, 3: 2, 5: 3, 10: 4, 20: 5, 0: 6 }

function slipTitle(target: number): string {
  if (target === 1) return 'Call of the Day'
  if (target === 2) return 'The Banker'
  return target ? `${target}-odds slip` : 'Best of the day'
}

// People feel frequencies, not percentages.
function landsText(p: number): string {
  if (p >= 0.55) return `lands about ${Math.round(p * 7)} days a week`
  if (p >= 0.45) return 'lands about every other day'
  if (p > 0) return `lands about 1 day in ${Math.max(2, Math.round(1 / p))}`
  return 'practically never lands'
}

type SlipLeg = {
  match_id: number
  market: '1x2' | 'ou25'
  pick: 'home' | 'draw' | 'away' | 'over' | 'under'
  model_p: number
  book_odds: number
  result: 'pending' | 'won' | 'lost'
}

type Slip = {
  id: number
  slip_date: string
  target_odds: number
  legs: SlipLeg[]
  combined_odds: number
  model_prob: number
  status: 'pending' | 'won' | 'lost' | 'void'
  variant?: number | null
  legs_won: number | null
  settled_at: string | null
}

type MatchLabel = { home: string; away: string }

async function matchLabels(slips: Slip[]): Promise<Map<number, MatchLabel>> {
  const ids = [...new Set(slips.flatMap((s) => s.legs.map((l) => l.match_id)))]
  if (ids.length === 0) return new Map()
  const db = supabase()
  const [{ data: matches }, teams] = await Promise.all([
    db.from('matches').select('id, home_team_id, away_team_id').in('id', ids),
    getTeams(),
  ])
  const nm = (id: number | null) => {
    const t = id != null ? teams.get(id) : undefined
    return t?.short_name ?? t?.name ?? '?'
  }
  return new Map(
    (matches ?? []).map((m) => [m.id, { home: nm(m.home_team_id), away: nm(m.away_team_id) }])
  )
}

// Thin-slate context: how much raw material today's window actually offered, so an empty (or
// best-available-only) day explains itself instead of looking broken.
async function slateStats(): Promise<{ fixtures: number; withOdds: number }> {
  const db = supabase()
  const now = new Date()
  const { data: matches } = await db
    .from('matches')
    .select('id')
    .in('status', ['SCHEDULED', 'TIMED'])
    .gte('utc_date', now.toISOString())
    .lte('utc_date', new Date(now.getTime() + 86_400_000).toISOString())
    .limit(200)
  const ids = (matches ?? []).map((m) => m.id)
  if (ids.length === 0) return { fixtures: 0, withOdds: 0 }
  const { data: odds } = await db.from('odds').select('match_id').in('match_id', ids).limit(2000)
  return { fixtures: ids.length, withOdds: new Set((odds ?? []).map((o) => o.match_id)).size }
}

function legLabel(leg: SlipLeg, label: MatchLabel | undefined): string {
  const home = label?.home ?? 'Home'
  const away = label?.away ?? 'Away'
  if (leg.market === '1x2') {
    return leg.pick === 'home' ? `${home} to win` : leg.pick === 'away' ? `${away} to win` : 'Draw'
  }
  return leg.pick === 'over' ? 'Over 2.5 goals' : 'Under 2.5 goals'
}

export default async function SlipsPage() {
  const pro = await isPro()

  // Pending free-tier slips are public; a pending Banker is RLS-gated to Pro members —
  // the same query simply returns one more row for them.
  const authed = await supabaseAuth()
  // Free Pro passes: signed-in non-members with passes left get a one-tap 24h unlock here —
  // the strongest possible answer to "why pay?" is letting them see today's slips once.
  const {
    data: { user },
  } = await authed.auth.getUser()
  let passes = 0
  if (!pro && user) {
    const { data: prof } = await authed
      .from('profiles')
      .select('pro_passes')
      .eq('id', user.id)
      .single()
    passes = prof?.pro_passes ?? 0
  }
  const { data: pendingRows } = await authed
    .from('daily_slips')
    .select('*')
    .eq('status', 'pending')
    .order('slip_date', { ascending: false })
    .order('target_odds')
    .limit(10)

  // The settled record is public — the honesty contract in table form.
  const { data: settledRows } = await supabase()
    .from('daily_slips')
    .select('*')
    .neq('status', 'pending')
    .order('slip_date', { ascending: false })
    .order('target_odds')
    .limit(90)

  const pending = ((pendingRows ?? []) as Slip[]).sort(
    (a, b) => (TIER_ORDER[a.target_odds] ?? 9) - (TIER_ORDER[b.target_odds] ?? 9)
  )
  // Free for everyone before kickoff; the rest of the desk stays behind Pro (migration 0039).
  const call = pending.find((s) => s.target_odds === 1) ?? null
  const rest = pending.filter((s) => s.target_odds !== 1)
  const settled = (settledRows ?? []) as Slip[]
  const labels = await matchLabels([...pending, ...settled])

  const decided = settled.filter((s) => s.status === 'won' || s.status === 'lost')
  const won = decided.filter((s) => s.status === 'won').length
  const expected =
    decided.length > 0 ? decided.reduce((a, s) => a + s.model_prob, 0) / decided.length : null

  return (
    <div className="mx-auto max-w-3xl px-4 pb-20 pt-11">
      <div className="text-xs uppercase tracking-[0.18em] text-mut">Pro</div>
      <h1 className="mt-2 font-display text-[34px] font-extrabold tracking-tight">Daily Slips</h1>
      <p className="mt-1.5 max-w-[62ch] text-[15px] leading-relaxed text-mut">
        Every morning, from the same model: the{' '}
        <b className="text-ink">Call of the Day</b> — our single strongest call, which lands
        most days — then <b className="text-ink">The Banker</b>, and accumulators at{' '}
        <b className="text-ink">3 and 5</b> combined odds (up to two of each on a deep slate).
        How often a slip lands is decided by its odds, not by how clever we are: the short
        ones win often and pay little, the long ones the other way round. We show you the
        trade and let you pick. Members see them{' '}
        <b className="text-ink">before kickoff</b>; everyone sees how they ended, wins and
        losses alike, below. Statistics and information —{' '}
        <b className="text-ink">not betting advice</b>.
      </p>

      <h2 className="mt-9 font-display text-xl font-extrabold">Today&apos;s slips</h2>

      {/* The Call of the Day is free before kickoff for everyone (migration 0039). It is the
          only pending slip RLS returns to a signed-out visitor, so this block renders the
          same row for members and guests alike — no branch, no duplication. */}
      {call && (
        <div className="mt-4 grid gap-3">
          <p className="text-[14px] leading-relaxed text-mut">
            <b className="text-ink">Free for everyone.</b> Our single strongest call today —
            one match, no accumulator. It lands about 7 days in 10, and every one of them is
            scored below, wins and losses alike.
          </p>
          <SlipCard slip={call} labels={labels} />
        </div>
      )}

      {pro ? (
        rest.length === 0 ? (
          call ? null : <ThinSlateNote />
        ) : (
          <div className="mt-4 grid gap-4">
            {rest.some((s) => s.target_odds === 0) && (
              <p className="text-[14px] leading-relaxed text-mut">
                Thin slate today — the usual 3x/5x targets weren&apos;t honestly reachable, so
                this is the <b className="text-ink">best slip the day allows</b>, at its real
                combined odds. No slip gets padded with longshots to hit a number.
              </p>
            )}
            {rest.map((s) => (
              <SlipCard key={s.id} slip={s} labels={labels} />
            ))}
          </div>
        )
      ) : (
        <div className="mt-4 rounded-2xl border border-home/30 bg-home/[0.05] px-5 py-5">
          <p className="text-[15px] leading-relaxed">
            <b className="font-display">
              {call ? 'The rest of today’s desk is for members.' : 'Today’s slips are for members.'}
            </b>{' '}
            The next call is the mystery — the past calls are the proof, and the proof is free:
            every slip we have ever published settles below, wins and losses alike. When the
            record earns your trust, <b>Pro</b> puts tomorrow&apos;s slips — and The Banker,
            built to land most days — in your hands before kickoff.
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            {user && passes > 0 ? (
              <>
                <ProPassButton passes={passes} />
                <span className="text-[12px] text-mut">
                  24 hours of the full Pro desk — no card, no catch.
                </span>
              </>
            ) : (
              <Link
                href={user ? '/account' : '/login'}
                className="inline-block rounded-full border border-home bg-home px-4 py-2 text-[13px] font-semibold text-black transition hover:opacity-90"
              >
                {user ? 'Go Pro' : 'Sign up free — get 3 Pro passes'}
              </Link>
            )}
          </div>
        </div>
      )}

      <h2 className="mt-11 font-display text-xl font-extrabold">The record</h2>
      {decided.length > 0 && (
        <p className="mt-1.5 text-[15px] text-mut">
          <b className="font-display text-ink">
            {won} of {decided.length}
          </b>{' '}
          settled slips landed
          {expected != null && (
            <>
              {' '}
              — the model&apos;s own math predicted roughly{' '}
              <b className="font-display text-ink">{pct(expected)}</b> would
            </>
          )}
          . That&apos;s the point: accumulators are long odds, and we show it.
        </p>
      )}
      {settled.length === 0 ? (
        <p className="mt-3 text-[15px] text-mut">
          Nothing settled yet — the record starts with the first slip&apos;s final whistle.
        </p>
      ) : (
        <div className="mt-4 grid gap-4">
          {settled.map((s) => (
            <SlipCard key={s.id} slip={s} labels={labels} />
          ))}
        </div>
      )}
    </div>
  )
}

async function ThinSlateNote() {
  const { fixtures, withOdds } = await slateStats()
  if (fixtures === 0) {
    const next = await getNextFixture()
    const when = next
      ? new Date(next.utc_date).toLocaleDateString('en-GB', {
          weekday: 'long',
          day: 'numeric',
          month: 'long',
          timeZone: 'UTC',
        })
      : null
    return (
      <p className="mt-3 text-[15px] leading-relaxed text-mut">
        Season break — no fixtures in our competitions in the next 24 hours, so there is
        nothing honest to build a slip from.
        {when && (
          <>
            {' '}
            Next slate: <b className="text-ink">{when}</b>
            {next?.competitionName ? ` (${next.competitionName})` : ''} — slips return that
            morning.
          </>
        )}{' '}
        The record below stays open all the while.
      </p>
    )
  }
  return (
    <p className="mt-3 text-[15px] leading-relaxed text-mut">
      No open slips right now. Today&apos;s 24-hour slate has{' '}
      <b className="text-ink">{fixtures}</b> fixture{fixtures === 1 ? '' : 's'},{' '}
      <b className="text-ink">{withOdds}</b> with bookmaker odds — not enough confident legs to
      build an honest slip. We&apos;d rather publish nothing than pad a slip with longshots.
      Slips build each morning; full matchdays produce all three.
    </p>
  )
}

function slipCopyText(slip: Slip, labels: Map<number, MatchLabel>): string {
  const title = slipTitle(slip.target_odds)
  const legs = slip.legs.map((leg) => {
    const lb = labels.get(leg.match_id)
    return `• ${lb ? `${lb.home} v ${lb.away}` : `Match #${leg.match_id}`} — ${legLabel(leg, lb)} @${leg.book_odds.toFixed(2)} (model ${Math.round(leg.model_p * 100)}%)`
  })
  return [
    `PitchOdds — ${title} · ${slip.combined_odds.toFixed(2)}x combined`,
    ...legs,
    `Model says ${Math.round(slip.model_prob * 100)}% it lands (${Math.round((1 - slip.model_prob) * 100)}% it doesn't).`,
    'https://pitchodds.app/slips — never betting advice',
  ].join('\n')
}

function SlipCard({ slip, labels }: { slip: Slip; labels: Map<number, MatchLabel> }) {
  const badge =
    slip.status === 'won'
      ? { text: 'WON', cls: 'border-home/50 bg-home/10 text-home' }
      : slip.status === 'lost'
        ? { text: 'LOST', cls: 'border-away/50 bg-away/10 text-away-ink' }
        : { text: 'OPEN', cls: 'border-bd bg-surface text-mut' }
  return (
    <div className="rounded-2xl border border-bd bg-surface px-5 py-4">
      <div className="flex flex-wrap items-center gap-2">
        <b className="font-display text-lg font-extrabold">
          {slipTitle(slip.target_odds)}
          {slip.variant === 2 ? ' · B' : ''}
        </b>
        {slip.target_odds === 2 && (
          <span className="rounded-full border border-home/40 bg-home/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-home">
            members
          </span>
        )}
        <span className="text-[13px] text-mut">
          {slip.combined_odds.toFixed(2)}x combined · {slip.slip_date}
        </span>
        <span className="ml-auto flex items-center gap-2">
          <CopySlipButton text={slipCopyText(slip, labels)} />
          <span
            className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider ${badge.cls}`}
          >
            {badge.text}
          </span>
        </span>
      </div>
      <div className="mt-3">
        {slip.legs.map((leg, i) => {
          const lb = labels.get(leg.match_id)
          const mark = leg.result === 'won' ? '✓' : leg.result === 'lost' ? '✗' : '·'
          const markCls =
            leg.result === 'won' ? 'text-home' : leg.result === 'lost' ? 'text-away' : 'text-mut'
          return (
            <div
              key={i}
              className="flex items-baseline justify-between gap-3 border-t border-bd py-2 text-[14px] first:border-t-0"
            >
              <span className="min-w-0">
                <b className={`mr-2 font-display ${markCls}`}>{mark}</b>
                <Link href={`/match/${leg.match_id}`} className="transition hover:text-home">
                  {lb ? `${lb.home} v ${lb.away}` : `Match #${leg.match_id}`}
                </Link>{' '}
                <span className="text-mut">— {legLabel(leg, lb)}</span>
              </span>
              <span className="shrink-0 text-[13px] text-mut">
                @{leg.book_odds.toFixed(2)} · model {pct(leg.model_p)}
              </span>
            </div>
          )
        })}
      </div>
      <p className="mt-3 border-t border-bd pt-3 text-[13px] leading-relaxed text-mut">
        Model probability this slip lands: <b className="font-display text-ink">{pct(slip.model_prob)}</b>{' '}
        · probability it doesn&apos;t: <b className="font-display text-ink">{pct(1 - slip.model_prob)}</b>{' '}
        · a slip like this <b className="font-display text-ink">{landsText(slip.model_prob)}</b>
      </p>
    </div>
  )
}
