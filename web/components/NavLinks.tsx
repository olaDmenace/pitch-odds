'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'

export type NavLink = { href: string; label: string }

export const isActiveLink = (path: string, href: string) => {
  const clean = href.split('#')[0] || '/'
  if (href.includes('#')) return false
  return clean === '/' ? path === '/' : path.startsWith(clean)
}

const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect

// Desktop navigation (1024px and up): inline Teko links with one 3px signal underline that
// slides to the active link, and a "More" dropdown for the long tail. Under 1024px the fixed
// tab bar (TabBar.tsx) takes over and this renders nothing.
export default function NavLinks({ primary, more }: { primary: NavLink[]; more: NavLink[] }) {
  const path = usePathname()
  const rowRef = useRef<HTMLDivElement>(null)
  const lineRef = useRef<HTMLElement>(null)
  const [open, setOpen] = useState(false)
  const moreActive = more.some((l) => isActiveLink(path, l.href))

  // Route change = selection made: close the dropdown (render-time state adjustment).
  const [prevPath, setPrevPath] = useState(path)
  if (path !== prevPath) {
    setPrevPath(path)
    setOpen(false)
  }

  // Move the underline imperatively: no state, so no extra render and no layout thrash.
  useIsoLayoutEffect(() => {
    const row = rowRef.current
    const line = lineRef.current
    if (!row || !line) return
    const place = () => {
      const active = row.querySelector<HTMLElement>('[data-active="true"]')
      if (!active) {
        line.style.opacity = '0'
        return
      }
      line.style.opacity = '1'
      line.style.transform = `translateX(${active.offsetLeft}px) scaleX(${active.offsetWidth / 100})`
    }
    place()
    // Teko loads with display: swap - widths change once it lands.
    document.fonts?.ready.then(place)
    window.addEventListener('resize', place)
    return () => window.removeEventListener('resize', place)
  }, [path, primary.length, moreActive])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    const onDown = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest('[data-more-menu]')) setOpen(false)
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('mousedown', onDown)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('mousedown', onDown)
    }
  }, [open])

  const linkCls = (active: boolean) =>
    `relative whitespace-nowrap pb-[5px] pt-2 font-display text-[18px] font-semibold uppercase leading-none tracking-[0.04em] transition-colors duration-(--dur-fast) ${
      active ? 'text-ink' : 'text-mut hover:text-ink'
    }`

  return (
    <nav aria-label="Main" className="hidden min-w-0 flex-1 lg:block">
      <div ref={rowRef} className="relative flex items-center gap-x-5 xl:gap-x-6">
        {primary.map((l) => {
          const active = isActiveLink(path, l.href)
          return (
            <Link
              key={l.href}
              href={l.href}
              data-active={active}
              aria-current={active ? 'page' : undefined}
              className={linkCls(active)}
            >
              {l.label}
            </Link>
          )
        })}
        {more.length > 0 && (
          <div className="relative" data-more-menu data-active={moreActive}>
            <button
              type="button"
              aria-expanded={open}
              aria-haspopup="menu"
              onClick={() => setOpen((o) => !o)}
              className={`${linkCls(moreActive || open)} inline-flex items-center gap-1`}
            >
              More
              <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true" className={open ? 'rotate-180' : ''}>
                <path d="M1 3l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
              </svg>
            </button>
            {open && (
              <div
                role="menu"
                className="anim-drop anim-stagger-rows absolute left-0 top-[calc(100%+14px)] z-30 w-60 overflow-hidden rounded-md border border-bd bg-surface py-1 shadow-overlay"
              >
                {more.map((l, i) => (
                  <Link
                    key={l.href}
                    href={l.href}
                    role="menuitem"
                    onClick={() => setOpen(false)}
                    style={{ '--i': i } as React.CSSProperties}
                    className={`flex h-12 items-center border-b border-bd px-4 pt-[0.14em] font-display text-[20px] font-semibold uppercase leading-none tracking-[0.03em] last:border-b-0 hover:bg-bg ${
                      isActiveLink(path, l.href) ? 'text-signal-ink' : 'text-ink'
                    }`}
                  >
                    {l.label}
                  </Link>
                ))}
              </div>
            )}
          </div>
        )}
        <i
          ref={lineRef}
          aria-hidden="true"
          className="pointer-events-none absolute bottom-0 left-0 h-[3px] w-[100px] origin-left bg-signal opacity-0"
          style={{ transition: 'transform var(--dur-base) var(--ease-standard), opacity var(--dur-fast) linear' }}
        />
      </div>
    </nav>
  )
}
