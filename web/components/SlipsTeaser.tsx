import Link from 'next/link'
import { supabase } from '@/lib/supabase'
import Chip, { LockIcon } from './ui/Chip'
import Label from './ui/Label'
import Numeral from './ui/Numeral'

type SlipRow = {
  id: number
  slip_date: string
  target_odds: number
  combined_odds: number
  model_prob: number
  status: 'pending' | 'won' | 'lost' | 'void'
}

const TIER: Record<number, string> = {
  0: 'Best of the day',
  1: 'Call of the Day',
  2: 'The Banker',
  3: '3x slip',
  5: '5x slip',
  10: '10x slip',
  20: '20x slip',
}
const day = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })

// Home-page slips teaser. Read with the anonymous client so the page stays static: that
// client can only ever see settled slips (pending ones are members-only by row-level
// security), so today's desk is shown as a locked row, never a blurred number.
export default async function SlipsTeaser() {
  const { data } = await supabase()
    .from('daily_slips')
    .select('id, slip_date, target_odds, combined_odds, model_prob, status')
    .neq('status', 'pending')
    .order('slip_date', { ascending: false })
    .order('target_odds')
    .limit(60)
  // The shape of today's pending slips (no picks): how many, and how long the longest is.
  const { data: teasers } = await supabase().rpc('slip_teasers')
  const desk = ((teasers ?? []) as { target_odds: number; combined_odds: number }[]).filter(
    (t) => t.target_odds !== 1
  )
  const longest = desk.reduce((m, t) => Math.max(m, t.combined_odds), 0)
  const settled = ((data ?? []) as SlipRow[]).filter((s) => s.status === 'won' || s.status === 'lost')
  const latest = settled.slice(0, 5)
  const won = settled.filter((s) => s.status === 'won').length

  return (
    <section aria-label="Daily slips" className="anim-rise rounded-md bg-bg p-4 sm:p-5" style={{ '--delay': '180ms' } as React.CSSProperties}>
      <div className="flex items-center justify-between gap-3">
        <Label>Daily slips</Label>
        <Link href="/slips" className="t-label hover:text-ink">
          All slips <span aria-hidden="true">&rarr;</span>
        </Link>
      </div>

      <Link
        href="/slips"
        className="lift mt-3 flex items-center justify-between gap-3 rounded-[12px] bg-surface px-3.5 py-3"
      >
        <span className="min-w-0">
          <span className="t-display-sm block text-[24px]!">Today’s desk</span>
          <span className="mt-0.5 block text-[12.5px] text-mut">
            {desk.length > 0
              ? `${desk.length} member${desk.length === 1 ? '’s slip' : 's’ slips'} open, up to ${longest.toFixed(2)}x · Call of the Day is free`
              : 'Call of the Day is free before kickoff'}
          </span>
        </span>
        <Chip variant="pro">
          <LockIcon /> Pro
        </Chip>
      </Link>

      {settled.length > 0 && (
        <>
          <div className="mt-4 flex items-end justify-between gap-3">
            <div>
              <Numeral value={won} unit={`/${settled.length}`} size="md" />
              <div className="t-label mt-1">Settled slips landed</div>
            </div>
          </div>
          <ul className="anim-stagger-rows mt-3 divide-y divide-bd">
            {latest.map((s, i) => (
              <li
                key={s.id}
                className="flex items-center justify-between gap-3 py-2.5"
                style={{ '--i': i } as React.CSSProperties}
              >
                <span className="min-w-0">
                  <span className="block truncate text-[14px] font-bold">{TIER[s.target_odds] ?? `${s.target_odds}x slip`}</span>
                  <span className="text-[12px] text-mut">
                    {day(s.slip_date)} · {s.combined_odds.toFixed(2)} odds
                  </span>
                </span>
                <Chip variant={s.status === 'won' ? 'hit' : 'miss'} size="sm">
                  {s.status === 'won' ? 'Hit' : 'Miss'}
                </Chip>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  )
}
