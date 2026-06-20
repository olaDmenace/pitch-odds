import Link from 'next/link'
import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Not found',
  description: 'That page doesn’t exist.',
}

const LINKS = [
  { href: '/', label: 'Fixtures', hint: 'Upcoming matches & probabilities' },
  { href: '/results', label: 'Results', hint: 'Our live track record' },
  { href: '/calibration', label: 'Calibration', hint: 'Are the probabilities honest?' },
  { href: '/about', label: 'How it works', hint: 'The methodology' },
]

export default function NotFound() {
  return (
    <div className="mx-auto flex max-w-3xl flex-col items-start px-4 pb-20 pt-16 sm:pt-24">
      <div className="font-display text-[clamp(64px,22vw,140px)] font-extrabold leading-none tracking-tight text-home">
        404
      </div>
      <h1 className="mt-3 font-display text-[26px] font-extrabold tracking-tight sm:text-[32px]">
        No fixture here.
      </h1>
      <p className="mt-2 max-w-[52ch] text-[15px] leading-relaxed text-mut">
        That page kicked off without us — the link may be broken, or a match or competition that&apos;s
        no longer in our data. Here&apos;s where you can pick things back up:
      </p>

      <div className="mt-7 grid w-full gap-2.5 sm:grid-cols-2">
        {LINKS.map((l) => (
          <Link
            key={l.href}
            href={l.href}
            className="group rounded-2xl border border-bd bg-bg p-4 transition hover:-translate-y-0.5 hover:border-home/50"
          >
            <div className="flex items-center justify-between">
              <span className="font-display text-[15px] font-bold">{l.label}</span>
              <span className="text-mut transition group-hover:translate-x-0.5 group-hover:text-home">→</span>
            </div>
            <div className="mt-0.5 text-[13px] text-mut">{l.hint}</div>
          </Link>
        ))}
      </div>
    </div>
  )
}
