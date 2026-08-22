import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import {
  getCompetitions,
  getH2H,
  getLatestOdds,
  getMatchOnly,
  getMatchWithPrediction,
  getRecentForm,
  getSimCompetitionIds,
  getTeams,
  type FinishedMatch,
} from '@/lib/queries'
import BookmakerOdds from '@/components/BookmakerOdds'
import ModelVsMarket from '@/components/ModelVsMarket'
import { isPro } from '@/lib/entitlement'
import type { Team } from '@/lib/types'
import { lean1x2, leanExplanation, outcomeChar, pct } from '@/lib/format'
import ProbBar from '@/components/ProbBar'
import Heatmap from '@/components/Heatmap'
import MatchTabs from '@/components/MatchTabs'
import LiveMatchPanel from '@/components/LiveMatchPanel'
import Kickoff from '@/components/Kickoff'
import TeamLogo from '@/components/TeamLogo'

export const revalidate = 3600

const nm = (t: Team | undefined, id: number | null) => t?.short_name ?? t?.name ?? `#${id}`

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>
}): Promise<Metadata> {
  const { id } = await params
  const row = await getMatchWithPrediction(Number(id))
  if (!row) return { title: 'Match prediction' }
  const teams = await getTeams()
  const { match: m, pred: p } = row
  const home = nm(teams.get(m.home_team_id ?? -1), m.home_team_id)
  const away = nm(teams.get(m.away_team_id ?? -1), m.away_team_id)
  const title = `${home} vs ${away} — prediction`
  const description =
    `Calibrated pre-match probabilities — ${home} ${pct(p.p_home)}, draw ${pct(p.p_draw)}, ` +
    `${away} ${pct(p.p_away)}. Over 2.5 ${pct(p.p_over_25)}, both teams to score ${pct(p.p_btts_yes)}.`
  return {
    title,
    description,
    openGraph: { title, description, type: 'article' },
    twitter: { title, description },
  }
}

