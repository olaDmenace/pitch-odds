import Link from 'next/link'
import { supabase } from '@/lib/supabase'

const FREE = [
  'Calibrated 1X2, Over/Under 2.5 and BTTS probabilities for every match',
  'The model’s written reasoning, in plain language',
  'The full public track record — every prediction scored, misses included',
  'Live scores while matches are in play',
  'The two most likely scorelines per match',
  'The Mix — build and share a slip with our calibrated read',
  'The full slip record — every win and loss, all tiers',
  'Daily digest on Telegram and push',
  '3 free Pro passes on signup — 24 hours of the full Pro desk, each',
]

const PRO = [
  'Today’s slips before kickoff — every tier, honestly priced',
  'The Call of the Day — our single strongest call, the tier that lands most days',
  'The Banker — two strong legs, still above a coin flip',
  '3x and 5x accumulators — fewer wins, bigger returns, your choice',
  'Live win probabilities that re-adjust with the score, in play',
  'The full scoreline board — top eight scores + probability heatmap',
  'Model vs Market — our numbers beside the de-vigged market consensus',
  'Bookmaker odds snapshots for context',
  'Kickoff alerts for the teams you follow',
]

// The free/Pro split, stated plainly. The predictions themselves stay free — that's the
// honesty contract — so this sells the analyst's desk, not access to "the good picks".
// Prices come from the plans table, so what the admin sets is what everyone sees (ISR:
// live within the 30-minute window, or instantly after a pipeline deploy-hook rebuild).
export default async function TierComparison() {
  const { data: plans } = await supabase().from('plans').select('id, price_ngn')
  const price = new Map((plans ?? []).map((p) => [p.id as string, p.price_ngn as number]))
  const ngn = (id: string) =>
    price.has(id) ? `₦${(price.get(id) as number).toLocaleString('en-NG')}` : null
  const proLine = [
    ngn('pro') && `${ngn('pro')}/month`,
    ngn('weekend') && `${ngn('weekend')} weekend pass`,
    ngn('season') && `${ngn('season')} season pass`,
  ]
    .filter(Boolean)
    .join(' · ')
  return (
    <section id="pricing" className="mt-14 scroll-mt-20">
      <h2 className="font-display text-[26px] font-extrabold tracking-tight">
        Free for everyone. <span className="text-home">Pro</span> for the obsessed.
      </h2>
      <p className="mt-1.5 max-w-[62ch] text-[15px] leading-relaxed text-mut">
        The predictions, the reasoning and the track record are free — that&apos;s the point of
        the product. Pro adds the full analyst&apos;s desk on top. There are no &quot;better
        picks&quot; behind the paywall, because we don&apos;t sell picks.
      </p>
      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <div className="rounded-2xl border border-bd bg-surface px-5 py-5">
          <div className="flex items-baseline justify-between">
            <h3 className="font-display text-lg font-extrabold">Free</h3>
            <span className="text-[13px] text-mut">₦0 · forever</span>
          </div>
          <ul className="mt-3 grid gap-2">
            {FREE.map((f) => (
              <li key={f} className="flex gap-2 text-[14px] leading-relaxed">
                <span className="text-mut">·</span>
                <span>{f}</span>
              </li>
            ))}
          </ul>
          <Link
            href="/login"
            className="mt-4 inline-block rounded-full border border-bd bg-bg px-4 py-2 text-[13px] font-semibold transition hover:border-home"
          >
            Create a free account — 3 Pro passes included
          </Link>
        </div>
        <div className="rounded-2xl border border-home/50 bg-surface px-5 py-5">
          <div className="flex items-baseline justify-between">
            <h3 className="font-display text-lg font-extrabold text-home">Pro</h3>
            <span className="text-[13px] text-mut">{proLine || 'monthly · season · weekend passes'}</span>
          </div>
          <ul className="mt-3 grid gap-2">
            {PRO.map((f) => (
              <li key={f} className="flex gap-2 text-[14px] leading-relaxed">
                <span className="text-home">＋</span>
                <span>{f}</span>
              </li>
            ))}
          </ul>
          <Link
            href="/account"
            className="mt-4 inline-block rounded-full border border-home bg-home px-4 py-2 text-[13px] font-semibold text-black transition hover:opacity-90"
          >
            Go Pro
          </Link>
          <p className="mt-3 text-[12px] leading-relaxed text-mut">
            Three ways in: monthly, a <b className="text-ink">Weekend Pass</b> (3 days of
            everything, built for a big match weekend) or a{' '}
            <b className="text-ink">Season Pass</b> (the whole season, one payment — 10 months
            for the price of 7.5). Promo codes redeem on your account page.
          </p>
        </div>
      </div>
      <p className="mt-3 text-xs text-mut">
        Everything on PitchOdds — free and Pro — is statistics and information, never betting
        advice. 18+.
      </p>
    </section>
  )
}
