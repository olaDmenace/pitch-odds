import Link from 'next/link'
import { getCalibration, getLiveTrackRecord } from '@/lib/queries'
import { pctInt } from '@/lib/ticks'
import Label from './ui/Label'
import Numeral from './ui/Numeral'

const f3 = (n: number) => n.toFixed(3)

// The record, in one inverse block: three numbers and a grid of the latest settled calls with
// hits and misses at the same size. Leads with the leak-free backtest (thousands of matches)
// and shows the live tally beside it. Renders nothing until there is backtest data.
export default async function TrackRecordStrip() {
  const [rows, track] = await Promise.all([getCalibration(), getLiveTrackRecord()])
  if (rows.length === 0) return null

  const totalN = rows.reduce((s, r) => s + r.nTest, 0)
  const wRps = totalN ? rows.reduce((s, r) => s + r.modelRps * r.nTest, 0) / totalN : 0
  const wBase = totalN ? rows.reduce((s, r) => s + r.baseRps * r.nTest, 0) / totalN : 0
  const beatsBoth = rows.filter((r) => r.modelRps < r.baseRps && r.modelRps < r.homeRps).length
  // Oldest on the left, newest on the right - the grid reads like a timeline.
  const recent = [...track.recent].reverse()

  return (
    <Link
      href="/results"
      aria-label="Track record - open results and calibration"
      className="anim-rise block rounded-lg bg-inv p-5 text-on-inv sm:p-6"
      style={{ '--delay': '140ms' } as React.CSSProperties}
    >
      <div className="flex items-center justify-between gap-3">
        <Label className="text-inv-mut!">Track record</Label>
        <span className="t-label text-inv-mut!">
          Results <span aria-hidden="true">&rarr;</span>
        </span>
      </div>

      <div className="mt-4 grid grid-cols-3 gap-3">
        <Stat label="Backtested">
          <Numeral value={totalN.toLocaleString('en-GB')} size="md" className="text-[clamp(30px,8vw,40px)]! lg:text-[34px]! xl:text-[40px]!" />
        </Stat>
        <Stat label={`RPS · base ${f3(wBase)}`}>
          <Numeral value={f3(wRps)} size="md" className="text-[clamp(30px,8vw,40px)]! text-hero lg:text-[34px]! xl:text-[40px]!" />
        </Stat>
        <Stat label="Beat both baselines">
          <Numeral value={beatsBoth} unit={`/${rows.length}`} size="md" className="text-[clamp(30px,8vw,40px)]! lg:text-[34px]! xl:text-[40px]! [&_.t-unit]:text-inv-mut" />
        </Stat>
      </div>

      {recent.length > 0 && (
        <div className="mt-5">
          <div className="flex items-baseline justify-between gap-3">
            <Label className="text-inv-mut!">Last {recent.length} settled calls</Label>
            {track.n > 0 && (
              <span className="t-label text-inv-mut!">
                {pctInt(track.hitRate)}% of {track.n.toLocaleString('en-GB')} live calls hit
              </span>
            )}
          </div>
          <div
            role="img"
            aria-label={`${recent.filter((r) => r.hit).length} hits and ${recent.filter((r) => !r.hit).length} misses in the last ${recent.length} settled calls`}
            className="mt-2 flex gap-[3px]"
          >
            {recent.map((r, i) => (
              <i
                key={r.matchId}
                aria-hidden="true"
                className={`anim-pop block h-4 w-1.5 rounded-[1px] ${r.hit ? 'bg-hit' : 'bg-on-inv'}`}
                style={{ '--delay': `${260 + i * 10}ms` } as React.CSSProperties}
              />
            ))}
          </div>
          <div className="mt-1.5 flex gap-4 text-[11px] text-inv-mut">
            <span className="inline-flex items-center gap-1.5">
              <i aria-hidden="true" className="block h-2.5 w-1.5 rounded-[1px] bg-hit" /> Hit
            </span>
            <span className="inline-flex items-center gap-1.5">
              <i aria-hidden="true" className="block h-2.5 w-1.5 rounded-[1px] bg-on-inv" /> Miss
            </span>
          </div>
        </div>
      )}

      <p className="mt-4 text-[12.5px] leading-relaxed text-inv-mut">
        Walk-forward backtest - fit on the past, predict the next round, never peeking ahead.
        {track.n > 0
          ? ` ${track.n.toLocaleString('en-GB')} live prediction${track.n === 1 ? '' : 's'} scored so far.`
          : ''}{' '}
        Our numbers blend the model with bookmaker prices, and every call is scored - hits and
        misses alike.
      </p>
    </Link>
  )
}

function Stat({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      {children}
      <div className="t-label mt-1.5 text-inv-mut!">{label}</div>
    </div>
  )
}
