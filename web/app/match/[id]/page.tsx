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
import type { Match, Prediction, Team } from '@/lib/types'
import JsonLd from '@/components/JsonLd'
import { breadcrumbLd, matchDescription, matchLd, matchTitle, pageMeta, type MatchSeo } from '@/lib/seo'
import { lean1x2, leanExplanation, outcomeChar, pct } from '@/lib/format'
import ProbBar from '@/components/ProbBar'
import Heatmap from '@/components/Heatmap'
import MatchTabs from '@/components/MatchTabs'
import LiveMatchPanel from '@/components/LiveMatchPanel'
import Kickoff from '@/components/Kickoff'
import TeamLogo from '@/components/TeamLogo'
import LocalTime from '@/components/LocalTime'
import MatchProLock from '@/components/MatchProLock'
import Block from '@/components/ui/Block'
import Button from '@/components/ui/Button'
import Chip from '@/components/ui/Chip'
import Label from '@/components/ui/Label'
import Numeral from '@/components/ui/Numeral'
import Reveal from '@/components/ui/Reveal'
import TickBar from '@/components/ui/TickBar'
import { pctInt } from '@/lib/ticks'

export const revalidate = 3600

// UI copy never carries an em dash. Some sentences arrive from shared helpers or the stored
// reasoning text, so they are normalised here on the way to the screen.
const plain = (s: string) => s.replace(/\s*\u2014\s*/g, ' - ')

const nm = (t: Team | undefined, id: number | null) => t?.short_name ?? t?.name ?? `#${id}`

// What search engines, answer engines and link previews read about this match.
function seoOf(m: Match, p: Prediction | null, teams: Map<number, Team>, competition: string): MatchSeo {
  return {
    id: m.id,
    home: nm(teams.get(m.home_team_id ?? -1), m.home_team_id),
    away: nm(teams.get(m.away_team_id ?? -1), m.away_team_id),
    competition,
    utcDate: m.utc_date,
    status: m.status,
    homeGoals: m.home_goals,
    awayGoals: m.away_goals,
    pred: p && {
      pHome: p.p_home,
      pDraw: p.p_draw,
      pAway: p.p_away,
      pOver25: p.p_over_25,
      pBttsYes: p.p_btts_yes,
      topScore: p.top_scores?.[0] ?? null,
    },
  }
}

