'use client'

import { useState } from 'react'

type VisitRow = { day: string; visits: number; page_views: number }
const PAGE_SIZE = 14

// Paginated daily-visits bars (client) — the server passes the full history it fetched and
// this pages through it two weeks at a time.
export default function VisitsTable({ rows, maxVisits }: { rows: VisitRow[]; maxVisits: number }) {
  const [page, setPage] = useState(1)
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE))
  const shown = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)
  return (
    <div className="mt-3">
      <div className="space-y-1.5">
        {shown.map((r) => (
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
      </div>
      {pages > 1 && (
        <div className="mt-3 flex items-center justify-between text-[12px]">
          <span className="text-mut">
            {rows.length} days · page {page} of {pages}
          </span>
          <span className="flex gap-1.5">
            <button
              onClick={() => setPage(page - 1)}
              disabled={page <= 1}
              className="rounded-lg border border-bd bg-bg px-2.5 py-1 transition enabled:hover:text-ink disabled:opacity-40"
            >
              Newer
            </button>
            <button
              onClick={() => setPage(page + 1)}
              disabled={page >= pages}
              className="rounded-lg border border-bd bg-bg px-2.5 py-1 transition enabled:hover:text-ink disabled:opacity-40"
            >
              Older
            </button>
          </span>
        </div>
      )}
    </div>
  )
}
