import type { Metadata, Viewport } from 'next'
import { Archivo, Teko } from 'next/font/google'
import { Analytics } from '@vercel/analytics/next'
import { Suspense } from 'react'
import TopBar from '@/components/TopBar'
import TelegramFloat from '@/components/TelegramFloat'
import Tracker from '@/components/Tracker'
import DataFreshness from '@/components/DataFreshness'
import './globals.css'

// Teko: headlines, numerals, buttons, chips. Archivo: everything else. Latin subset, swap.
const teko = Teko({ subsets: ['latin'], weight: ['500', '600', '700'], variable: '--font-teko', display: 'swap' })
const archivo = Archivo({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-archivo',
  display: 'swap',
})

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://pitchodds.app'
const DESCRIPTION =
  'Calibrated pre-match football probabilities with shown reasoning and an honest, public track record. Not a claim to beat the bookmakers.'

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#F3F2EE' },
    { media: '(prefers-color-scheme: dark)', color: '#0E0E0E' },
  ],
}

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: 'PitchOdds — calibrated football predictions',
    template: '%s · PitchOdds',
  },
  description: DESCRIPTION,
  applicationName: 'PitchOdds',
  // Per-page canonical resolved against metadataBase — './' keeps it path-specific, so
  // /match/123 declares itself (not the homepage) as its canonical URL.
  alternates: { canonical: './' },
  openGraph: {
    type: 'website',
    siteName: 'PitchOdds',
    title: 'PitchOdds — calibrated football predictions',
    description: DESCRIPTION,
    url: SITE_URL,
  },
  twitter: {
    card: 'summary_large_image',
    title: 'PitchOdds — calibrated football predictions',
    description: DESCRIPTION,
  },
}

// Paper is the default; a first visit follows prefers-color-scheme; the cookie wins after
// that (legacy 'light' / 'dark' cookies map to paper / pit).
// Set the theme from the cookie before first paint (no flash), without forcing the whole
// app to render dynamically — so pages stay ISR-cacheable instead of refetching every visit.
const themeScript = `try{var m=document.cookie.match(/(?:^|; )theme=(paper|pit|light|dark)/),t=m?m[1]:(matchMedia('(prefers-color-scheme: dark)').matches?'pit':'paper');document.documentElement.dataset.theme=t==='dark'?'pit':t==='light'?'paper':t}catch(e){}`

// Brand entity for Google: ties the name "PitchOdds" to this domain (the main lever for
// ranking on the brand term itself) and links the profiles that corroborate it.
const orgJsonLd = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'Organization',
      '@id': `${SITE_URL}/#org`,
      name: 'PitchOdds',
      url: SITE_URL,
      logo: `${SITE_URL}/icon.svg`,
      description: DESCRIPTION,
      sameAs: ['https://telegram.me/pitchOddsPredictions'],
    },
    {
      '@type': 'WebSite',
      '@id': `${SITE_URL}/#site`,
      name: 'PitchOdds',
      alternateName: 'Pitch Odds',
      url: SITE_URL,
      publisher: { '@id': `${SITE_URL}/#org` },
    },
  ],
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="paper" suppressHydrationWarning className={`${teko.variable} ${archivo.variable}`}>
      <body>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(orgJsonLd) }}
        />
        <TopBar />
        <main className="anim-page">{children}</main>
        <footer className="wrap mt-16 border-t border-bd pb-10 pt-8 text-[13px] text-mut">
          <div className="flex flex-wrap items-baseline justify-between gap-x-8 gap-y-3">
            <span className="pt-[0.16em] font-display text-[22px] font-bold uppercase leading-none text-ink">
              Pitch<span className="text-signal">Odds</span>
            </span>
            <nav aria-label="Footer" className="flex flex-wrap gap-x-5 gap-y-1">
              <a href="https://telegram.me/pitchOddsPredictions" className="text-signal-ink hover:underline" rel="noopener">
                Telegram
              </a>
              <a href="/about" className="hover:text-ink">How it works</a>
              <a href="/calibration" className="hover:text-ink">Calibration</a>
              <a href="/privacy" className="hover:text-ink">Privacy</a>
              <a href="/terms" className="hover:text-ink">Terms</a>
            </nav>
          </div>
          <p className="mt-4 max-w-[70ch]">
            PitchOdds · shown reasoning + an honest record · not betting advice · 18+
          </p>
          <Suspense fallback={null}>
            <DataFreshness />
          </Suspense>
        </footer>
        <TelegramFloat />
        <Analytics />
        <Tracker />
      </body>
    </html>
  )
}