function MatchLd({ seo }: { seo: MatchSeo }) {
  return (
    <>
      <JsonLd data={matchLd(seo)} />
      <JsonLd
        data={breadcrumbLd([
          ['Fixtures', '/'],
          [`${seo.home} vs ${seo.away}`, `/match/${seo.id}`],
        ])}
      />
    </>
  )
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>
}): Promise<Metadata> {
  const { id } = await params
  const path = `/match/${Number(id)}`
  const row = await getMatchWithPrediction(Number(id))
  const m = row?.match ?? (await getMatchOnly(Number(id)))
  if (!m) return pageMeta({ title: 'Match not found', description: 'That match does not exist.', path, index: false })
  const [teams, comps] = await Promise.all([getTeams(), getCompetitions()])
  const seo = seoOf(m, row?.pred ?? null, teams, comps.get(m.competition_id)?.name ?? 'Football')
  return pageMeta({ title: matchTitle(seo), description: matchDescription(seo), path, type: 'article' })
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

  const topScores = (p.top_scores ?? []).slice(0, pro ? 8 : 2)
  const panels = {
    'Head-to-head': <H2HList h2h={h2h} teams={teams} homeId={homeId} home={home} />,
    'Scorelines': (
      <div>
        <Label>Most likely scores</Label>
        <div className="anim-stagger mt-3 flex flex-wrap gap-2">
          {topScores.map((s, i) => (
            <div
              key={i}
              className="rounded-[12px] bg-bg px-4 py-3 text-center"
              style={{ '--i': i } as React.CSSProperties}
            >
              <Numeral value={`${s.home}-${s.away}`} size="md" />
              <span className="t-label mt-1.5 block">{pct(s.prob)}</span>
            </div>
          ))}
        </div>
        {pro && p.score_matrix ? (
          <div className="mt-6">
            <Heatmap matrix={p.score_matrix} homeName={home} awayName={away} />
          </div>
        ) : !pro ? (
          <MatchProLock title="Full scoreline board" className="mt-4">
            The full scoreline board - the top eight scores and the complete probability heatmap
            the model computes for every fixture - is a Pro feature.
          </MatchProLock>
        ) : null}
      </div>
    ),
    'Form': (
      <div>
        <FormRow name={home} teamId={homeId} matches={homeForm} />
        <FormRow name={away} teamId={awayId} matches={awayForm} />
        <p className="t-body-sm mt-1 text-mut">Last five in this competition, most recent first.</p>
      </div>
    ),
    'The model': (
      <div>
        <Label>Why the model leans this way</Label>
        <p className="t-body-lg mt-3 max-w-[62ch]">
          {p.reasoning ? (
            <Quoted text={plain(p.reasoning)} />
          ) : m.status === 'FINISHED' ? (
            'No written explanation was published for this match. The numbers above are the ones that were scored.'
          ) : (
            'The written explanation for this fixture is not ready yet. The numbers above are current and refresh daily until kickoff.'
          )}
        </p>
        <Label className="mt-4">Generated from the model’s numbers · Dixon–Coles v1</Label>
      </div>
    ),
  }

  const seo = seoOf(m, p, teams, comp)

  const hasOdds = bookOdds.length > 0
  const hasMarketRead = bookOdds.some((b) => b.x1x2)

  return (
    <div className="wrap pb-16 pt-8 lg:pt-12">
      <MatchLd seo={seo} />
      <header className="anim-rise">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <Label>{comp}</Label>
          <Label>
            <LocalTime iso={m.utc_date} />
          </Label>
          <Kickoff utcDate={m.utc_date} />
          {lowConfidence && (
            <Chip variant="caution" size="sm">
              Low confidence
            </Chip>
          )}
        </div>
        <h1 className="t-display-sm mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <span className="inline-flex items-center gap-2.5">
            <TeamLogo src={homeCrest} name={home} size={30} />
            {m.home_team_id ? (
              <Link href={`/team/${m.home_team_id}`} className="underline-offset-4 hover:underline">{home}</Link>
            ) : (
              home
            )}
          </span>
          <span className="text-[0.6em] text-mut">vs</span>
          <span className="inline-flex items-center gap-2.5">
            <TeamLogo src={awayCrest} name={away} size={30} />
            {m.away_team_id ? (
              <Link href={`/team/${m.away_team_id}`} className="underline-offset-4 hover:underline">{away}</Link>
            ) : (
              away
            )}
          </span>
        </h1>
      </header>

      {/* Main 8/12 + side rail 4/12 from 1024px. Below that: the read, the rail, then the tabs. */}
      <div className="mt-6 grid items-start gap-x-6 gap-y-3 lg:grid-cols-12">
        <div className="flex min-w-0 flex-col gap-3 lg:col-span-8">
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
          <section aria-label="The pick">
            <ProbBar home={p.p_home} draw={p.p_draw} away={p.p_away} />
            <LiveMatchPanel matchId={m.id} pro={pro} home={home} away={away} />
            <p className="anim-rise mt-3 max-w-[62ch] text-mut" style={{ '--delay': '180ms' } as React.CSSProperties}>
              {plain(leanExplanation(home, away, p.p_home, p.p_draw, p.p_away, lean1x2(p.p_home, p.p_draw, p.p_away)))}
            </p>
          </section>

          <Reveal>
            <Block as="section" aria-label="Goals markets" className="grid gap-x-6 gap-y-5 sm:grid-cols-2">
              <Market k="Over / Under 2.5" yes={p.p_over_25} yesLabel="Over" noLabel="Under" />
              <Market k="Both teams to score" yes={p.p_btts_yes} yesLabel="Yes" noLabel="No" />
            </Block>
          </Reveal>

          {/* Winner + BTTS + Under 2.5 needs an impossible scoreline (a winning BTTS score is
              2-1 at minimum = 3 goals). Each call can still be the likelier side of its own
              market - say so exactly when the trio collides, or the page looks self-contradictory. */}
          {Math.max(p.p_home, p.p_away) > p.p_draw &&
            p.p_over_25 < 0.5 &&
            p.p_btts_yes >= 0.5 && (
              <Note>
                <b className="text-ink">Reading these together:</b> each call is the more likely
                side of its <em>own</em> market - they aren’t one combined prediction. A
                winner, both teams scoring <em>and</em> under 2.5 can’t all land at once
                (the smallest winning both-score line is 2-1 - three goals). For the single most
                likely outcomes, see the scorelines tab.
              </Note>
            )}
          {lowConfidence && (
            <Note>
              <b className="text-ink">Low confidence.</b> This is a tournament at a neutral venue
              with only a few matches per team - the model’s least-certain regime. Treat these as
              rough, informational probabilities, <b className="text-ink">not tips or betting advice</b>.
            </Note>
          )}
          {earlySeason && (
            <Note>
              <b className="text-ink">Early season.</b> Only a round or two of results exist -
              last season’s form carries the numbers while transfers, promotions and tactical
              resets aren’t fully priced yet. This is the model’s widest-miss window;
              calibration tightens as new results feed the daily refit. As ever:{' '}
              <b className="text-ink">statistics, not betting advice</b>.
            </Note>
          )}
          {pro && hasOdds && (
            <Reveal>
              <BookmakerOdds odds={bookOdds} />
            </Reveal>
          )}
        </div>

        <aside className="flex min-w-0 flex-col gap-3 lg:col-span-4 lg:col-start-9 lg:row-span-2 lg:row-start-1">
          <Block as="section" aria-label="Expected goals" className="anim-rise" style={{ '--delay': '240ms' }}>
            <Label>Expected goals</Label>
            <div className="mt-3 grid grid-cols-2 gap-3">
              <div className="min-w-0">
                <Numeral value={p.lambda_home.toFixed(1)} size="md" />
                <div className="t-team mt-1 truncate">{home}</div>
              </div>
              <div className="min-w-0">
                <Numeral value={p.lambda_away.toFixed(1)} size="md" />
                <div className="t-team mt-1 truncate">{away}</div>
              </div>
            </div>
            <p className="t-body-sm mt-3 text-mut">
              The model’s scoring rates this fixture is built on.
            </p>
          </Block>
          {hasMarketRead && (
            <Reveal>
              <ModelVsMarket
                odds={bookOdds}
                pHome={p.p_home}
                pDraw={p.p_draw}
                pAway={p.p_away}
                home={home}
                away={away}
                pro={pro}
              />
            </Reveal>
          )}
        </aside>

        <div className="mt-7 min-w-0 lg:col-span-8 lg:row-start-2">
          <Reveal>
            <MatchTabs panels={panels} />
          </Reveal>
        </div>
      </div>
    </div>
  )
}

