'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'

export type NavLink = { href: string; label: string }

// One hamburger at every breakpoint, opening a FULL-SCREEN overlay: the page dims behind a
// blurred veil and the links stack top-to-bottom in a single centred column — the same
// experience on a phone and a 27" monitor (a corner-anchored dropdown looked lost on large
// screens). Escape, the ✕, or a click on the veil closes it.
export default function NavLinks({ links }: { links: NavLink[] }) {
  const path = usePathname()
  const [open, setOpen] = useState(false)
  const isActive = (href: string) => (href === '/' ? path === '/' : path.startsWith(href))

  // Route change = selection made: close the menu. Render-time state adjustment (the
  // React-sanctioned pattern) rather than an effect — catches back/forward navigation too.
  const [prevPath, setPrevPath] = useState(path)
  if (path !== prevPath) {
    setPrevPath(path)
    setOpen(false)
  }

  // Escape closes; the page behind must not scroll while the overlay is up.
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('keydown', onKey)
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = prevOverflow
    }
  }, [open])

  return (
    <div className="flex min-w-0 flex-1 items-center justify-end">
      <button
        onClick={() => setOpen(true)}
        aria-expanded={open}
        aria-label="Open menu"
        className="inline-flex h-9 shrink-0 items-center gap-2 rounded-lg border border-bd bg-surface px-2.5 text-ink transition hover:border-home"
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
          <path d="M4 7h16" />
          <path d="M4 12h16" />
          <path d="M4 17h16" />
        </svg>
        <span className="hidden text-sm font-semibold sm:inline">Menu</span>
      </button>

      {open && (
        <div
          className="fixed inset-0 z-40 overflow-y-auto bg-page/80 backdrop-blur-md"
          onClick={(e) => {
            if (e.target === e.currentTarget) setOpen(false)
          }}
        >
          <div className="mx-auto flex min-h-full w-full max-w-md flex-col px-6 pb-10">
            <div className="flex h-[60px] items-center justify-between">
              <span className="font-display text-[22px] font-extrabold tracking-tight">
                Pitch<span className="text-home">Odds</span>
              </span>
              <button
                onClick={() => setOpen(false)}
                aria-label="Close menu"
                className="grid h-9 w-9 place-items-center rounded-lg border border-bd bg-surface text-ink transition hover:border-home"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
                  <path d="M6 6l12 12" />
                  <path d="M18 6L6 18" />
                </svg>
              </button>
            </div>
            <nav className="mt-4 flex flex-col">
              {links.map((l) => {
                const active = isActive(l.href)
                return (
                  <Link
                    key={l.href}
                    href={l.href}
                    aria-current={active ? 'page' : undefined}
                    onClick={() => setOpen(false)}
                    className={`border-b border-bd/60 py-3.5 font-display text-[22px] font-bold tracking-tight transition last:border-b-0 ${
                      active ? 'text-home' : 'text-ink hover:text-home'
                    }`}
                  >
                    {l.label}
                  </Link>
                )
              })}
            </nav>
            <p className="mt-6 text-[12px] text-mut">
              Statistics &amp; information — never betting advice. 18+.
            </p>
          </div>
        </div>
      )}
    </div>
  )
}
