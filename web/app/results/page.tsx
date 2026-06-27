import type { Metadata } from 'next'
import { getCalibration, getLiveTrackRecord } from '@/lib/queries'
import { lean1x2, leanText, pct } from '@/lib/format'

export const revalidate = 1800

export const metadata: Metadata = {
  title: 'Results',
  description:
    'Our live track record: every published prediction scored against the real result, plus the walk-forward backtest that validates the method.',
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

  return (
    <div className="mx-auto max-w-3xl px-4 pb-20 pt-11">
      <div className="text-xs uppercase tracking-[0.18em] text-mut">Honest track record</div>
      <h1 className="mt-2 font-display text-[34px] font-extrabold tracking-tight">Results</h1>
      <p className="mt-1.5 max-w-[60ch] text-[15px] leading-relaxed text-mut">
        Success here means <span className="text-ink">calibration</span> — when we say 60%, it should
        happen about 60% of the time — not profit. We don&apos;t claim to beat bookmakers.
      </p>

      {/* Live track record */}
      <h2 className="mt-8 font-display text-lg font-bold">Live — predictions vs reality</h2>
      {track.n === 0 ? (
        <p className="mt-2 max-w-[60ch] text-[15px] text-mut">
          No predictions have resolved yet — the live tally starts the moment upcoming fixtures finish.
          Until then, the walk-forward backtest below is the honest measure of the method.
        </p>
      ) : (
        <>
          {liveThin && (
            <p className="mt-3 rounded-xl border border-bd bg-bg px-4 py-3 text-[13px] leading-relaxed text-mut">
              <b className="text-ink">Early sample ({track.n} resolved).</b> Too few games to read as
              a track record yet — treat these figures as provisional. The walk-forward backtest
              below, run over thousands of past matches, is the honest measure until the live tally
              grows.
            </p>
          )}
          <div className="mt-4 grid grid-cols-3 gap-3">
            <Stat n={track.n.toLocaleString()} k="predictions resolved" />
            <Stat n={f3(track.meanRps)} k="live RPS · 1X2" good={!liveThin} />
            <Stat n={`${Math.round(track.hitRate * 100)}%`} k="1X2 call hit rate" />
          </div>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <Stat
              n={`${Math.round(track.ouHitRate * 100)}%`}
              k={`Over/Under 2.5 hit · Brier ${f3(track.brierOver25)}`}
            />
            <Stat
              n={`${Math.round(track.bttsHitRate * 100)}%`}
              k={`Both teams to score hit · Brier ${f3(track.brierBtts)}`}
            />
          </div>
          <p className="mt-3 text-[13px] text-mut">
            We call all three markets every match — not just the winner. A pick&apos;s percentage is
            its confidence, so a tight call that lands isn&apos;t oversold. Brier (lower is better) is
            the rigorous score; the hit rate is the friendly one.
          </p>
          <div className="mt-6">
            {track.recent.map((r) => {
              const lean = lean1x2(r.pHome, r.pDraw, r.pAway)
              const leanName =
                lean.kind === 'tight'
                  ? 'Too close to call'
                  : lean.side === 'home'
                    ? r.home
                    : lean.side === 'away'
                      ? r.away
                      : 'Draw'
              return (
                <div key={r.matchId} className="border-t border-bd py-3.5 first:border-t-0">
                  <div className="text-[15px] font-semibold">
                    {r.home} <b className="font-display">{r.homeGoals}–{r.awayGoals}</b> {r.away}
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    <Call text={leanText(leanName, lean.p, lean.kind)} hit={r.hit} />
                    <Call text={`${r.over.label} ${pct(r.over.p)}`} hit={r.over.hit} />
                    <Call text={`${r.btts.label} ${pct(r.btts.p)}`} hit={r.btts.hit} />
                  </div>
                </div>
              )
            })}
          </div>
        </>
      )}

      {/* Walk-forward backtest */}
      <h2 className="mt-10 font-display text-lg font-bold">Walk-forward backtest — method validation</h2>
      {rows.length === 0 ? (
        <p className="mt-2 text-mut">Backtest record is being computed. Check back shortly.</p>
      ) : (
        <>
          <div className="mt-4 grid grid-cols-3 gap-3">
            <Stat n={totalN.toLocaleString()} k="matches backtested" />
            <Stat n={f3(wRps)} k={`RPS · base-rate ${f3(wBase)}`} good />
            <Stat n={`${beatsBoth}/${rows.length}`} k="beat both baselines" />
          </div>
          <div className="mt-6">
            {rows.map((r) => {
              const beats = r.modelRps < r.baseRps && r.modelRps < r.homeRps
              return (
                <div key={r.competitionId} className="flex items-center justify-between border-t border-bd py-3 first:border-t-0">
                  <div>
                    <div className="text-[15px] font-semibold">{r.competitionName}</div>
                    <div className="mt-0.5 text-[13px] text-mut">
                      RPS <b className="text-ink">{f3(r.modelRps)}</b> vs base {f3(r.baseRps)} · {r.nTest} matches
                    </div>
                  </div>
                  <span
                    className={`grid h-7 w-7 place-items-center rounded-lg text-sm font-extrabold ${
                      beats ? 'bg-home text-on-home' : 'bg-away/20 text-away-ink'
                    }`}
                  >
                    {beats ? '✓' : '✕'}
                  </span>
                </div>
              )
            })}
          </div>
        </>
      )}
    </div>
  )
}

// One resolved market call: our pick + whether it landed. Green = hit, red = miss.
function Call({ text, hit }: { text: string; hit: boolean }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[12px] ${
        hit ? 'border-home/40 bg-home/10 text-ink' : 'border-away/40 bg-away/10 text-away-ink'
      }`}
    >
      {text} <b>{hit ? '✓' : '✕'}</b>
    </span>
  )
}

function Stat({ n, k, good }: { n: string; k: string; good?: boolean }) {
  return (
    <div className="rounded-2xl border border-bd bg-bg p-3.5 sm:p-[18px]">
      <div className={`font-display text-[clamp(22px,6vw,30px)] font-extrabold tabular-nums ${good ? 'text-home' : ''}`}>{n}</div>
      <div className="mt-1 text-[11px] text-mut sm:text-xs">{k}</div>
    </div>
  )
}