// A fixture we never called: full match context, zero pretend numbers. Rendered for the
// handful of pre-2026-08-22 debut-team matches the model used to skip.
async function NoCallMatchPage({ m }: { m: Match }) {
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
    <div className="wrap pb-16 pt-8 lg:pt-12">
      <MatchLd seo={seoOf(m, null, teams, comp)} />
      <header className="anim-rise">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <Label>{comp}</Label>
          <Label>
            <LocalTime iso={m.utc_date} />
          </Label>
        </div>
        <h1 className="t-display-sm mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <span className="inline-flex items-center gap-2.5">
            <TeamLogo src={teams.get(homeId)?.crest_url ?? null} name={home} size={30} />
            {home}
          </span>
          <span className="text-[0.6em] text-mut">vs</span>
          <span className="inline-flex items-center gap-2.5">
            <TeamLogo src={teams.get(awayId)?.crest_url ?? null} name={away} size={30} />
            {away}
          </span>
        </h1>
      </header>

      <div className="mt-6 flex max-w-[780px] flex-col gap-3">
        {finished && (
          <Block as="section" aria-label="Full time" className="anim-rise" style={{ '--delay': '60ms' }}>
            <Label>Full time</Label>
            <div className="t-display-sm mt-2 flex flex-wrap items-baseline gap-x-3">
              <span>{home}</span>
              <Numeral value={`${m.home_goals}-${m.away_goals}`} size="lg" />
              <span>{away}</span>
            </div>
          </Block>
        )}
        <Note>
          <b className="text-ink">No pre-match call was published for this fixture.</b> One of
          these teams was new to this competition in our data, and until 22 August 2026 our
          model skipped debut-team fixtures rather than guess. We never add predictions after
          kickoff - the public record only ever contains calls made before it. Debut teams
          are covered going forward.
        </Note>
        <Reveal>
          <h2 className="t-display-sm mt-7">Form</h2>
          <div className="mt-4">
            <FormRow name={home} teamId={homeId} matches={homeForm} />
            <FormRow name={away} teamId={awayId} matches={awayForm} />
            <p className="t-body-sm mt-1 text-mut">Last five in this competition, most recent first.</p>
          </div>
        </Reveal>
        <Reveal>
          <h2 className="t-display-sm mt-7">Head-to-head</h2>
          <div className="mt-4">
            <H2HList h2h={h2h} teams={teams} homeId={homeId} home={home} />
          </div>
        </Reveal>
      </div>
    </div>
  )
}

