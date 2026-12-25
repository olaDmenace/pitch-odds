import { pageMeta } from '@/lib/seo'
import type { CSSProperties, ReactNode } from 'react'
import type { Metadata } from 'next'
import { getCalibration, getLiveTrackRecord } from '@/lib/queries'
import { lean1x2, leanText, pct } from '@/lib/format'
import { pctInt } from '@/lib/ticks'
import CountUpValue from '@/components/CountUpValue'
import TickGrid, { TickLegend, type GridTick } from '@/components/TickGrid'
import Block from '@/components/ui/Block'
import Chip from '@/components/ui/Chip'
import Label from '@/components/ui/Label'
import Numeral from '@/components/ui/Numeral'
import Reveal from '@/components/ui/Reveal'

export const revalidate = 3600

// The description quotes the live record itself, so a search result or an AI answer that
// shows only this line still shows the real numbers - misses included.
export async function generateMetadata(): Promise<Metadata> {
  const live = await getLiveTrackRecord().catch(() => null)
  const record =
    live && live.n >= 30
      ? `${live.n.toLocaleString('en-GB')} predictions scored so far: the match result called right ${pct(live.hitRate)} of the time, over/under 2.5 goals ${pct(live.ouHitRate)}, both teams to score ${pct(live.bttsHitRate)}. `
      : ''
  return pageMeta({
    title: 'Prediction results and track record',
    description: `${record}Every published PitchOdds prediction is scored against the real result, hits and misses alike.`,
    path: '/results',
  })
}

const f3 = (n: number) => n.toFixed(3)

// Below this many resolved predictions, the live tally is too small to read as a track record —
// a hit rate off a handful of games is noise. We still show it (honesty cuts both ways), but we
// say plainly that the walk-forward backtest is the real evidence until the live sample grows.
const MEANINGFUL_LIVE_N = 50

