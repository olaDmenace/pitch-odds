'use client'

import { useState, type ReactNode } from 'react'

// Tabbed shell for the admin dashboard: each section is passed in as a server-rendered child
// (server components compose fine as children of a client component), and only the active one
// is displayed. All data is fetched once with the page; switching tabs is instant.
export default function AdminTabs({
  labels,
  children,
}: {
  labels: string[]
  children: ReactNode[]
}) {
  const [active, setActive] = useState(0)
  return (
    <div>
      <div className="mx-auto max-w-3xl px-4 pt-4">
        <div className="no-scrollbar flex gap-1.5 overflow-x-auto rounded-xl border border-bd bg-surface p-1.5">
          {labels.map((label, i) => (
            <button
              key={label}
              aria-pressed={active === i}
              onClick={() => setActive(i)}
              className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-[13px] font-semibold transition ${
                active === i ? 'bg-home text-on-home' : 'text-mut hover:text-ink'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      {children.map((child, i) => (
        <div key={labels[i]} className={active === i ? '' : 'hidden'}>
          {child}
        </div>
      ))}
    </div>
  )
}
