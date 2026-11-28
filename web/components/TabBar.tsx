'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { isActiveLink, type NavLink } from './NavLinks'

const icon = (d: ReactNode) => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {d}
  </svg>
)
const ICONS: Record<string, ReactNode> = {
  '/': icon(<><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></>),
  '/slips': icon(<><path d="M6 3h12v18l-3-2-3 2-3-2-3 2z" /><path d="M9 8h6M9 12h6" /></>),
  '/mix': icon(<><path d="M4 7h3l10 10h3M4 17h3l3-3M14 10l3-3h3" /><path d="M18 5l2 2-2 2M18 15l2 2-2 2" /></>),
  '/results': icon(<><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></>),
  more: icon(<><circle cx="5" cy="12" r="1.4" /><circle cx="12" cy="12" r="1.4" /><circle cx="19" cy="12" r="1.4" /></>),
}

// Bottom tab bar for web under 1024px: Fixtures, Slips, Mix, Results, More. The active tab is
// ink with a 4px signal dot that scales in; "More" opens a bottom sheet with every other link.
export default function TabBar({ tabs, more }: { tabs: NavLink[]; more: NavLink[] }) {
  const path = usePathname()
  const [sheet, setSheet] = useState<'closed' | 'open' | 'closing'>('closed')
  const moreActive = more.some((l) => isActiveLink(path, l.href))

  const [prevPath, setPrevPath] = useState(path)
  if (path !== prevPath) {
    setPrevPath(path)
    setSheet('closed')
  }

  // Escape closes; the page behind must not scroll while the sheet is up.
  useEffect(() => {
    if (sheet === 'closed') return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setSheet('closing')
    document.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = prev
    }
  }, [sheet])

  const tabCls = (active: boolean) =>
    `relative flex h-full flex-1 flex-col items-center justify-center gap-0.5 ${active ? 'text-ink' : 'text-faint'}`
  const dot = (active: boolean) => (
    <i
      aria-hidden="true"
      className="absolute top-1.5 h-1 w-1 rounded-full bg-signal"
      style={{ transform: `scale(${active ? 1 : 0})`, transition: 'transform var(--dur-fast) var(--ease-out)' }}
    />
  )
  const text = (s: string) => (
    <span className="pt-[0.1em] font-display text-[12.5px] font-semibold uppercase leading-none tracking-[0.06em]">{s}</span>
  )

  return (
    <>
      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-bd bg-surface pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        <div className="mx-auto flex h-(--tabbar-h) max-w-[640px] items-stretch">
          {tabs.map((t) => {
            const active = isActiveLink(path, t.href) && sheet === 'closed'
            return (
              <Link key={t.href} href={t.href} aria-current={active ? 'page' : undefined} className={tabCls(active)}>
                {dot(active)}
                {ICONS[t.href] ?? ICONS.more}
                {text(t.label)}
              </Link>
            )
          })}
          <button
            type="button"
            aria-expanded={sheet === 'open'}
            aria-haspopup="dialog"
            onClick={() => setSheet(sheet === 'open' ? 'closing' : 'open')}
            className={tabCls(sheet !== 'closed' || moreActive)}
          >
            {dot(sheet !== 'closed' || moreActive)}
            {ICONS.more}
            {text('More')}
          </button>
        </div>
      </nav>

      {/* Portal to <body>: the top bar's backdrop-blur would trap a fixed child. */}
      {sheet !== 'closed' &&
        createPortal(
          <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="More">
            <div
              aria-hidden="true"
              onClick={() => setSheet('closing')}
              className="absolute inset-0 bg-black/50"
              style={{ animation: `${sheet === 'closing' ? 'fade-out 220ms var(--ease-in)' : 'fade-in var(--dur-slow) var(--ease-out)'} both` }}
            />
            <div
              onAnimationEnd={(e) => {
                if (sheet === 'closing' && e.target === e.currentTarget) setSheet('closed')
              }}
              className="absolute inset-x-0 bottom-0 max-h-[82dvh] overflow-y-auto rounded-t-lg bg-surface px-5 pb-[calc(env(safe-area-inset-bottom)+20px)] pt-2.5 shadow-overlay"
              style={{
                animation:
                  sheet === 'closing'
                    ? 'sheet-up 220ms var(--ease-in) reverse both'
                    : 'sheet-up var(--dur-slow) var(--ease-out) both',
              }}
            >
              <div aria-hidden="true" className="mx-auto mb-2 h-1 w-9 rounded-full bg-bd" />
              <div className="anim-stagger-rows flex flex-col">
                {more.map((l, i) => (
                  <Link
                    key={l.href}
                    href={l.href}
                    onClick={() => setSheet('closed')}
                    style={{ '--i': i } as CSSProperties}
                    className={`flex h-14 items-center justify-between border-b border-bd pt-[0.14em] font-display text-[22px] font-semibold uppercase leading-none tracking-[0.03em] last:border-b-0 ${
                      isActiveLink(path, l.href) ? 'text-signal-ink' : 'text-ink'
                    }`}
                  >
                    {l.label}
                    <span aria-hidden="true" className="text-faint">
                      &rarr;
                    </span>
                  </Link>
                ))}
              </div>
              <p className="mt-4 text-[12px] text-mut">Statistics &amp; information - never betting advice. 18+.</p>
            </div>
          </div>,
          document.body
        )}
    </>
  )
}
