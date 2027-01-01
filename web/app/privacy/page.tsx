import { pageMeta } from '@/lib/seo'
import type { Metadata } from 'next'
import Label from '@/components/ui/Label'

export const revalidate = 86400
export const metadata: Metadata = pageMeta({
  title: 'Privacy',
  description:
    'What PitchOdds collects, what it never collects, and your choices.',
  path: '/privacy',
})

// Store-submission requirement (Apple + Google both mandate a privacy policy URL) and the
// honest thing to have anyway. Plain language over legalese; update alongside any data change.
export default function PrivacyPage() {
  return (
    <div className="wrap pb-16 pt-8 lg:pt-12">
      <Label>Legal</Label>
      <h1 className="t-display-lg anim-lines mt-2">
        <span>
          <span>Privacy</span>
        </span>
      </h1>
      <div className="anim-stagger-rows mt-6 max-w-[70ch] divide-y divide-bd border-y border-bd leading-relaxed text-mut">
        <p className="py-4" style={{ '--i': 0 } as React.CSSProperties}><b className="text-ink">What we collect.</b> Anonymous, cookieless usage counts
        (pages viewed, features used) with an ephemeral per-tab identifier that dies when the tab
        closes. The mobile apps count the same things (screens opened, buttons pressed) with a
        random identifier that lasts for one run of the app; it is not tied to your account or
        your device, and what you type in search is never recorded. If you create an account: your email address, your subscription status, who
        referred you, and the teams you follow. If you turn on notifications in the app: a push
        token for that device. If you subscribe: payments are processed by Flutterwave on the website, and by Apple or Google Play in the apps -
        card details never touch our servers.</p>
        <p className="py-4" style={{ '--i': 1 } as React.CSSProperties}><b className="text-ink">What we never collect.</b> No advertising identifiers, no
        location, no contacts, no tracking across other sites or apps, no sale of data to anyone.</p>
        <p className="py-4" style={{ '--i': 2 } as React.CSSProperties}><b className="text-ink">Emails.</b> Sign-in links and membership receipts/notices only.
        No marketing without explicit opt-in.</p>
        <p className="py-4" style={{ '--i': 3 } as React.CSSProperties}><b className="text-ink">Your choices.</b> Delete your account and its data at any time from your account page (or the Account tab in the app) - it is removed immediately. <a href="/delete-account" className="text-signal-ink underline underline-offset-2">How to delete your account</a>. You can also email us
        at any time; analytics are aggregate-only and cannot identify you. The mobile apps follow
        this same policy.</p>
        <p className="py-4" style={{ '--i': 4 } as React.CSSProperties}><b className="text-ink">Contact.</b> oladmenace@gmail.com</p>
      </div>
    </div>
  )
}
