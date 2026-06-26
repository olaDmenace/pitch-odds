'use client'

import Link from 'next/link'
import { useMemo, useState } from 'react'
import TeamLogo from './TeamLogo'

export type TeamItem = { id: number; name: string; short: string | null; crest: string | null }

export default function TeamSearch({ teams }: { teams: TeamItem[] }) {
  const [q, setQ] = useState('')
  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase()
    if (!s) return teams
    return teams.filter(
      (t) => t.name.toLowerCase().includes(s) || (t.short ?? '').toLowerCase().includes(s),
    )
  }, [q, teams])

  return (
    <>
      <input
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search teams…"
        aria-label="Search teams"
        className="mt-5 w-full rounded-xl border border-bd bg-surface px-4 py-2.5 text-[15px] outline-none transition focus:border-home"
      />
      <p className="mt-2 text-xs text-mut">
        {filtered.length} team{filtered.length === 1 ? '' : 's'}
      </p>
      <div className="mt-4 grid gap-2 [grid-template-columns:repeat(auto-fill,minmax(min(100%,220px),1fr))]">
        {filtered.map((t) => (
          <Link
            key={t.id}
            href={`/team/${t.id}`}
            className="flex items-center gap-2.5 rounded-xl border border-bd bg-bg px-3.5 py-2.5 text-[15px] transition hover:-translate-y-0.5 hover:border-home/50"
          >
            <TeamLogo src={t.crest} name={t.name} />
            <span className="truncate">{t.short ?? t.name}</span>
          </Link>
        ))}
      </div>
      {filtered.length === 0 && <p className="mt-6 text-mut">No teams match “{q}”.</p>}
    </>
  )
}
