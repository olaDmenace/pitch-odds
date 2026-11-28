import { supabase } from '@/lib/supabase'
import { getCompetitions } from '@/lib/queries'
import Label from './ui/Label'

type Row = {
  competition_id: number
  top_score_hit: boolean | null
  top3_score_hit: boolean | null
  p_top_score: number | null
}

// Table numerals: Archivo 700, tabular, so columns of percentages line up.
const NUM = 'py-2 pl-2 text-right font-bold tabular-nums'

// Private exact-scoreline accuracy monitor (admin page only). Decides whether "score
// prediction" is worth productising: actual top-1 / top-3 hit rates vs the probability the
// model itself assigned to its #1 scoreline (its own expected hit rate). Not public.
export default async function ScorelineMonitor() {
  const db = supabase()
  const [{ data }, comps] = await Promise.all([
    db
      .from('prediction_scores')
      .select('competition_id, top_score_hit, top3_score_hit, p_top_score')
      .not('top_score_hit', 'is', null)
      .limit(5000),
    getCompetitions(),
  ])
  const rows = (data ?? []) as Row[]
  if (rows.length === 0) return null

  const groups = new Map<number, Row[]>()
  for (const r of rows) {
    const g = groups.get(r.competition_id) ?? []
    g.push(r)
    groups.set(r.competition_id, g)
  }
  const stat = (rs: Row[]) => ({
    n: rs.length,
    top1: rs.filter((r) => r.top_score_hit).length,
    top3: rs.filter((r) => r.top3_score_hit).length,
    expected: rs.reduce((a, r) => a + (r.p_top_score ?? 0), 0) / rs.length,
  })
  const all = stat(rows)
  const pctf = (x: number) => `${(x * 100).toFixed(1)}%`

  return (
    <div className="wrap pt-8">
      <div className="rounded-md bg-bg p-4 sm:p-5 lg:p-6">
        <Label>Private monitor - not published</Label>
        <h2 className="t-display-sm mt-2">Scoreline accuracy</h2>
        <p className="t-body-sm mt-2 max-w-[70ch] text-mut">
          Would “exact score prediction” hold up as a paid feature? Actual hit rate of the
          model’s #1 scoreline and top-3, against the probability the model itself assigned to
          its #1 (what it expected to hit). Judge per competition and only with a real sample -
          tournament football is the model’s weakest regime.
        </p>
        <div className="no-scrollbar mt-4 overflow-x-auto">
          <table className="w-full min-w-[440px] border-collapse text-[13.5px]">
            <thead>
              <tr>
                <th scope="col" className="t-label py-2 text-left">Competition</th>
                <th scope="col" className="t-label py-2 pl-2 text-right">n</th>
                <th scope="col" className="t-label py-2 pl-2 text-right">Top-1 hit</th>
                <th scope="col" className="t-label py-2 pl-2 text-right">Expected</th>
                <th scope="col" className="t-label py-2 pl-2 text-right">Top-3 hit</th>
              </tr>
            </thead>
            <tbody>
              {[...groups.entries()]
                .sort((a, b) => b[1].length - a[1].length)
                .map(([cid, rs]) => {
                  const s = stat(rs)
                  return (
                    <tr key={cid} className="border-t border-bd">
                      <th scope="row" className="py-2 text-left font-medium">{comps.get(cid)?.name ?? `#${cid}`}</th>
                      <td className={NUM}>{s.n}</td>
                      <td className={NUM}>{pctf(s.top1 / s.n)}</td>
                      <td className={`${NUM} text-mut`}>{pctf(s.expected)}</td>
                      <td className={NUM}>{pctf(s.top3 / s.n)}</td>
                    </tr>
                  )
                })}
              {/* The total row is lifted on the surface fill. */}
              <tr className="border-t border-bd bg-surface">
                <th scope="row" className="t-team py-2.5 pl-3 text-left">All</th>
                <td className={NUM}>{all.n}</td>
                <td className={NUM}>{pctf(all.top1 / all.n)}</td>
                <td className={`${NUM} text-mut`}>{pctf(all.expected)}</td>
                <td className={`${NUM} pr-3`}>{pctf(all.top3 / all.n)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
