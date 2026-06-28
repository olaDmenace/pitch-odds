import type { Metadata } from 'next'
import { supabase } from '@/lib/supabase'

// First-party usage dashboard. Reads only the aggregate rollup views (never raw rows) via the
// anon key. Unlinked from the nav for now — it's aggregate-only and on-thesis, so it can be made
// public later if we want a usage counter alongside the track record.
export const revalidate = 300

export const metadata: Metadata = {
  title: 'Usage',
  robots: { index: false, follow: false },
}

type VisitRow = { day: string; visits: number; page_views: number }
type EventRow = { day: string; event: string; events: number; sessions: number }

const EVENT_LABEL: Record<string, string> = {
  page_view: 'Page views',
  match_opened: 'Matches opened',
  follow_toggled: 'Follows toggled',
  filter_changed: 'Filters changed',
}

async function load(): Promise<{ visits: VisitRow[]; events: EventRow[]; ok: boolean }> {
  try {
    const sb = supabase()
    const [v, e] = await Promise.all([
      sb.from('app_events_visits_daily').select('*').order('day', { ascending: false }).limit(45),
      sb.from('app_events_daily').select('*').order('day', { ascending: false }).limit(180),
    ])
    if (v.error || e.error) return { visits: [], events: [], ok: false }
    return {
      visits: (v.data ?? []) as VisitRow[],
      events: (e.data ?? []) as EventRow[],
      ok: true,
    }
  } catch {
    return { visits: [], events: [], ok: false }
  }
}

export default async function StatsPage() {
  const { visits, events, ok } = await load()

  // Totals over the most recent 30 days we have data for.
  const last30 = visits.slice(0, 30)
  const totalVisits = last30.reduce((s, r) => s + (r.visits ?? 0), 0)
  const totalViews = last30.reduce((s, r) => s + (r.page_views ?? 0), 0)
  const eventTotals = new Map<string, number>()
  for (const r of events) eventTotals.set(r.event, (eventTotals.get(r.event) ?? 0) + (r.events ?? 0))

  const maxVisits = Math.max(1, ...visits.map((r) => r.visits ?? 0))

  return (
    <div className="mx-auto max-w-3xl px-4 pb-20 pt-11">
      <div className="text-xs uppercase tracking-[0.18em] text-mut">First-party, cookieless</div>
      <h1 className="mt-2 font-display text-[34px] font-extrabold tracking-tight">Usage</h1>
      <p className="mt-1.5 max-w-[62ch] text-[15px] leading-relaxed text-mut">
        Anonymous, aggregate usage — daily visits and the interactions people take. No accounts, no
        cookies, no personal data; just counts we own, next to the predictions.
      </p>

      {!ok ? (
        <p className="mt-10 rounded-xl border border-bd bg-surface px-4 py-3 text-[14px] text-mut">
          No usage data yet — the <code>app_events</code> table isn&apos;t available. Apply migration{' '}
          <code>0010_app_events.sql</code> and traffic will start showing here.
        </p>
      ) : (
        <>
          <div className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat label="Visits · 30d" value={totalVisits} />
            <Stat label="Page views · 30d" value={totalViews} />
            <Stat label="Matches opened" value={eventTotals.get('match_opened') ?? 0} />
            <Stat label="Follows toggled" value={eventTotals.get('follow_toggled') ?? 0} />
          </div>

          <section className="mt-10">
            <h2 className="font-display text-lg font-bold">Daily visits</h2>
            {visits.length === 0 ? (
              <p className="mt-2 text-[14px] text-mut">No visits recorded yet.</p>
            ) : (
              <div className="mt-3 space-y-1.5">
                {visits.slice(0, 21).map((r) => (
                  <div key={r.day} className="flex items-center gap-3 text-[13px]">
                    <span className="w-24 shrink-0 tabular-nums text-mut">{r.day}</span>
                    <div className="h-3 flex-1 overflow-hidden rounded-full bg-surface">
                      <div
                        className="h-full rounded-full bg-home"
                        style={{ width: `${Math.round(((r.visits ?? 0) / maxVisits) * 100)}%` }}
                      />
                    </div>
                    <span className="w-20 shrink-0 text-right tabular-nums">
                      <b className="text-ink">{r.visits}</b>{' '}
                      <span className="text-mut">/ {r.page_views}</span>
                    </span>
                  </div>
                ))}
                <p className="pt-1 text-[11px] uppercase tracking-wider text-mut">
                  Visits / page views per day (UTC)
                </p>
              </div>
            )}
          </section>

          <section className="mt-10">
            <h2 className="font-display text-lg font-bold">Interactions</h2>
            <div className="mt-3 space-y-1.5">
              {(['page_view', 'match_opened', 'follow_toggled', 'filter_changed'] as const).map((ev) => (
                <div key={ev} className="flex items-baseline justify-between border-b border-bd py-1.5 text-[14px]">
                  <span className="text-mut">{EVENT_LABEL[ev]}</span>
                  <span className="tabular-nums font-semibold">{eventTotals.get(ev) ?? 0}</span>
                </div>
              ))}
            </div>
            <p className="mt-2 text-[12px] text-mut">All-time totals from the rollup.</p>
          </section>
        </>
      )}
    </div>
  )
}

// Deterministic thousands separator — avoids toLocaleString, which the purity lint flags in render.
function thousands(n: number): string {
  return n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',')
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border border-bd bg-surface px-4 py-3">
      <div className="font-display text-2xl font-extrabold tabular-nums">{thousands(value)}</div>
      <div className="mt-0.5 text-[11px] uppercase tracking-wider text-mut">{label}</div>
    </div>
  )
}
