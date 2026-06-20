import { getCalibration } from '@/lib/queries'

export const revalidate = 1800

const f3 = (n: number) => n.toFixed(3)

export default async function ResultsPage() {
  const rows = await getCalibration()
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
        happen about 60% of the time — not profit. We don&apos;t claim to beat bookmakers. Below is our
        walk-forward backtest record; the live tally grows as upcoming fixtures resolve.
      </p>

      {rows.length === 0 ? (
        <p className="mt-8 text-mut">Backtest record is being computed. Check back shortly.</p>
      ) : (
        <>
          <div className="mt-6 grid grid-cols-3 gap-3">
            <div className="rounded-2xl border border-bd bg-bg p-[18px]">
              <div className="font-display text-[30px] font-extrabold tabular-nums">{totalN.toLocaleString()}</div>
              <div className="mt-1 text-xs text-mut">matches backtested</div>
            </div>
            <div className="rounded-2xl border border-bd bg-bg p-[18px]">
              <div className="font-display text-[30px] font-extrabold tabular-nums text-home">{f3(wRps)}</div>
              <div className="mt-1 text-xs text-mut">RPS · base-rate {f3(wBase)}</div>
            </div>
            <div className="rounded-2xl border border-bd bg-bg p-[18px]">
              <div className="font-display text-[30px] font-extrabold tabular-nums">{beatsBoth}/{rows.length}</div>
              <div className="mt-1 text-xs text-mut">beat both baselines</div>
            </div>
          </div>

          <div className="mt-7">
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
