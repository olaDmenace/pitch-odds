import type { Metadata } from 'next'
import { Bricolage_Grotesque, Space_Grotesk } from 'next/font/google'
import TopBar from '@/components/TopBar'
import './globals.css'

const bricolage = Bricolage_Grotesque({ subsets: ['latin'], variable: '--font-bricolage' })
const spaceGrotesk = Space_Grotesk({ subsets: ['latin'], variable: '--font-space-grotesk' })

export const metadata: Metadata = {
  title: 'PitchOdds — calibrated football predictions',
  description: 'Pre-match probabilities with shown reasoning and an honest track record.',
}

// Set the theme from the cookie before first paint (no flash), without forcing the whole
// app to render dynamically — so pages stay ISR-cacheable instead of refetching every visit.
const themeScript = `try{var m=document.cookie.match(/(?:^|; )theme=(dark|light)/);document.documentElement.dataset.theme=m?m[1]:'dark'}catch(e){}`

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="dark" suppressHydrationWarning className={`${bricolage.variable} ${spaceGrotesk.variable}`}>
      <body>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        <TopBar />
        <main>{children}</main>
        <footer className="mx-auto max-w-3xl px-4 py-12 text-center text-[13px] text-mut">
          PitchOdds · shown reasoning + an honest record · not betting advice
        </footer>
      </body>
    </html>
  )
}