export default async function MatchPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const row = await getMatchWithPrediction(Number(id))
  if (!row) {
    // No prediction ever existed (debut-team gap before 2026-08-22). The match must still
    // have a page — score, form, H2H — with an honest no-call note. What it must NEVER get
    // is a retroactive "prediction": the record only contains calls made before kickoff.
    const bare = await getMatchOnly(Number(id))
    if (!bare) notFound()
    return <NoCallMatchPage m={bare} />
  }
  const { match: m, pred: p } = row
  const homeId = m.home_team_id ?? -1
  const awayId = m.away_team_id ?? -1

  const [teams, comps, homeForm, awayForm, h2h, simIds, bookOdds] = await Promise.all([
    getTeams(),
    getCompetitions(),
    getRecentForm(m.competition_id, homeId, m.utc_date),
    getRecentForm(m.competition_id, awayId, m.utc_date),
    getH2H(homeId, awayId, m.utc_date),
    getSimCompetitionIds(),
    getLatestOdds(m.id),
  ])
  const pro = await isPro()
  const lowConfidence = simIds.has(m.competition_id)
  // First rounds of a league season: last season's strengths carry via time decay while
  // transfers/promotions aren't priced yet — the model's known worst window (opening
  // weekend 2026-27: RPS 0.22 vs 0.19 in-season). Say so instead of missing quietly.
  const earlySeason = !lowConfidence && m.matchday != null && m.matchday <= 3
  const home = nm(teams.get(homeId), m.home_team_id)
  const away = nm(teams.get(awayId), m.away_team_id)
  const homeCrest = teams.get(homeId)?.crest_url ?? null
  const awayCrest = teams.get(awayId)?.crest_url ?? null
  const comp = comps.get(m.competition_id)?.name ?? 'Competition'

  const panels = {
    'Head-to-head': h2h.length === 0 ? (
      <p className="text-[15px] text-mut">No previous meetings on record in the data we hold.</p>
    ) : (
      <div>
        {h2h.map((mm, i) => {
          const hn = nm(teams.get(mm.home_team_id ?? -1), mm.home_team_id)
          const an = nm(teams.get(mm.away_team_id ?? -1), mm.away_team_id)
          const when = new Date(mm.utc_date).toLocaleDateString(undefined, { year: 'numeric', month: 'short' })
          return (
            <div key={i} className="flex items-center justify-between border-t border-bd py-3 text-[15px] first:border-t-0">
              <span>{hn} <b className="font-display">{mm.home_goals}–{mm.away_goals}</b> {an}</span>
              <span className="text-xs text-mut">{when}</span>
            </div>
          )
        })}
      </div>
    ),
    'Scorelines': (
      <div>
        <div className="mb-4 flex flex-wrap gap-2.5">
          {(p.top_scores ?? []).slice(0, pro ? 8 : 2).map((s, i) => (
            <div key={i} className="rounded-xl border border-bd bg-surface px-4 py-3 text-center">
              <b className="font-display text-2xl font-extrabold">{s.home}–{s.away}</b>
              <span className="mt-0.5 block text-xs text-mut">{pct(s.prob)}</span>
            </div>
          ))}
        </div>
        {pro && p.score_matrix ? (
          <Heatmap matrix={p.score_matrix} homeName={home} awayName={away} />
        ) : !pro ? (
          <p className="rounded-xl border border-bd bg-surface px-3.5 py-2.5 text-[13px] leading-relaxed text-mut">
            The full scoreline board — the top eight scores and the complete probability heatmap
            the model computes for every fixture — is a{' '}
            <Link href="/account" className="text-home">Pro</Link> feature.
          </p>
        ) : null}
      </div>
    ),
    'Form': (
      <div>
        <FormRow name={home} teamId={homeId} matches={homeForm} />
        <FormRow name={away} teamId={awayId} matches={awayForm} />
        <p className="mt-2 text-xs text-mut">Last five in this competition, most recent first.</p>
      </div>
    ),
    'The model': (
      <p className="max-w-[60ch] text-base leading-relaxed text-ink/90">
        {p.reasoning ?? 'No reasoning available for this fixture yet.'}
        <span className="mt-3.5 block text-xs uppercase tracking-wider text-mut">Generated from the model’s numbers · Dixon–Coles v1</span>
      </p>
    ),
  }

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'SportsEvent',
    name: `${home} vs ${away}`,
    startDate: m.utc_date,
    sport: 'Association football',
    eventStatus: 'https://schema.org/EventScheduled',
    eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
    description: `${comp} — calibrated pre-match prediction.`,
    competitor: [
      { '@type': 'SportsTeam', name: home },
      { '@type': 'SportsTeam', name: away },
    ],
  }

  return (
    <div className="mx-auto max-w-3xl px-4 pb-20 pt-9">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <div className="rounded-2xl border border-bd bg-bg px-5 py-7 sm:rounded-3xl sm:px-8 sm:py-9">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs uppercase tracking-[0.18em] text-mut">{comp}</span>
          <Kickoff utcDate={m.utc_date} />
          {lowConfidence && (
            <span className="inline-flex items-center rounded-full border border-away/40 bg-away/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-away-ink">
              low confidence
            </span>
          )}
        </div>
        <h1 className="mt-2.5 font-display text-[clamp(30px,8vw,46px)] font-extrabold leading-[1.02] tracking-tight sm:leading-[0.98]">
          <span className="inline-flex items-center gap-2.5">
            <TeamLogo src={homeCrest} name={home} size={38} />{' '}
            {m.home_team_id ? (
              <Link href={`/team/${m.home_team_id}`} className="transition hover:text-home">{home}</Link>
            ) : (
              home
            )}
          </span>{' '}
          <em className="not-italic text-mut">vs</em>
          <br />
          <span className="inline-flex items-center gap-2.5 text-away">
            <TeamLogo src={awayCrest} name={away} size={38} />{' '}
            {m.away_team_id ? (
              <Link href={`/team/${m.away_team_id}`} className="transition hover:opacity-70">{away}</Link>
            ) : (
              away
            )}
          </span>
        </h1>
        {m.status === 'FINISHED' && m.home_goals != null && m.away_goals != null && (
          <FullTimeVerdict
            home={home}
            away={away}
            hg={m.home_goals}
            ag={m.away_goals}
            pHome={p.p_home}
            pDraw={p.p_draw}
            pAway={p.p_away}
            pOver={p.p_over_25}
            pBtts={p.p_btts_yes}
            topScore={p.top_scores?.[0] ?? null}
          />
        )}
        <div className="mt-6"><ProbBar home={p.p_home} draw={p.p_draw} away={p.p_away} /></div>
        <LiveMatchPanel matchId={m.id} pro={pro} home={home} away={away} />
        <p className="mt-3 max-w-[60ch] text-sm leading-relaxed text-mut">
          {leanExplanation(home, away, p.p_home, p.p_draw, p.p_away, lean1x2(p.p_home, p.p_draw, p.p_away))}
        </p>
        <p className="mt-2.5 text-[13px] text-mut">
          Expected goals (the model&apos;s scoring rates this fixture is built on) —{' '}
          <b className="text-ink">{home} {p.lambda_home.toFixed(1)}</b> ·{' '}
          <b className="text-ink">{away} {p.lambda_away.toFixed(1)}</b>
        </p>
        <div className="mt-4 grid grid-cols-2 gap-2.5 sm:gap-3.5">
          <Market k="Over / Under 2.5" yes={p.p_over_25} yesLabel="Over" noLabel="Under" color="--home" />
          <Market k="Both teams to score" yes={p.p_btts_yes} yesLabel="Yes" noLabel="No" color="--draw" />
        </div>
        {/* Winner + BTTS + Under 2.5 needs an impossible scoreline (a winning BTTS score is
            2-1 at minimum = 3 goals). Each call can still be the likelier side of its own
            market — say so exactly when the trio collides, or the page looks self-contradictory. */}
        {Math.max(p.p_home, p.p_away) > p.p_draw &&
          p.p_over_25 < 0.5 &&
          p.p_btts_yes >= 0.5 && (
            <p className="mt-3 rounded-xl border border-bd bg-surface px-3.5 py-2.5 text-[13px] leading-relaxed text-mut">
              <b className="text-ink">Reading these together:</b> each call is the more likely
              side of its <em>own</em> market — they aren&apos;t one combined prediction. A
              winner, both teams scoring <em>and</em> under 2.5 can&apos;t all land at once
              (the smallest winning both-score line is 2–1 — three goals). For the single most
              likely outcomes, see the scorelines tab.
            </p>
          )}
        {lowConfidence && (
          <p className="mt-3 rounded-xl border border-away/30 bg-away/[0.06] px-3.5 py-2.5 text-[13px] leading-relaxed text-mut">
            <b className="text-away-ink">Low confidence.</b> This is a tournament at a neutral venue
            with only a few matches per team — the model&apos;s least-certain regime. Treat these as
            rough, informational probabilities, <b className="text-ink">not tips or betting advice</b>.
          </p>
        )}
        {earlySeason && (
          <p className="mt-3 rounded-xl border border-draw/30 bg-draw/[0.06] px-3.5 py-2.5 text-[13px] leading-relaxed text-mut">
            <b className="text-ink">Early season.</b> Only a round or two of results exist —
            last season&apos;s form carries the numbers while transfers, promotions and tactical
            resets aren&apos;t fully priced yet. This is the model&apos;s widest-miss window;
            calibration tightens as new results feed the daily refit. As ever:{' '}
            <b className="text-ink">statistics, not betting advice</b>.
          </p>
        )}
        {pro && <BookmakerOdds odds={bookOdds} />}
        <ModelVsMarket
          odds={bookOdds}
          pHome={p.p_home}
          pDraw={p.p_draw}
          pAway={p.p_away}
          home={home}
          away={away}
          pro={pro}
        />
        <MatchTabs panels={panels} />
      </div>
    </div>
  )
}

