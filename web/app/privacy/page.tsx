import type { Metadata } from 'next'

export const revalidate = 86400
export const metadata: Metadata = {
  title: 'Privacy',
  description: 'What PitchOdds collects, what it never collects, and your choices.',
}

// Store-submission requirement (Apple + Google both mandate a privacy policy URL) and the
// honest thing to have anyway. Plain language over legalese; update alongside any data change.
export default function PrivacyPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 pb-20 pt-11">
      <h1 className="font-display text-[34px] font-extrabold tracking-tight">Privacy</h1>
      <div className="mt-4 max-w-[65ch] space-y-4 text-[15px] leading-relaxed text-mut">
        <p><b className="text-ink">What we collect.</b> Anonymous, cookieless usage counts
        (pages viewed, features used) with an ephemeral per-tab identifier that dies when the tab
        closes. If you create an account: your email address, your subscription status, and who
        referred you. If you subscribe: payments are processed by Flutterwave — card details never
        touch our servers.</p>
        <p><b className="text-ink">What we never collect.</b> No advertising identifiers, no
        location, no contacts, no tracking across other sites or apps, no sale of data to anyone.</p>
        <p><b className="text-ink">Emails.</b> Sign-in links and membership receipts/notices only.
        No marketing without explicit opt-in.</p>
        <p><b className="text-ink">Your choices.</b> Delete your account and its data at any time from your account page (or the Account tab in the app) — it is removed immediately. You can also email us
        at any time; analytics are aggregate-only and cannot identify you. The mobile app wraps
        this website and follows this same policy.</p>
        <p><b className="text-ink">Contact.</b> oladmenace@gmail.com</p>
      </div>
    </div>
  )
}
