import Link from 'next/link'
import { getTournamentCodes } from '@/lib/queries'
import ThemeToggle from './ThemeToggle'

const TOURNAMENT_LABEL: Record<string, string> = {
  WC: 'World Cup',
  CL: 'Champions League',
  EC: 'Euros',
}

export default async function TopBar() {
  const codes = await getTournamentCodes()
  return (
    <div className="sticky top-0 z-10 border-b border-bd bg-page/85 backdrop-blur">
      <div className="mx-auto flex h-[60px] max-w-5xl items-center justify-between px-4">
        <Link href="/" className="font-display text-[22px] font-extrabold tracking-tight">
          Pitch<span className="text-home">Odds</span>
        </Link>
        <nav className="flex flex-wrap gap-x-5 gap-y-1 text-sm font-semibold">
          <Link href="/" className="text-ink">Fixtures</Link>
          {codes.map((c) => (
            <Link key={c} href={`/competition/${c}`} className="text-mut">
              {TOURNAMENT_LABEL[c] ?? c}
            </Link>
          ))}
          <Link href="/results" className="text-mut">Results</Link>
          <Link href="/calibration" className="text-mut">Calibration</Link>
          <Link href="/about" className="text-mut">How it works</Link>
        </nav>
        <ThemeToggle />
      </div>
    </div>
  )
}
