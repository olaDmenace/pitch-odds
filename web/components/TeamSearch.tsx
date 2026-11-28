'use client'

import Link from 'next/link'
import { useMemo, useState } from 'react'
import TeamLogo from './TeamLogo'
import EmptyNote from './EmptyNote'
import Button from './ui/Button'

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
        placeholder="Search teams"
        aria-label="Search teams"
        className="mt-6 h-12 w-full max-w-[560px] rounded-sm border border-bd bg-surface px-4 text-[16px] text-ink outline-none placeholder:text-mut focus:border-ink"
      />
      <p className="t-label mt-3" aria-live="polite">
        {filtered.length} team{filtered.length === 1 ? '' : 's'}
      </p>
      {filtered.length > 0 ? (
        <div className="mt-3 grid gap-2 [grid-template-columns:repeat(auto-fill,minmax(min(100%,220px),1fr))]">
          {filtered.map((t) => (
            <Link
              key={t.id}
              href={`/team/${t.id}`}
              className="lift press flex min-h-12 items-center gap-2.5 rounded-[12px] bg-bg px-3.5 py-2.5"
            >
              <TeamLogo src={t.crest} name={t.name} size={22} />
              <span className="t-team truncate">{t.short ?? t.name}</span>
            </Link>
          ))}
        </div>
      ) : (
        <EmptyNote
          className="mt-3 max-w-[560px]"
          action={
            <Button variant="ghost" onClick={() => setQ('')}>
              Clear search
            </Button>
          }
        >
          No teams match “{q}”.
        </EmptyNote>
      )}
    </>
  )
}