// A short explanatory note: raised on the surface fill, quiet text, the lead in ink.
function Note({ children }: { children: React.ReactNode }) {
  return <p className="t-body-sm rounded-[12px] bg-surface p-4 text-mut">{children}</p>
}

// The reasoning text with every number it quotes set in Archivo 700.
function Quoted({ text }: { text: string }) {
  const parts = text.split(/(\d+(?:\.\d+)?(?:[-–]\d+)?%?)/g)
  return (
    <>
      {parts.map((s, i) =>
        i % 2 === 1 ? (
          <b key={i} className="font-bold tabular-nums">
            {s}
          </b>
        ) : (
          s
        )
      )}
    </>
  )
}

const RESULT = {
  W: { variant: 'hit', word: 'Win' },
  D: { variant: 'pending', word: 'Draw' },
  L: { variant: 'miss', word: 'Loss' },
} as const

// W / D / L at equal weight. The letter is the visible word; the full word is read out.
function ResultChip({ o }: { o: 'W' | 'D' | 'L' }) {
  return (
    <Chip variant={RESULT[o].variant} className="w-8 justify-center px-0!">
      <span aria-hidden="true">{o}</span>
      <span className="sr-only">{RESULT[o].word}</span>
    </Chip>
  )
}

function H2HList({
  h2h,
  teams,
  homeId,
  home,
}: {
  h2h: FinishedMatch[]
  teams: Map<number, Team>
  homeId: number
  home: string
}) {
  if (h2h.length === 0) {
    return (
      <div className="rounded-md bg-bg p-4 sm:p-5">
        <div aria-hidden="true" className="t-num-lg text-faint">
          00
        </div>
        <p className="mt-3 max-w-[48ch] text-mut">No previous meetings on record in the data we hold.</p>
        <Button href="/" variant="ghost" arrow className="mt-4">
          All fixtures
        </Button>
      </div>
    )
  }
  return (
    <div>
      <Label>Results from {home}’s side</Label>
      <div className="anim-stagger-rows mt-2">
        {h2h.map((mm, i) => {
          const hn = nm(teams.get(mm.home_team_id ?? -1), mm.home_team_id)
          const an = nm(teams.get(mm.away_team_id ?? -1), mm.away_team_id)
          const when = new Date(mm.utc_date).toLocaleDateString(undefined, { year: 'numeric', month: 'short' })
          return (
            <div
              key={i}
              className="flex items-center gap-3 border-t border-bd py-3 first:border-t-0"
              style={{ '--i': i } as React.CSSProperties}
            >
              <ResultChip o={outcomeChar(homeId, mm.home_team_id, mm.home_goals, mm.away_goals)} />
              <span className="t-team min-w-0 flex-1">
                {hn} <b className="mx-1 font-bold tabular-nums">{mm.home_goals}-{mm.away_goals}</b> {an}
              </span>
              <span className="t-label shrink-0">{when}</span>
            </div>
          )
        })}
      </div>
    </div>
  )
}

