'use client'

import { useState, type ReactNode } from 'react'

const TABS = ['Head-to-head', 'Scorelines', 'Form', 'The model'] as const
type Tab = (typeof TABS)[number]

export default function MatchTabs({ panels }: { panels: Record<Tab, ReactNode> }) {
  const [active, setActive] = useState<Tab>('Head-to-head')
  return (
    <div>
      <div className="mt-6 flex flex-wrap gap-2 border-b border-bd">
        {TABS.map((t) => (
          <button
            key={t}
            onClick={() => setActive(t)}
            className={`relative mr-3.5 py-2.5 text-sm font-semibold ${active === t ? 'text-ink' : 'text-mut'}`}
          >
            {t}
            {active === t && <span className="absolute -bottom-px left-0 right-0 h-[3px] rounded bg-home" />}
          </button>
        ))}
      </div>
      <div className="pt-5" style={{ animation: 'rise .35s both' }}>{panels[active]}</div>
    </div>
  )
}
