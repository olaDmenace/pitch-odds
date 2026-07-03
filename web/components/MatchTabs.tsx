'use client'

import { useRef, useState, type ReactNode } from 'react'

const TABS = ['Head-to-head', 'Scorelines', 'Form', 'The model'] as const
type Tab = (typeof TABS)[number]

const slug = (t: Tab) => t.toLowerCase().replace(/[^a-z]+/g, '-')

export default function MatchTabs({ panels }: { panels: Record<Tab, ReactNode> }) {
  const [active, setActive] = useState<Tab>('Head-to-head')
  const listRef = useRef<HTMLDivElement>(null)

  // ARIA tabs pattern: roving tabindex + Left/Right (and Home/End) to move between tabs.
  const onKeyDown = (e: React.KeyboardEvent) => {
    const i = TABS.indexOf(active)
    let next: number | null = null
    if (e.key === 'ArrowRight') next = (i + 1) % TABS.length
    else if (e.key === 'ArrowLeft') next = (i - 1 + TABS.length) % TABS.length
    else if (e.key === 'Home') next = 0
    else if (e.key === 'End') next = TABS.length - 1
    if (next === null) return
    e.preventDefault()
    setActive(TABS[next])
    const buttons = listRef.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]')
    buttons?.[next]?.focus()
  }

  return (
    <div>
      <div
        ref={listRef}
        role="tablist"
        aria-label="Match details"
        onKeyDown={onKeyDown}
        className="mt-6 flex flex-wrap gap-2 border-b border-bd"
      >
        {TABS.map((t) => (
          <button
            key={t}
            role="tab"
            id={`tab-${slug(t)}`}
            aria-selected={active === t}
            aria-controls={`panel-${slug(t)}`}
            tabIndex={active === t ? 0 : -1}
            onClick={() => setActive(t)}
            className={`relative mr-3.5 py-2.5 text-sm font-semibold ${active === t ? 'text-ink' : 'text-mut'}`}
          >
            {t}
            {active === t && <span className="absolute -bottom-px left-0 right-0 h-[3px] rounded bg-home" />}
          </button>
        ))}
      </div>
      <div
        role="tabpanel"
        id={`panel-${slug(active)}`}
        aria-labelledby={`tab-${slug(active)}`}
        className="pt-5"
        style={{ animation: 'rise .35s both' }}
      >
        {panels[active]}
      </div>
    </div>
  )
}
