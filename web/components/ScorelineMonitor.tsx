import { supabase } from '@/lib/supabase'
import { getCompetitions } from '@/lib/queries'

type Row = {
  competition_id: number
  top_score_hit: boolean | null
  top3_score_hit: boolean | null
  p_top_score: number | null
}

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
    <div className="mx-auto max-w-3xl px-4 pt-8">
      <div className="rounded-2xl border border-bd bg-surface px-5 py-5">
        <h2 className="font-display text-lg font-extrabold">
          Scoreline accuracy <span className="text-[12px] font-normal text-mut">(private monitor — not published)</span>
        </h2>
        <p className="mt-1 text-[13px] leading-relaxed text-mut">
          Would &quot;exact score prediction&quot; hold up as a paid feature? Actual hit rate of the
          model&apos;s #1 scoreline and top-3, against the probability the model itself assigned to
          its #1 (what it expected to hit). Judge per competition and only with a real sample —
          tournament football is the model&apos;s weakest regime.
        </p>
        <table className="mt-3 w-full text-[13px]">
          <thead>
            <tr className="text-left text-[11px] uppercase tracking-wider text-mut">
              <th className="py-1.5 font-normal">Competition</th>
              <th className="py-1.5 text-right font-normal">n</th>
              <th className="py-1.5 text-right font-normal">Top-1 hit</th>
              <th className="py-1.5 text-right font-normal">Expected</th>
              <th className="py-1.5 text-right font-normal">Top-3 hit</th>
            </tr>
          </thead>
          <tbody>
            {[...groups.entries()]
              .sort((a, b) => b[1].length - a[1].length)
              .map(([cid, rs]) => {
                const s = stat(rs)
                return (
                  <tr key={cid} className="border-t border-bd">
                    <td className="py-1.5">{comps.get(cid)?.name ?? `#${cid}`}</td>
                    <td className="py-1.5 text-right font-display">{s.n}</td>
                    <td className="py-1.5 text-right font-display">{pctf(s.top1 / s.n)}</td>
                    <td className="py-1.5 text-right text-mut">{pctf(s.expected)}</td>
                    <td className="py-1.5 text-right font-display">{pctf(s.top3 / s.n)}</td>
                  </tr>
                )
              })}
            <tr className="border-t border-bd font-semibold">
              <td className="py-1.5">All</td>
              <td className="py-1.5 text-right font-display">{all.n}</td>
              <td className="py-1.5 text-right font-display">{pctf(all.top1 / all.n)}</td>
              <td className="py-1.5 text-right text-mut">{pctf(all.expected)}</td>
              <td className="py-1.5 text-right font-display">{pctf(all.top3 / all.n)}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  )
}
