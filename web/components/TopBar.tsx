import Link from 'next/link'
import { getTournamentCodes } from '@/lib/queries'
import ThemeToggle from './ThemeToggle'
import NavLinks, { type NavLink } from './NavLinks'

const TOURNAMENT_LABEL: Record<string, string> = {
  WC: 'World Cup',
  CL: 'Champions League',
  EC: 'Euros',
}

export default async function TopBar() {
  const codes = await getTournamentCodes()
  const links: NavLink[] = [
    { href: '/', label: 'Fixtures' },
    { href: '/teams', label: 'Teams' },
    { href: '/mix', label: 'The Mix' },
    { href: '/slips', label: 'Slips' },
    ...codes.map((c) => ({ href: `/competition/${c}`, label: TOURNAMENT_LABEL[c] ?? c })),
    { href: '/results', label: 'Results' },
    { href: '/#pricing', label: 'Pricing' },
    { href: '/calibration', label: 'Calibration' },
    { href: '/about', label: 'How it works' },
  ]
  return (
    <div className="sticky top-0 z-10 border-b border-bd bg-page/85 backdrop-blur">
      <div className="mx-auto flex h-[60px] max-w-5xl items-center gap-2 px-4 sm:gap-3">
        <Link href="/" className="shrink-0 font-display text-[22px] font-extrabold tracking-tight">
          Pitch<span className="text-home">Odds</span>
        </Link>
        <NavLinks links={links} />
        <Link
          href="/account"
          className="shrink-0 rounded-full border border-home bg-home px-3.5 py-1.5 text-[13px] font-semibold text-black transition hover:opacity-90"
        >
          Go Pro
        </Link>
        <ThemeToggle />
      </div>
    </div>
  )
}
