import { pageMeta } from '@/lib/seo'
import type { Metadata } from 'next'
import Link from 'next/link'
import Label from '@/components/ui/Label'

export const metadata: Metadata = pageMeta({
  title: 'Terms of Service',
  description:
    'The terms that govern your use of PitchOdds.',
  path: '/terms',
})

export const revalidate = 86400

const UPDATED = '16 July 2026'

export default function TermsPage() {
  return (
    <div className="wrap pb-16 pt-8 lg:pt-12">
      <Label>Legal · Last updated: {UPDATED}</Label>
      <h1 className="t-display-lg anim-lines mt-2">
        <span>
          <span>Terms of Service</span>
        </span>
      </h1>

      <div className="mt-8 grid max-w-[70ch] gap-8 leading-relaxed">
        <Section title="1. What PitchOdds is - and is not">
          <p>
            PitchOdds provides <b>statistics and information</b>: calibrated pre-match football
            probabilities, the model’s reasoning, and a public track record of every
            prediction we publish, including the misses. PitchOdds is{' '}
            <b>not a bookmaker, not a betting service, and not a tipster</b>. We do not accept,
            place, or facilitate bets, and nothing on this service is betting or financial
            advice. Probabilities are estimates - they are frequently wrong, and we publish
            exactly how often. You are solely responsible for any decisions you make.
          </p>
          <p>
            The service is intended for users aged <b>18 or over</b>. If gambling is causing you
            harm, seek help - in Nigeria, the National Problem Gambling Clinic and similar
            services can assist.
          </p>
        </Section>

        <Section title="2. Your account">
          <p>
            You sign in with your email address and are responsible for activity on your
            account. Keep sign-in emails and codes to yourself. We may suspend accounts that
            abuse the service (automated scraping beyond the public API, attempting to access
            other users’ data, or reselling membership content). You can request account
            deletion at any time by emailing{' '}
            <a href="mailto:contact@pitchodds.app" className="text-signal-ink underline underline-offset-2">contact@pitchodds.app</a>.
          </p>
        </Section>

        <Section title="3. Membership and billing">
          <p>
            Pro membership unlocks additional analytics (open Daily Slips, live in-play
            probabilities, the full scoreline board, Model vs Market, bookmaker odds snapshots,
            kickoff alerts, and the members’ Telegram channel). Payments are processed by
            Flutterwave; we never see or store your card details.
          </p>
          <ul className="ml-5 grid list-disc gap-1.5">
            <li>
              <b>Monthly Pro</b> renews automatically each month until cancelled. Cancel any
              time from your account; access continues to the end of the paid period. No
              partial-month refunds.
            </li>
            <li>
              <b>Season and Weekend Passes</b> are one-time purchases for a fixed period and are
              non-refundable once the period has started.
            </li>
            <li>
              Billing errors (double charges, payment taken without activation) are refunded in
              full - email{' '}
              <a href="mailto:contact@pitchodds.app" className="text-signal-ink underline underline-offset-2">contact@pitchodds.app</a>{' '}
              with your transaction reference.
            </li>
            <li>Prices are shown at checkout and may change; changes never apply retroactively to an active period.</li>
          </ul>
        </Section>

        <Section title="4. The honest-record promise">
          <p>
            Every prediction and every Daily Slip we publish is scored publicly after the
            matches finish, wins and losses alike. If a match on a slip is postponed, cancelled
            or otherwise not played, that leg is void: it stays on the slip, marked as void, and
            the slip settles on the matches that were played, at their combined odds. We never claim guaranteed outcomes, and any
            member content presented as “sure” would violate our own rules - if you
            ever see language like that from us, something has gone wrong and we want to know.
          </p>
        </Section>

        <Section title="5. Acceptable use">
          <p>
            Don’t misrepresent PitchOdds content as betting advice when sharing it;
            don’t resell, redistribute or scrape members-only content; don’t attempt
            to disrupt the service. The public API is offered for personal, non-commercial use
            at reasonable request volumes.
          </p>
        </Section>

        <Section title="6. Disclaimers and liability">
          <p>
            The service is provided <b>“as is”</b>. We work hard on accuracy but do
            not warrant that predictions, statistics, odds snapshots, or live data are correct,
            complete, or timely. To the maximum extent permitted by law, PitchOdds is not liable
            for any losses - including betting losses - arising from use of the service. Our
            total liability for any claim is limited to the amount you paid us in the three
            months before the claim.
          </p>
        </Section>

        <Section title="7. Content and data">
          <p>
            Match data, odds snapshots, and crests originate from third-party providers and
            remain their property. Our predictions, reasoning text, and site content are ours -
            you may share them with attribution, but not resell them. See the{' '}
            <Link href="/privacy" className="text-signal-ink underline underline-offset-2">Privacy Policy</Link> for how we handle
            your data.
          </p>
        </Section>

        <Section title="8. Changes and contact">
          <p>
            We may update these terms; material changes will be noted on this page with a new
            date, and continued use after a change means acceptance. These terms are governed by
            the laws of the Federal Republic of Nigeria. Questions:{' '}
            <a href="mailto:contact@pitchodds.app" className="text-signal-ink underline underline-offset-2">contact@pitchodds.app</a>.
          </p>
        </Section>
      </div>
    </div>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="t-display-sm border-t border-bd pt-5">{title}</h2>
      <div className="mt-3 grid gap-3 text-ink">{children}</div>
    </section>
  )
}
