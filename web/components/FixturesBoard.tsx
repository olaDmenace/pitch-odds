'use client'

import Link from 'next/link'
import { useState } from 'react'
import ProbBar from './ProbBar'
import TeamLogo from './TeamLogo'
import { leanText, pct } from '@/lib/format'
import type { FixtureVM } from '@/lib/fixtures'

export type { FixtureVM }
export type CompVM = { id: number; name: string; count: number; emblem?: string | null; lowConfidence?: boolean }

export default function FixturesBoard({ items, comps }: { items: FixtureVM[]; comps: CompVM[] }) {
  const [league, setLeague] = useState<number | 'all'>('all')
  const shown = league === 'all' ? items : items.filter((i) => i.compId === league)
  const groups = comps.filter((c) => league === 'all' || c.id === league)

  return (
    <>
      <div className="mt-5 flex flex-wrap gap-2">
        <Chip active={league === 'all'} onClick={() => setLeague('all')} label="All" count={items.length} />
        {comps.map((c) => (
          <Chip key={c.id} active={league === c.id} onClick={() => setLeague(c.id)} label={c.name} count={c.count} />
        ))}
      </div>

      {shown.length === 0 && <p className="mt-8 text-mut">No fixtures for this filter.</p>}

      {groups.map((c) => {
        const list = shown.filter((i) => i.compId === c.id)
        if (list.length === 0) return null
        return (
          <section key={c.id}>
            <div className="mb-3 mt-9 flex items-baseline justify-between gap-3">
              <span className="inline-flex items-center gap-2 font-display text-lg font-bold">
                <TeamLogo src={c.emblem ?? null} name={c.name} size={22} />
                {c.name}
                {c.lowConfidence && (
                  <span className="ml-2 rounded-full border border-away/40 bg-away/10 px-2 py-0.5 align-middle text-[10px] font-semibold uppercase tracking-wider text-away-ink">
                    low confidence
                  </span>
                )}
              </span>
              <span className="shrink-0 text-xs uppercase tracking-wider text-mut">{list.length} matches</span>
            </div>
            <div className="grid gap-2.5 [grid-template-columns:repeat(auto-fill,minmax(min(100%,280px),1fr))]">
              {list.map((f) => <Card key={f.id} f={f} />)}
            </div>
          </section>
        )
      })}
    </>
  )
}

function Chip({ active, onClick, label, count }: { active: boolean; onClick: () => void; label: string; count: number }) {
  return (
    <button
      onClick={onClick}
      className={`rounded-full border px-3.5 py-1.5 text-[13px] transition ${
        active ? 'border-home bg-home font-semibold text-on-home' : 'border-bd bg-surface text-mut hover:text-ink'
      }`}
    >
      {label} <span className="opacity-60">{count}</span>
    </button>
  )
}

function Card({ f }: { f: FixtureVM }) {
  const when = new Date(f.iso)
  const date = when.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
  const time = when.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  return (
    <Link
      href={`/match/${f.id}`}
      className="flex flex-col gap-3 rounded-2xl border border-bd bg-bg p-[18px] transition hover:-translate-y-0.5 hover:border-home/50"
    >
      <div className="flex items-center justify-between text-[11px] uppercase tracking-[0.1em] text-mut">
        <span>{date}</span>
        <span>{time}</span>
      </div>
      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[15px] font-semibold leading-snug">
        <span className="inline-flex items-center gap-1.5">
          <TeamLogo src={f.homeCrest} name={f.home} /> {f.home}
        </span>
        <span className="text-mut">vs</span>
        <span className="inline-flex items-center gap-1.5 text-away-ink">
          <TeamLogo src={f.awayCrest} name={f.away} /> {f.away}
        </span>
      </div>
      <ProbBar home={f.pHome} draw={f.pDraw} away={f.pAway} size="sm" />
      <div className="flex items-center justify-between text-xs text-mut">
        <span className="font-display text-ink">{leanText(f.leanName, f.leanP, f.leanKind)}</span>
        <span>O2.5 {pct(f.pOver)} · BTTS {pct(f.pBtts)}</span>
      </div>
      <p className="text-[12px] leading-snug text-mut">{f.leanWhy}</p>
    </Link>
  )
}
