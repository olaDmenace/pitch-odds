import Link from 'next/link'
import { cookies } from 'next/headers'
import ThemeToggle from './ThemeToggle'

export default async function TopBar() {
  const theme = (await cookies()).get('theme')?.value === 'light' ? 'light' : 'dark'
  return (
    <div className="sticky top-0 z-10 border-b border-bd bg-page/85 backdrop-blur">
      <div className="mx-auto flex h-[60px] max-w-3xl items-center justify-between px-4">
        <Link href="/" className="font-display text-[22px] font-extrabold tracking-tight">
          Pitch<span className="text-home">Odds</span>
        </Link>
        <nav className="flex gap-5 text-sm font-semibold">
          <Link href="/" className="text-ink">Fixtures</Link>
          <Link href="/results" className="text-mut">Results</Link>
          <Link href="/calibration" className="text-mut">Calibration</Link>
        </nav>
        <ThemeToggle initial={theme} />
      </div>
    </div>
  )
}
