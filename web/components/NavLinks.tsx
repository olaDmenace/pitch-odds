'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'

export type NavLink = { href: string; label: string }

// One hamburger at every breakpoint — the link list outgrew an inline pill nav (ten items
// overflowed). Mobile gets a full-width sheet under the bar; desktop a right-aligned
// two-column dropdown. Links stay in the DOM only when open; crawlers get them from the
// sitemap and in-page links.
export default function NavLinks({ links }: { links: NavLink[] }) {
  const path = usePathname()
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const isActive = (href: string) => (href === '/' ? path === '/' : path.startsWith(href))

  // Route change = selection made: close the menu. Render-time state adjustment (the
  // React-sanctioned pattern) rather than an effect — catches back/forward navigation too.
  const [prevPath, setPrevPath] = useState(path)
  if (path !== prevPath) {
    setPrevPath(path)
    setOpen(false)
  }

  // Click outside / Escape closes it (matters now that desktop uses it too).
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div ref={rootRef} className="flex min-w-0 flex-1 items-center justify-end">
      <button
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-label={open ? 'Close menu' : 'Open menu'}
        className="inline-flex h-9 shrink-0 items-center gap-2 rounded-lg border border-bd bg-surface px-2.5 text-ink transition hover:border-home"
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
        <span className="hidden text-sm font-semibold sm:inline">Menu</span>
      </button>
      {open && (
        <nav className="absolute inset-x-0 top-[60px] z-20 border-b border-bd bg-page/95 px-4 pb-4 pt-2 backdrop-blur sm:inset-x-auto sm:right-4 sm:top-[64px] sm:w-[420px] sm:rounded-2xl sm:border sm:px-3 sm:pb-3 sm:shadow-xl">
          <div className="sm:grid sm:grid-cols-2 sm:gap-x-2">
            {links.map((l) => {
              const active = isActive(l.href)
              return (
                <Link
                  key={l.href}
                  href={l.href}
                  aria-current={active ? 'page' : undefined}
                  onClick={() => setOpen(false)}
                  className={`block rounded-lg px-3 py-2.5 text-[15px] font-semibold transition ${
                    active ? 'bg-surface text-ink' : 'text-mut hover:text-ink'
                  }`}
                >
                  {l.label}
                </Link>
              )
            })}
          </div>
        </nav>
      )}
    </div>
  )
}
