import type { Metadata } from 'next'
import { Bricolage_Grotesque, Space_Grotesk } from 'next/font/google'
import { Analytics } from '@vercel/analytics/next'
import { Suspense } from 'react'
import TopBar from '@/components/TopBar'
import TelegramFloat from '@/components/TelegramFloat'
import Tracker from '@/components/Tracker'
import DataFreshness from '@/components/DataFreshness'
import './globals.css'

const bricolage = Bricolage_Grotesque({ subsets: ['latin'], variable: '--font-bricolage' })
const spaceGrotesk = Space_Grotesk({ subsets: ['latin'], variable: '--font-space-grotesk' })

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://pitchodds.app'
const DESCRIPTION =
  'Calibrated pre-match football probabilities with shown reasoning and an honest, public track record. Not a claim to beat the bookmakers.'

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

// Set the theme from the cookie before first paint (no flash), without forcing the whole
// app to render dynamically — so pages stay ISR-cacheable instead of refetching every visit.
const themeScript = `try{var m=document.cookie.match(/(?:^|; )theme=(dark|light)/);document.documentElement.dataset.theme=m?m[1]:'dark'}catch(e){}`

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
    <html lang="en" data-theme="dark" suppressHydrationWarning className={`${bricolage.variable} ${spaceGrotesk.variable}`}>
      <body>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(orgJsonLd) }}
        />
        <TopBar />
        <main className="anim-page">{children}</main>
        <footer className="mx-auto max-w-3xl px-4 py-12 text-center text-[13px] text-mut">
          PitchOdds · shown reasoning + an honest record · not betting advice ·{' '}
          <a href="https://telegram.me/pitchOddsPredictions" className="text-home" rel="noopener">
            Telegram
          </a>{' '}
          · <a href="/privacy" className="text-mut hover:text-ink">Privacy</a>
          {' '}· <a href="/terms" className="text-mut hover:text-ink">Terms</a>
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
