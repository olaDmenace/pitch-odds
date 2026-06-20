import type { Metadata } from 'next'
import { cookies } from 'next/headers'
import { Bricolage_Grotesque, Space_Grotesk } from 'next/font/google'
import TopBar from '@/components/TopBar'
import './globals.css'

const bricolage = Bricolage_Grotesque({ subsets: ['latin'], variable: '--font-bricolage' })
const spaceGrotesk = Space_Grotesk({ subsets: ['latin'], variable: '--font-space-grotesk' })

export const metadata: Metadata = {
  title: 'PitchOdds — calibrated football predictions',
  description: 'Pre-match probabilities with shown reasoning and an honest track record.',
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const theme = (await cookies()).get('theme')?.value === 'light' ? 'light' : 'dark'
  return (
    <html lang="en" data-theme={theme} className={`${bricolage.variable} ${spaceGrotesk.variable}`}>
      <body>
        <TopBar />
        <main>{children}</main>
        <footer className="mx-auto max-w-3xl px-4 py-12 text-center text-[13px] text-mut">
          PitchOdds · shown reasoning + an honest record · not betting advice
        </footer>
      </body>
    </html>
  )
}
