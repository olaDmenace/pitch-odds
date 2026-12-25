import type { Metadata } from 'next'
import Link from 'next/link'
import Label from '@/components/ui/Label'
import { pageMeta } from '@/lib/seo'

export const revalidate = 86400
export const metadata: Metadata = pageMeta({
  title: 'Delete your account',
  description:
    'How to delete your PitchOdds account and its data, in the app or on the website, and what is removed.',
  path: '/delete-account',
})

const LINK = 'text-signal-ink underline underline-offset-2'

// Google Play requires a public page that explains how to delete an account and its data
// (Data safety form, "Delete account URL"). Keep it true of the app and of /account.
export default function DeleteAccountInfoPage() {
  return (
    <div className="wrap pb-16 pt-8 lg:pt-12">
      <Label>Your data</Label>
      <h1 className="t-display-lg anim-lines mt-2">
        <span>
          <span>Delete your account</span>
        </span>
      </h1>
      <div className="mt-6 grid max-w-[70ch] gap-4 leading-relaxed text-mut">
        <p>
          You can delete your PitchOdds account yourself at any time. It takes effect at once and
          cannot be undone.
        </p>

        <h2 className="t-display-sm mt-2 text-ink">In the app (Android and iPhone)</h2>
        <ol className="grid list-decimal gap-1.5 pl-5">
          <li>Open the Account tab and sign in.</li>
          <li>Scroll to the bottom and tap “Delete account”.</li>
          <li>Tap “Delete permanently” to confirm.</li>
        </ol>

        <h2 className="t-display-sm mt-2 text-ink">On the website</h2>
        <ol className="grid list-decimal gap-1.5 pl-5">
          <li>
            Sign in at <Link href="/account" className={LINK}>pitchodds.app/account</Link>.
          </li>
          <li>Scroll to “Delete account” and press “Delete my account”.</li>
          <li>Confirm.</li>
        </ol>

        <h2 className="t-display-sm mt-2 text-ink">If you cannot sign in</h2>
        <p>
          Email{' '}
          <a href="mailto:contact@pitchodds.app" className={LINK}>contact@pitchodds.app</a> from the
          address on the account and ask for it to be deleted. We delete it within 30 days.
        </p>

        <h2 className="t-display-sm mt-2 text-ink">What is deleted</h2>
        <ul className="grid list-disc gap-1.5 pl-5">
          <li>Your email address and account.</li>
          <li>Your membership record.</li>
          <li>The teams you follow.</li>
          <li>The devices registered for notifications.</li>
        </ul>

        <h2 className="t-display-sm mt-2 text-ink">What is kept</h2>
        <p>
          Nothing that identifies you. Usage counts are anonymous and cannot be tied to an account.
          A record of any payment stays with the payment provider (Flutterwave, Apple or Google) under their
          own rules. Deleting the account does not refund an active membership; write to us first if
          you want a refund.
        </p>

        <p className="mt-2 text-[13px]">
          See also the <Link href="/privacy" className={LINK}>privacy policy</Link>.
        </p>
      </div>
    </div>
  )
}
