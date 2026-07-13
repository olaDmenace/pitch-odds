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
    ...codes.map((c) => ({ href: `/competition/${c}`, label: TOURNAMENT_LABEL[c] ?? c })),
    { href: '/results', label: 'Results' },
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
        <a
          href="https://telegram.me/pitchOddsPredictions"
          rel="noopener"
          aria-label="Join us on Telegram"
          title="Join us on Telegram"
          className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-bd bg-surface text-mut transition hover:border-home/50 hover:text-ink"
        >
          {/* Telegram paper-plane */}
          <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M21.9 4.1c.3-1.2-.9-2.2-2-1.7L2.7 9.2c-1.2.5-1.1 2.2.1 2.6l4.7 1.5 1.8 5.6c.4 1.1 1.8 1.4 2.6.5l2.5-2.7 4.9 3.6c1 .7 2.4.2 2.7-1l3-15.2h-.1zM9.4 13.1l8.6-6.4c.3-.2.6.2.4.4l-6.7 6.9c-.2.2-.3.5-.4.8l-.4 2.6c0 .3-.5.3-.6 0l-1-3.3c-.1-.4 0-.8.4-1z" />
          </svg>
        </a>
        <ThemeToggle />
      </div>
    </div>
  )
}
