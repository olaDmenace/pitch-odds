import { supabase } from '@/lib/supabase'

// Admin-only ops panel: is the machine turning? Freshness of predictions, odds capture volume,
// analytics rollup heartbeat, and explanation coverage of the visible set (sampled).
export default async function PipelineHealth() {
  const db = supabase()
  const [pred, odds, hb, pending] = await Promise.all([
    db.from('predictions').select('created_at').order('id', { ascending: false }).limit(1),
    db.from('odds').select('id', { count: 'exact', head: true }).eq('source', 'odds-api.io'),
    db.from('app_events_rollup_meta').select('refreshed_at').limit(1),
    db.from('predictions').select('id', { count: 'exact', head: true }).is('reasoning', null),
  ])
  // eslint-disable-next-line react-hooks/purity -- ops freshness needs the real clock
  const now = Date.now()
  const age = (iso?: string | null) =>
    iso ? `${Math.round((now - new Date(iso).getTime()) / 3600000)}h ago` : '—'
  const items: [string, string, boolean][] = [
    ['Last prediction write', age(pred.data?.[0]?.created_at), !!pred.data?.[0] && now - new Date(pred.data[0].created_at).getTime() < 36 * 3600000],
    ['Live odds snapshots (total)', String(odds.count ?? 0), (odds.count ?? 0) > 0],
    ['Rollup heartbeat', age(hb.data?.[0]?.refreshed_at), !!hb.data?.[0] && now - new Date(hb.data[0].refreshed_at).getTime() < 30 * 60000],
    ['Prediction rows missing reasoning', String(pending.count ?? 0), true],
  ]
  return (
    <div className="mx-auto max-w-3xl px-4 pt-6">
      <h2 className="font-display text-lg font-bold">Pipeline health</h2>
      <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {items.map(([label, value, ok]) => (
          <div key={label} className={`rounded-xl border px-4 py-3 ${ok ? 'border-bd bg-surface' : 'border-away/40 bg-away/10'}`}>
            <div className="font-display text-xl font-extrabold tabular-nums">{value}</div>
            <div className="mt-0.5 text-[11px] uppercase tracking-wider text-mut">{label}</div>
          </div>
        ))}
      </div>
    </div>
  )
}