// A fixture we never called: full match context, zero pretend numbers. Rendered for the
// handful of pre-2026-08-22 debut-team matches the model used to skip.
async function NoCallMatchPage({ m }: { m: import('@/lib/types').Match }) {
  const homeId = m.home_team_id ?? -1
  const awayId = m.away_team_id ?? -1
  const [teams, comps, homeForm, awayForm, h2h] = await Promise.all([
    getTeams(),
    getCompetitions(),
    getRecentForm(m.competition_id, homeId, m.utc_date),
    getRecentForm(m.competition_id, awayId, m.utc_date),
    getH2H(homeId, awayId, m.utc_date),
  ])
  const home = nm(teams.get(homeId), m.home_team_id)
  const away = nm(teams.get(awayId), m.away_team_id)
  const comp = comps.get(m.competition_id)?.name ?? 'Competition'
  const finished = m.status === 'FINISHED' && m.home_goals != null && m.away_goals != null
  return (
    <div className="mx-auto max-w-3xl px-4 pb-20 pt-9">
      <div className="rounded-2xl border border-bd bg-bg px-5 py-7 sm:rounded-3xl sm:px-8 sm:py-9">
        <span className="text-xs uppercase tracking-[0.18em] text-mut">{comp}</span>
        <h1 className="mt-2.5 font-display text-[clamp(30px,8vw,46px)] font-extrabold leading-[1.02] tracking-tight sm:leading-[0.98]">
          <TeamLogo src={teams.get(homeId)?.crest_url ?? null} name={home} size={38} /> {home}{' '}
          <em className="not-italic text-mut">vs</em>{' '}
          <span className="text-away">
            <TeamLogo src={teams.get(awayId)?.crest_url ?? null} name={away} size={38} /> {away}
          </span>
        </h1>
        {finished && (
          <div className="mt-5 font-display text-[30px] font-extrabold tracking-tight">
            Full time: {home} <span className="text-home">{m.home_goals}–{m.away_goals}</span> {away}
          </div>
        )}
        <p className="mt-4 rounded-xl border border-bd bg-surface px-3.5 py-2.5 text-[13px] leading-relaxed text-mut">
          <b className="text-ink">No pre-match call was published for this fixture.</b> One of
          these teams was new to this competition in our data, and until 22 August 2026 our
          model skipped debut-team fixtures rather than guess. We never add predictions after
          kickoff — the public record only ever contains calls made before it. Debut teams
          are covered going forward.
        </p>
        <h2 className="mt-8 font-display text-lg font-extrabold">Form</h2>
        <div className="mt-3">
          <FormRow name={home} teamId={homeId} matches={homeForm} />
          <FormRow name={away} teamId={awayId} matches={awayForm} />
          <p className="mt-2 text-xs text-mut">Last five in this competition, most recent first.</p>
        </div>
        <h2 className="mt-8 font-display text-lg font-extrabold">Head-to-head</h2>
        {h2h.length === 0 ? (
          <p className="mt-3 text-[15px] text-mut">No previous meetings on record in the data we hold.</p>
        ) : (
          <div className="mt-3">
            {h2h.map((mm, i) => (
              <div key={i} className="flex items-center justify-between border-t border-bd py-3 text-[15px] first:border-t-0">
                <span>
                  {nm(teams.get(mm.home_team_id ?? -1), mm.home_team_id)}{' '}
                  <b className="font-display">{mm.home_goals}–{mm.away_goals}</b>{' '}
                  {nm(teams.get(mm.away_team_id ?? -1), mm.away_team_id)}
                </span>
                <span className="text-xs text-mut">
                  {new Date(mm.utc_date).toLocaleDateString(undefined, { year: 'numeric', month: 'short' })}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

// Post-match accountability, in place: the final score beside every call we published,
// each marked ✓/✗ with the probability we gave the side that actually happened. The same
// honesty the results page practices, brought to where readers land from search.
function FullTimeVerdict({
  home,
  away,
  hg,
  ag,
  pHome,
  pDraw,
  pAway,
  pOver,
  pBtts,
  topScore,
}: {
  home: string
  away: string
  hg: number
  ag: number
  pHome: number
  pDraw: number
  pAway: number
  pOver: number
  pBtts: number
  topScore: { home: number; away: number; prob: number } | null
}) {
  const actual1x2 = hg > ag ? 'home' : hg < ag ? 'away' : 'draw'
  const called1x2 = lean1x2(pHome, pDraw, pAway).side
  const label = (o: 'home' | 'draw' | 'away') =>
    o === 'home' ? `${home} win` : o === 'away' ? `${away} win` : 'Draw'
  const probOf = { home: pHome, draw: pDraw, away: pAway }
  const total = hg + ag
  const bothScored = hg > 0 && ag > 0
  const rows = [
    {
      market: 'Match result',
      call: `${label(called1x2)} (${pct(probOf[called1x2])})`,
      result: label(actual1x2),
      hit: called1x2 === actual1x2,
      gave: probOf[actual1x2],
    },
    {
      market: 'Over/Under 2.5',
      call: pOver >= 0.5 ? `Over (${pct(pOver)})` : `Under (${pct(1 - pOver)})`,
      result: `${total} goal${total === 1 ? '' : 's'}`,
      hit: pOver >= 0.5 ? total > 2.5 : total < 2.5,
      gave: total > 2.5 ? pOver : 1 - pOver,
    },
    {
      market: 'Both teams to score',
      call: pBtts >= 0.5 ? `Yes (${pct(pBtts)})` : `No (${pct(1 - pBtts)})`,
      result: bothScored ? 'both scored' : 'they did not',
      hit: pBtts >= 0.5 ? bothScored : !bothScored,
      gave: bothScored ? pBtts : 1 - pBtts,
    },
    ...(topScore
      ? [
          {
            market: 'Top scoreline',
            call: `${topScore.home}–${topScore.away} (${pct(topScore.prob)})`,
            result: `${hg}–${ag}`,
            hit: topScore.home === hg && topScore.away === ag,
            gave: null as number | null,
          },
        ]
      : []),
  ]
  const landed = rows.filter((r) => r.hit).length
  return (
    <div className="mt-6 rounded-2xl border border-bd bg-surface px-5 py-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="text-[11px] uppercase tracking-wider text-mut">Full time</span>
        <span className="text-[12px] text-mut">
          PitchOdds called <b className="font-display text-ink">{landed} of {rows.length}</b>
        </span>
      </div>
      <div className="mt-1.5 font-display text-[30px] font-extrabold tracking-tight">
        {home} <span className="text-home">{hg}–{ag}</span> {away}
      </div>
      <div className="mt-3">
        {rows.map((r) => (
          <div
            key={r.market}
            className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 border-t border-bd py-2 text-[14px] first:border-t-0"
          >
            <span className="min-w-0">
              <b className={`mr-2 font-display ${r.hit ? 'text-home' : 'text-away'}`}>
                {r.hit ? '✓' : '✗'}
              </b>
              <span className="text-mut">{r.market}:</span> we called{' '}
              <b className="text-ink">{r.call}</b>
            </span>
            <span className="shrink-0 text-[13px] text-mut">
              result: {r.result}
              {r.gave != null && !r.hit && <> · we gave it {pct(r.gave)}</>}
            </span>
          </div>
        ))}
      </div>
      <p className="mt-2.5 border-t border-bd pt-2.5 text-[12px] leading-relaxed text-mut">
        Pre-match numbers, judged against the final score — misses included. Every scored call
        joins the public record.
      </p>
    </div>
  )
}

function FormRow({ name, teamId, matches }: { name: string; teamId: number; matches: FinishedMatch[] }) {
  return (
    <div className="mb-3.5 flex flex-wrap items-center gap-x-3 gap-y-2 text-[15px]">
      <span className="w-full font-semibold text-ink sm:w-36 sm:shrink-0 sm:font-normal sm:text-mut">{name}</span>
      {matches.length === 0 ? (
        <span className="text-sm text-mut">no recent matches</span>
      ) : (
        matches.map((mm, i) => {
          const o = outcomeChar(teamId, mm.home_team_id, mm.home_goals, mm.away_goals)
          const bg = o === 'W' ? 'var(--home)' : o === 'D' ? 'var(--draw)' : 'var(--away)'
          const color = o === 'W' ? 'var(--on-home)' : '#fff'
          return (
            <span key={i} className="grid h-7 w-7 place-items-center rounded-md text-xs font-bold" style={{ background: bg, color }}>
              {o}
            </span>
          )
        })
      )}
    </div>
  )
}

function Market({ k, yes, yesLabel, noLabel, color }: { k: string; yes: number; yesLabel: string; noLabel: string; color: string }) {
  return (
    <div className="rounded-2xl border border-bd bg-surface px-4 py-3.5">
      <div className="text-[11px] uppercase tracking-wider text-mut">{k}</div>
      <div className="mt-2.5 flex h-2.5 overflow-hidden rounded" style={{ background: 'var(--bd)' }}>
        <div style={{ width: `${yes * 100}%`, background: `var(${color})`, transformOrigin: 'left', animation: 'grow .9s cubic-bezier(.16,1,.3,1) both' }} />
      </div>
      <div className="mt-2 flex justify-between text-[13px] text-mut">
        <span>{yesLabel} <b className="font-display text-ink">{pct(yes)}</b></span>
        <span>{noLabel} <b className="font-display text-ink">{pct(1 - yes)}</b></span>
      </div>
    </div>
  )
}