// Post-match accountability, in place: the final score beside every call we published,
// each marked hit or miss with the probability we gave the side that actually happened. The
// same honesty the results page practices, brought to where readers land from search.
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
  // Same call the record scores (eval/scoring.py): no clear favourite is "too close to call",
  // which lands on a draw. Naming the bare top side here disagreed with the public record.
  const lean = lean1x2(pHome, pDraw, pAway)
  const called1x2 = lean.side
  const tight = lean.kind === 'tight'
  const label = (o: 'home' | 'draw' | 'away') =>
    o === 'home' ? `${home} win` : o === 'away' ? `${away} win` : 'Draw'
  const probOf = { home: pHome, draw: pDraw, away: pAway }
  const total = hg + ag
  const bothScored = hg > 0 && ag > 0
  const rows = [
    {
      market: 'Match result',
      call: tight ? 'Too close to call (scored as a draw)' : `${label(called1x2)} (${pct(probOf[called1x2])})`,
      result: label(actual1x2),
      hit: tight ? actual1x2 === 'draw' : called1x2 === actual1x2,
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
            call: `${topScore.home}-${topScore.away} (${pct(topScore.prob)})`,
            result: `${hg}-${ag}`,
            hit: topScore.home === hg && topScore.away === ag,
            gave: null as number | null,
          },
        ]
      : []),
  ]
  const landed = rows.filter((r) => r.hit).length
  return (
    <Block as="section" aria-label="Full time" className="anim-rise" style={{ '--delay': '60ms' }}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <Label>Full time</Label>
        <Label>
          PitchOdds called <b className="font-bold text-ink">{landed} of {rows.length}</b>
        </Label>
      </div>
      <div className="t-display-sm mt-2 flex flex-wrap items-baseline gap-x-3">
        <span>{home}</span>
        <Numeral value={`${hg}-${ag}`} size="lg" />
        <span>{away}</span>
      </div>
      <div className="mt-4">
        {rows.map((r) => (
          <div
            key={r.market}
            className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-bd py-2.5 first:border-t-0"
          >
            <span className="flex min-w-0 items-center gap-2.5">
              {/* A miss is the same size and weight as a hit. */}
              <Chip variant={r.hit ? 'hit' : 'miss'} size="sm" className="w-12 justify-center px-0!">
                {r.hit ? 'Hit' : 'Miss'}
              </Chip>
              <span className="min-w-0">
                <span className="text-mut">{r.market}:</span> we called{' '}
                <b className="font-bold text-ink">{r.call}</b>
              </span>
            </span>
            <span className="t-body-sm shrink-0 text-mut">
              result: {r.result}
              {r.gave != null && !r.hit && <> · we gave it {pct(r.gave)}</>}
            </span>
          </div>
        ))}
      </div>
      <p className="t-body-sm mt-1 border-t border-bd pt-3 text-mut">
        Pre-match numbers, judged against the final score - misses included. Every scored call
        joins the public record.
      </p>
    </Block>
  )
}

function FormRow({ name, teamId, matches }: { name: string; teamId: number; matches: FinishedMatch[] }) {
  return (
    <div className="mb-3.5 flex flex-wrap items-center gap-x-3 gap-y-2">
      <span className="t-team w-full sm:w-40 sm:shrink-0">{name}</span>
      {matches.length === 0 ? (
        <span className="t-body-sm text-mut">no recent matches</span>
      ) : (
        <span className="flex flex-wrap gap-1.5">
          {matches.map((mm, i) => (
            <ResultChip key={i} o={outcomeChar(teamId, mm.home_team_id, mm.home_goals, mm.away_goals)} />
          ))}
        </span>
      )}
    </div>
  )
}

// One binary market as two rows: label, 30-tick bar, numeral. The likelier side is the pick
// and is lifted on the surface fill. Ink ticks only - no accent colour on these markets.
function Market({ k, yes, yesLabel, noLabel }: { k: string; yes: number; yesLabel: string; noLabel: string }) {
  const yesPick = yes >= 0.5
  const rows: [string, number, boolean][] = [
    [yesLabel, yes, yesPick],
    [noLabel, 1 - yes, !yesPick],
  ]
  return (
    <div className="min-w-0">
      <Label>{k}</Label>
      <div className="mt-2 grid gap-1">
        {rows.map(([name, v, pick], i) => (
          <div
            key={name}
            className={`grid grid-cols-[4.5rem_1fr_3.25rem] items-center gap-3 rounded-[12px] px-3 py-2.5 ${pick ? 'bg-surface' : ''}`}
          >
            <span className="min-w-0">
              <span className="t-team block">{name}</span>
              {pick && <span className="t-label mt-0.5 block">Pick</span>}
            </span>
            <TickBar
              value={v}
              ticks={30}
              delay={120 + i * 60}
              label={`${k}, ${name}${pick ? ' (the pick)' : ''}: ${pct(v)}`}
            />
            <span aria-hidden="true" className={`flex justify-end ${pick ? 'text-ink' : 'text-mut'}`}>
              <Numeral value={pctInt(v)} unit="%" size="md" />
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}
