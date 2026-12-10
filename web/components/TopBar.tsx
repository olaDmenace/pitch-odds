import Link from 'next/link'
import { getTournamentCodes } from '@/lib/queries'
import ThemeToggle from './ThemeToggle'
import NavLinks, { type NavLink } from './NavLinks'
import TabBar from './TabBar'
import AccountButton from './AccountButton'

const TOURNAMENT_LABEL: Record<string, string> = {
  WC: 'World Cup',
  CL: 'Champions League',
  EC: 'Euros',
}

// The navigation shell. Desktop: sticky 60px bar with inline links. Under 1024px: the same
// bar keeps only the wordmark and actions, and a fixed bottom tab bar carries navigation.
// Every destination stays reachable at every width.
export default async function TopBar() {
  const codes = await getTournamentCodes()
  const tournaments: NavLink[] = codes.map((c) => ({
    href: `/competition/${c}`,
    label: TOURNAMENT_LABEL[c] ?? c,
  }))
  const tabs: NavLink[] = [
    { href: '/', label: 'Fixtures' },
    { href: '/slips', label: 'Slips' },
    { href: '/mix', label: 'Mix' },
    { href: '/results', label: 'Results' },
  ]
  const rest: NavLink[] = [
    { href: '/top', label: 'Top calls' },
    { href: '/teams', label: 'Teams' },
    { href: '/scorers', label: 'Scorers' },
    ...tournaments,
    { href: '/calibration', label: 'Calibration' },
    { href: '/#pricing', label: 'Pricing' },
    { href: '/about', label: 'How it works' },
  ]
  const desktopPrimary: NavLink[] = [
    { href: '/', label: 'Fixtures' },
    { href: '/slips', label: 'Slips' },
    { href: '/top', label: 'Top calls' },
    { href: '/mix', label: 'The Mix' },
    { href: '/results', label: 'Results' },
    { href: '/teams', label: 'Teams' },
    { href: '/scorers', label: 'Scorers' },
  ]
  const desktopMore = rest.filter((l) => !desktopPrimary.some((p) => p.href === l.href))

  return (
    <>
      <header className="sticky top-0 z-20 border-b border-bd bg-page/90 backdrop-blur-md">
        <div className="wrap flex h-[60px] items-center gap-4 lg:gap-7">
          <Link
            href="/"
            aria-label="PitchOdds home"
            className="shrink-0 pt-[0.16em] font-display text-[27px] font-bold uppercase leading-none"
          >
            Pitch<span className="text-signal">Odds</span>
          </Link>
          <NavLinks primary={desktopPrimary} more={desktopMore} />
          <div className="ml-auto flex shrink-0 items-center gap-2">
            <AccountButton />
            <ThemeToggle />
          </div>
        </div>
      </header>
      <TabBar tabs={tabs} more={[...rest, { href: '/account', label: 'Account' }]} />
    </>
  )
}
