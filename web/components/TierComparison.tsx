import { supabase } from '@/lib/supabase'
import Button from './ui/Button'
import Label from './ui/Label'
import Reveal from './ui/Reveal'

const FREE = [
  'Calibrated 1X2, Over/Under 2.5 and BTTS probabilities for every match',
  'The model’s written reasoning, in plain language',
  'The full public track record - every prediction scored, misses included',
  'Live scores while matches are in play',
  'The two most likely scorelines per match',
  'The Call of the Day before kickoff - our single strongest pick',
  'The Mix - a set of 2 matches with our read, to share',
  'The full slip record - every win and loss, all tiers',
  'Daily digest on Telegram and push',
  '3 free Pro passes on signup - 24 hours of the full Pro desk, each',
]

const PRO = [
  'Today’s slips before kickoff - every tier, with its real chance of landing',
  'Top calls - the day’s ten strongest calls across every league, ranked',
  'The Banker - two strong legs, still above a coin flip',
  '3x and 5x accumulators - fewer wins, bigger returns, your choice',
  'The Mix at full size - sets of 5 to 20 matches',
  'Live win probabilities that re-adjust with the score, in play',
  'The full scoreline board - top eight scores + probability heatmap',
  'Model vs Market - where our numbers and the bookmakers disagree, match by match',
  'Bookmaker odds snapshots for context',
  'Kickoff alerts for the teams you follow',
]

// The free/Pro split, stated plainly: every match's probabilities stay free; Pro is the
// daily desk (pending picks and slips, live numbers, prices). Prices come from the plans table, so what
// the admin sets is what everyone sees (ISR: live within the 30-minute window, or instantly
// after a pipeline deploy-hook rebuild).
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
    <section id="pricing" className="mt-16 scroll-mt-20 lg:mt-20">
      <Reveal>
        <Label>Pricing</Label>
        <h2 className="t-display-md mt-2">
          Free to follow. <span className="text-signal">Pro</span> for the daily desk.
        </h2>
        <p className="t-body-lg mt-3 max-w-[62ch] text-mut">
          Every match’s probabilities, the reasoning and the full record are free. Pro is
          the daily desk: the Banker and the slips before kickoff, the day’s strongest calls
          ranked, and bookmaker prices beside our numbers. No pick is ever hidden after it settles.
        </p>
      </Reveal>
      <div className="mt-6 grid gap-3 md:grid-cols-2">
        <Reveal className="flex flex-col rounded-md bg-bg p-5 sm:p-6">
          <div className="flex items-baseline justify-between gap-3">
            <h3 className="t-display-sm">Free</h3>
            <span className="t-label">₦0 · forever</span>
          </div>
          <ul className="anim-stagger-rows mt-4 grid gap-2.5">
            {FREE.map((f, i) => (
              <li key={f} className="flex gap-2.5 text-[14.5px] leading-snug" style={{ '--i': i } as React.CSSProperties}>
                <i aria-hidden="true" className="mt-[0.5em] block h-1.5 w-1.5 shrink-0 bg-faint" />
                <span>{f}</span>
              </li>
            ))}
          </ul>
          <div className="mt-auto pt-6">
            <Button href="/login" variant="ghost" full>
              Create a free account
            </Button>
            <p className="mt-2 text-center text-[12.5px] text-mut">3 Pro passes included</p>
          </div>
        </Reveal>

        <Reveal delay={40} className="anim-wipe flex flex-col rounded-lg bg-hero p-5 text-on-hero sm:p-6">
          <div className="flex items-baseline justify-between gap-3">
            <h3 className="t-display-sm">Pro</h3>
            <span className="t-label text-on-hero!">{proLine || 'monthly · season · weekend passes'}</span>
          </div>
          <ul className="anim-stagger-rows mt-4 grid gap-2.5">
            {PRO.map((f, i) => (
              <li key={f} className="flex gap-2.5 text-[14.5px] font-medium leading-snug" style={{ '--i': i } as React.CSSProperties}>
                <i aria-hidden="true" className="mt-[0.5em] block h-1.5 w-1.5 shrink-0 bg-on-hero" />
                <span>{f}</span>
              </li>
            ))}
          </ul>
          <div className="mt-auto pt-6">
            <Button href="/account" variant="ink" full arrow>
              Go Pro
            </Button>
            <p className="mt-3 text-[12.5px] leading-relaxed text-on-hero/80">
              Three ways in: monthly, a <b className="text-on-hero">Weekend Pass</b> (3 days of
              everything, built for a big match weekend) or a{' '}
              <b className="text-on-hero">Season Pass</b> (the whole season, one payment - 10
              months for the price of 7.5). Promo codes redeem on your account page.
            </p>
          </div>
        </Reveal>
      </div>
      <p className="mt-4 text-[12.5px] text-mut">
        Everything on PitchOdds - free and Pro - is statistics and information, never betting
        advice. 18+.
      </p>
    </section>
  )
}
