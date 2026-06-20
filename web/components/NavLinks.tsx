'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

export type NavLink = { href: string; label: string }

// Scrollable, active-aware nav. On narrow screens it scrolls horizontally rather than wrapping,
// keeping the brand and theme toggle anchored.
export default function NavLinks({ links }: { links: NavLink[] }) {
  const path = usePathname()
  const isActive = (href: string) => (href === '/' ? path === '/' : path.startsWith(href))
  return (
    <nav className="no-scrollbar -mx-1 flex min-w-0 flex-1 items-center gap-x-0.5 overflow-x-auto px-1">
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
  )
}