export default async function ResultsPage() {
  const [track, rows] = await Promise.all([getLiveTrackRecord(), getCalibration()])
  const liveThin = track.n > 0 && track.n < MEANINGFUL_LIVE_N

  const totalN = rows.reduce((s, r) => s + r.nTest, 0)
  const wRps = totalN ? rows.reduce((s, r) => s + r.modelRps * r.nTest, 0) / totalN : 0
  const wBase = totalN ? rows.reduce((s, r) => s + r.baseRps * r.nTest, 0) / totalN : 0
  const beatsBoth = rows.filter((r) => r.modelRps < r.baseRps && r.modelRps < r.homeRps).length

  // Every settled call the record query returns, oldest on the left: three per match (1X2,
  // Over/Under 2.5, both teams to score).
  const calls: GridTick[] = [...track.recent].reverse().flatMap((r) => [
    { key: `${r.matchId}-1x2`, hit: r.hit },
    { key: `${r.matchId}-ou`, hit: r.over.hit },
    { key: `${r.matchId}-btts`, hit: r.btts.hit },
  ])
  const callHits = calls.filter((c) => c.hit).length

  return (
    <div className="wrap pb-16 pt-8 lg:pt-12">
      <Label>Honest track record</Label>
      <h1 className="t-display-lg anim-lines mt-2">
        <span>
          <span>Results</span>
        </span>
      </h1>
      <p className="t-body-lg anim-rise mt-3 max-w-[60ch] text-mut" style={{ '--delay': '60ms' } as CSSProperties}>
        Success here means <span className="font-semibold text-ink">calibration</span> - when we say 60%,
        it should happen about 60% of the time - not profit. Every pick is scored against the real
        result, hits and misses alike.
      </p>

      {/* Live track record */}
      <h2 className="t-display-md mt-10">Live - predictions vs reality</h2>
      {track.n === 0 ? (
        <Block className="mt-4">
          <div className="t-display-md text-faint" aria-hidden="true">
            00
          </div>
          <p className="mt-2 max-w-[60ch] text-[15px] text-mut">
            No predictions have resolved yet - the live tally starts the moment upcoming fixtures finish.
            Until then, the walk-forward backtest below is the honest measure of the method.
          </p>
        </Block>
      ) : (
        <div className="mt-4 grid items-start gap-3 lg:grid-cols-12 lg:gap-6">
          <div className="grid gap-3 lg:col-span-5">
            {liveThin && (
              <p className="rounded-r-[12px] border-l-[3px] border-ink bg-bg px-4 py-3 text-[13px] leading-relaxed text-mut">
                <b className="text-ink">Early sample ({track.n} resolved).</b> Too few games to read as
                a track record yet - treat these figures as provisional. The walk-forward backtest
                below, run over thousands of past matches, is the honest measure until the live tally
                grows.
              </p>
            )}
            <section
              aria-label="Live track record"
              className="anim-rise rounded-lg bg-inv p-5 text-on-inv sm:p-6"
              style={{ '--delay': '100ms' } as CSSProperties}
            >
              <div className="grid grid-cols-3 gap-3">
                <Stat label="Predictions resolved">
                  <Figure>
                    <CountUpValue value={track.n} delay={220} />
                  </Figure>
                </Stat>
                <Stat label="Live RPS · 1X2">
                  <Figure className={liveThin ? '' : 'text-hero'}>
                    <CountUpValue value={track.meanRps} decimals={3} delay={220} />
                  </Figure>
                </Stat>
                <Stat label="1X2 pick hit rate">
                  <Figure>
                    <CountUpValue value={pctInt(track.hitRate)} delay={220} />
                    <span className="t-unit text-inv-mut!">%</span>
                  </Figure>
                </Stat>
              </div>
              <div className="mt-5 grid grid-cols-2 gap-3 border-t border-on-inv/15 pt-5">
                <Stat label={`Over/Under 2.5 hit · Brier ${f3(track.brierOver25)}`}>
                  <Numeral
                    value={pctInt(track.ouHitRate)}
                    unit="%"
                    size="md"
                    countUp
                    delay={260}
                    className="[&_.t-unit]:text-inv-mut"
                  />
                </Stat>
                <Stat label={`Both teams to score hit · Brier ${f3(track.brierBtts)}`}>
                  <Numeral
                    value={pctInt(track.bttsHitRate)}
                    unit="%"
                    size="md"
                    countUp
                    delay={260}
                    className="[&_.t-unit]:text-inv-mut"
                  />
                </Stat>
              </div>

              {calls.length > 0 && (
                <div className="mt-5 border-t border-on-inv/15 pt-5">
                  <Label className="text-inv-mut!">
                    Last {calls.length} settled calls · {track.recent.length} match
                    {track.recent.length === 1 ? '' : 'es'}, 3 markets each
                  </Label>
                  <TickGrid
                    tone="inv"
                    delay={300}
                    className="mt-2"
                    ticks={calls}
                    label={`${callHits} hit${callHits === 1 ? '' : 's'} and ${calls.length - callHits} miss${
                      calls.length - callHits === 1 ? '' : 'es'
                    } in the last ${calls.length} settled calls`}
                  />
                  <TickLegend tone="inv" className="mt-1.5" />
                </div>
              )}
            </section>
            <p className="text-[13px] leading-relaxed text-mut">
              We call all three markets every match - not just the winner. A pick’s percentage is
              its confidence, so a tight call that lands isn’t oversold. Brier (lower is better) is
              the rigorous score; the hit rate is the friendly one. When no outcome is clearly
              ahead we say “too close to call” and score it as a draw: it is a hit only if the
              match is drawn. Those matches count in the 1X2 hit rate above.
            </p>
          </div>

          <Block className="lg:col-span-7">
            <Label>
              Last {track.recent.length} settled match{track.recent.length === 1 ? '' : 'es'} · newest first
            </Label>
            <ul className="anim-stagger-rows mt-2 divide-y divide-bd">
              {track.recent.map((r, i) => {
                const lean = lean1x2(r.pHome, r.pDraw, r.pAway)
                const leanName =
                  lean.kind === 'tight'
                    ? 'Too close to call, scored as a draw'
                    : lean.side === 'home'
                      ? r.home
                      : lean.side === 'away'
                        ? r.away
                        : 'Draw'
                return (
                  <li key={r.matchId} className="py-3.5 last:pb-0" style={{ '--i': i } as CSSProperties}>
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                      <span className="t-team">{r.home}</span>
                      <span className="t-num-sm">
                        {r.homeGoals}-{r.awayGoals}
                      </span>
                      <span className="t-team">{r.away}</span>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      <Call text={leanText(leanName, lean.p, lean.kind)} hit={r.hit} />
                      <Call text={`${r.over.label} ${pct(r.over.p)}`} hit={r.over.hit} />
                      <Call text={`${r.btts.label} ${pct(r.btts.p)}`} hit={r.btts.hit} />
                    </div>
                  </li>
                )
              })}
            </ul>
          </Block>
        </div>
      )}

      {/* Walk-forward backtest */}
      <h2 className="t-display-md mt-12">Walk-forward backtest - method validation</h2>
      {rows.length === 0 ? (
        <Block className="mt-4">
          <div className="t-display-md text-faint" aria-hidden="true">
            00
          </div>
          <p className="mt-2 text-mut">Backtest record is being computed. Check back shortly.</p>
        </Block>
      ) : (
        <>
          <Reveal className="mt-4">
            <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
              <Block className="p-3! sm:p-5! lg:p-6!">
                <span className="t-num-lg inline-flex items-baseline text-[clamp(26px,7vw,64px)]!">
                  <CountUpValue value={totalN} />
                </span>
                <Label className="mt-2">Matches backtested</Label>
              </Block>
              <Block className="p-3! sm:p-5! lg:p-6!">
                <span className="t-num-lg inline-flex items-baseline text-[clamp(26px,7vw,64px)]!">
                  <CountUpValue value={wRps} decimals={3} />
                </span>
                <Label className="mt-2">RPS · base-rate {f3(wBase)}</Label>
              </Block>
              <Block className="p-3! sm:p-5! lg:p-6!">
                <Numeral
                  value={beatsBoth}
                  unit={`/${rows.length}`}
                  size="lg"
                  countUp
                  className="text-[clamp(26px,7vw,64px)]!"
                />
                <Label className="mt-2">Beat both baselines</Label>
              </Block>
            </div>
          </Reveal>
          <ul className="mt-3 grid gap-2.5 lg:grid-cols-2">
            {rows.map((r, i) => {
              const beats = r.modelRps < r.baseRps && r.modelRps < r.homeRps
              return (
                <li key={r.competitionId}>
                  <Reveal delay={(i % 2) * 40}>
                    <div className="flex items-center justify-between gap-4 rounded-md bg-bg px-4 py-3.5 sm:px-5">
                      <div className="min-w-0">
                        <div className="t-team truncate">{r.competitionName}</div>
                        <div className="mt-1 flex flex-wrap items-baseline gap-x-2 text-[13px] text-mut">
                          <span>RPS</span>
                          <span className="t-num-sm text-ink">{f3(r.modelRps)}</span>
                          <span>
                            vs base {f3(r.baseRps)} · {r.nTest} matches
                          </span>
                        </div>
                      </div>
                      <span className="t-label inline-flex shrink-0 items-center gap-2 text-right">
                        <i
                          aria-hidden="true"
                          className={`block h-2.5 w-2.5 shrink-0 border-2 border-ink ${beats ? 'bg-ink' : ''}`}
                        />
                        {beats ? 'Beats both' : 'Not both'}
                      </span>
                    </div>
                  </Reveal>
                </li>
              )
            })}
          </ul>
          <p className="mt-3 flex items-center gap-2 text-[12.5px] text-mut">
            <i aria-hidden="true" className="block h-2.5 w-2.5 shrink-0 border-2 border-ink bg-ink" />A filled
            square marks a competition where the model beats both naive baselines on RPS.
          </p>
        </>
      )}
    </div>
  )
}

// One resolved market call: our pick and whether it landed. The chip says the outcome in a
// word, and a miss is the same size and weight as a hit.
function Call({ text, hit }: { text: string; hit: boolean }) {
  return (
    <Chip variant={hit ? 'hit' : 'miss'} size="sm">
      {hit ? 'Hit' : 'Miss'} · {text}
    </Chip>
  )
}

function Figure({ className = '', children }: { className?: string; children: ReactNode }) {
  return (
    <span
      className={`t-num-md inline-flex items-baseline text-[clamp(30px,8vw,40px)]! lg:text-[34px]! xl:text-[40px]! ${className}`}
    >
      {children}
    </span>
  )
}

function Stat({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      {children}
      <div className="t-label mt-1.5 text-inv-mut!">{label}</div>
    </div>
  )
}
