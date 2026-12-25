import type { Metadata, Viewport } from 'next'
import Link from 'next/link'
import { Archivo, Teko } from 'next/font/google'
import { Analytics } from '@vercel/analytics/next'
import { Suspense } from 'react'
import TopBar from '@/components/TopBar'
import TelegramFloat from '@/components/TelegramFloat'
import AndroidAppBar from '@/components/AndroidAppBar'
import Tracker from '@/components/Tracker'
import DataFreshness from '@/components/DataFreshness'
import JsonLd from '@/components/JsonLd'
import { PLAY_STORE_URL, SITE_NAME, SITE_URL, TELEGRAM_URL } from '@/lib/seo'
import { published as sponsoredArticles } from '@/lib/sponsored'
import './globals.css'

// Teko: headlines, numerals, buttons, chips. Archivo: everything else. Latin subset, swap.
const teko = Teko({ subsets: ['latin'], weight: ['500', '600', '700'], variable: '--font-teko', display: 'swap' })
const archivo = Archivo({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-archivo',
  display: 'swap',
})

const DESCRIPTION =
  'Football predictions for bettors: every match rated by a statistical model and checked against bookmaker prices, the strongest picks first, and every result scored in public. 18+.'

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
    // The search phrase first, the brand last: this is the line shown in a search result.
    default: 'Football predictions today, rated and scored · PitchOdds',
    template: '%s · PitchOdds',
  },
  description: DESCRIPTION,
  applicationName: 'PitchOdds',
  // Per-page canonical resolved against metadataBase — './' keeps it path-specific, so
  // /match/123 declares itself (not the homepage) as its canonical URL.
  alternates: { canonical: './' },
  category: 'sports',
  keywords: [
    'football predictions',
    'football predictions today',
    'match predictions',
    'over 2.5 goals predictions',
    'both teams to score predictions',
    'correct score predictions',
  ],
  // Pages set their own share title and URL through pageMeta (lib/seo.ts); this is the home
  // page's set and the fallback for anything that forgets.
  openGraph: {
    type: 'website',
    siteName: SITE_NAME,
    locale: 'en_GB',
    title: 'Football predictions today, rated and scored',
    description: DESCRIPTION,
    url: '/',
  },
  // Title, description and image are filled from Open Graph, so X always matches the page.
  twitter: { card: 'summary_large_image' },
  robots: {
    index: true,
    follow: true,
    googleBot: { index: true, follow: true, 'max-image-preview': 'large', 'max-snippet': -1, 'max-video-preview': -1 },
  },
  // Search Console / Bing Webmaster ownership tags: set the env var and redeploy.
  verification: {
    google: process.env.GOOGLE_SITE_VERIFICATION,
    other: process.env.BING_SITE_VERIFICATION ? { 'msvalidate.01': process.env.BING_SITE_VERIFICATION } : undefined,
  },
}

// Matchday (light) is the default; a first visit follows prefers-color-scheme; the cookie
// wins after that. Older cookie values (light / dark / paper / pit) map onto the two themes.
// Set the theme from the cookie before first paint (no flash), without forcing the whole
// app to render dynamically — so pages stay ISR-cacheable instead of refetching every visit.
const themeScript = `try{var m=document.cookie.match(/(?:^|; )theme=(matchday|floodlit|paper|pit|light|dark)/),t=m?m[1]:(matchMedia('(prefers-color-scheme: dark)').matches?'floodlit':'matchday');document.documentElement.dataset.theme=(t==='dark'||t==='pit'||t==='floodlit')?'floodlit':'matchday'}catch(e){}`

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
      logo: { '@type': 'ImageObject', url: `${SITE_URL}/brand/icon-512.png`, width: 512, height: 512 },
      description: DESCRIPTION,
      sameAs: [TELEGRAM_URL, PLAY_STORE_URL],
      knowsAbout: ['Association football', 'Football match prediction', 'Dixon-Coles model', 'Probability calibration'],
    },
    {
      '@type': 'WebSite',
      '@id': `${SITE_URL}/#site`,
      name: 'PitchOdds',
      alternateName: 'Pitch Odds',
      url: SITE_URL,
      inLanguage: 'en',
      description: DESCRIPTION,
      publisher: { '@id': `${SITE_URL}/#org` },
    },
    {
      '@type': 'MobileApplication',
      '@id': `${SITE_URL}/#android-app`,
      name: 'PitchOdds',
      operatingSystem: 'Android',
      applicationCategory: 'SportsApplication',
      url: PLAY_STORE_URL,
      installUrl: PLAY_STORE_URL,
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
      publisher: { '@id': `${SITE_URL}/#org` },
    },
  ],
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="matchday" suppressHydrationWarning className={`${teko.variable} ${archivo.variable}`}>
      <body>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        <JsonLd data={orgJsonLd} />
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
              <a href={PLAY_STORE_URL} className="hover:text-ink" rel="noopener">Android app</a>
              <a href="/about" className="hover:text-ink">How it works</a>
              <a href="/calibration" className="hover:text-ink">Calibration</a>
              <a href="/privacy" className="hover:text-ink">Privacy</a>
              <a href="/terms" className="hover:text-ink">Terms</a>
              {/* Shown only while there is something to read. */}
              {sponsoredArticles().length > 0 && (
                <Link href="/sponsored" className="hover:text-ink">Sponsored</Link>
              )}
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
        <AndroidAppBar />
        <Analytics />
        <Tracker />
      </body>
    </html>
  )
}
