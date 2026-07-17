'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'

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

      {/* Portal to <body>: the top bar's backdrop-blur makes it the containing block for
          fixed descendants, which would imprison a fixed overlay inside the 60px bar (the
          bug where the menu "fit the height of the navbar"). The menu only opens
          client-side, so the portal never runs during SSR. */}
      {open &&
        createPortal(
          <div
            className="fixed inset-0 z-40"
            onClick={(e) => {
              if (e.target === e.currentTarget) setOpen(false)
            }}
          >
            {/* Dimmed veil over the page; clicking it closes. */}
            <div
              className="anim-fade absolute inset-0 bg-black/55 backdrop-blur-sm"
              onClick={() => setOpen(false)}
              aria-hidden
            />
            {/* Full-height drawer anchored to the RIGHT edge, items stacked top-to-bottom. */}
            <div className="anim-drawer absolute inset-y-0 right-0 flex w-full max-w-[340px] flex-col overflow-y-auto border-l border-bd bg-page px-6 pb-10 shadow-2xl">
              <div className="flex h-[60px] shrink-0 items-center justify-between">
                <span className="font-display text-[20px] font-extrabold tracking-tight">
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
              <nav className="anim-stagger mt-3 flex flex-col">
                {links.map((l) => {
                  const active = isActive(l.href)
                  return (
                    <Link
                      key={l.href}
                      href={l.href}
                      aria-current={active ? 'page' : undefined}
                      onClick={() => setOpen(false)}
                      className={`border-b border-bd/60 py-3.5 font-display text-[20px] font-bold tracking-tight transition last:border-b-0 ${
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
          </div>,
          document.body
        )}
    </div>
  )
}
