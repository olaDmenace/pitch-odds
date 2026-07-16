'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'

export type NavLink = { href: string; label: string }

// Desktop: the familiar inline pill nav. Mobile (<sm): a hamburger opening a full-width sheet
// under the top bar — no more horizontal scrolling through nine links on a phone.
export default function NavLinks({ links }: { links: NavLink[] }) {
  const path = usePathname()
  const [open, setOpen] = useState(false)
  const isActive = (href: string) => (href === '/' ? path === '/' : path.startsWith(href))

  // Route change = selection made: close the sheet.
  useEffect(() => setOpen(false), [path])

  return (
    <>
      {/* Desktop / tablet */}
      <nav className="no-scrollbar -mx-1 hidden min-w-0 flex-1 items-center gap-x-0.5 overflow-x-auto px-1 sm:flex">
        {links.map((l) => {
          const active = isActive(l.href)
          return (
            <Link
              key={l.href}
              href={l.href}
              aria-current={active ? 'page' : undefined}
              className={`shrink-0 whitespace-nowrap rounded-full px-3 py-1.5 text-sm font-semibold transition ${
                active ? 'bg-surface text-ink' : 'text-mut hover:text-ink'
              }`}
            >
              {l.label}
            </Link>
          )
        })}
      </nav>

      {/* Mobile: spacer + hamburger */}
      <div className="min-w-0 flex-1 sm:hidden" />
      <button
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-label={open ? 'Close menu' : 'Open menu'}
        className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-bd bg-surface text-ink sm:hidden"
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
          {open ? (
            <>
              <path d="M6 6l12 12" />
              <path d="M18 6L6 18" />
            </>
          ) : (
            <>
              <path d="M4 7h16" />
              <path d="M4 12h16" />
              <path d="M4 17h16" />
            </>
          )}
        </svg>
      </button>
      {open && (
        <nav className="absolute inset-x-0 top-[60px] z-20 border-b border-bd bg-page/95 px-4 pb-4 pt-2 backdrop-blur sm:hidden">
          {links.map((l) => {
            const active = isActive(l.href)
            return (
              <Link
                key={l.href}
                href={l.href}
                aria-current={active ? 'page' : undefined}
                onClick={() => setOpen(false)}
                className={`block rounded-lg px-3 py-2.5 text-[15px] font-semibold transition ${
                  active ? 'bg-surface text-ink' : 'text-mut'
                }`}
              >
                {l.label}
              </Link>
            )
          })}
        </nav>
      )}
    </>
  )
}
