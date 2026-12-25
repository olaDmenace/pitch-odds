import { pageMeta } from '@/lib/seo'
import type { CSSProperties } from 'react'
import type { Metadata } from 'next'
import Link from 'next/link'
import { supabase } from '@/lib/supabase'
import { supabaseAuth } from '@/lib/supabaseAuth'
import { isPro } from '@/lib/entitlement'
import { getNextFixture, getTeams } from '@/lib/queries'
import { pct } from '@/lib/format'
import { pctInt } from '@/lib/ticks'
import { legLabel, type MatchLabel, type SlipLeg } from '@/lib/slipLabel'
import CopySlipButton from '@/components/CopySlipButton'
import LocalTime from '@/components/LocalTime'
import ProPassButton from '@/components/ProPassButton'
import TickGrid, { TickLegend } from '@/components/TickGrid'
import Block from '@/components/ui/Block'
import Button from '@/components/ui/Button'
import Chip, { LockIcon, type ChipVariant } from '@/components/ui/Chip'
import Label from '@/components/ui/Label'
import Numeral from '@/components/ui/Numeral'
import Reveal from '@/components/ui/Reveal'

export const metadata: Metadata = pageMeta({
  title: 'Daily slips: Call of the Day, The Banker and accumulators',
  description:
    'The Call of the Day is our single strongest pick; The Banker pairs two; the accumulators go longer. Short slips land often and pay little, long ones the other way round. Every slip is settled in public, wins and losses alike.',
  path: '/slips',
})

// Ordered by how often each tier lands, most-frequent first: the Call of the Day (1 leg)
// and The Banker (2 legs) are the tiers built to win most days, then the accumulators for
// people who want the bigger return. Nothing is retired — the trade is shown, not made for
// the reader (owner decision 2026-09-07).
const TIER_ORDER: Record<number, number> = { 1: 0, 2: 1, 3: 2, 5: 3, 10: 4, 20: 5, 0: 6 }

function slipTitle(target: number): string {
  if (target === 1) return 'Call of the Day'
  if (target === 2) return 'The Banker'
  return target ? `${target}-odds slip` : 'Best of the day'
}

// People feel frequencies, not percentages.
function landsText(p: number): string {
  if (p >= 0.55) return `lands about ${Math.round(p * 7)} days a week`
  if (p >= 0.45) return 'lands about every other day'
  if (p > 0) return `lands about 1 day in ${Math.max(2, Math.round(1 / p))}`
  return 'practically never lands'
}

type Slip = {
  id: number
  slip_date: string
  target_odds: number
  legs: SlipLeg[]
  combined_odds: number
  model_prob: number
  status: 'pending' | 'won' | 'lost' | 'void'
  variant?: number | null
  legs_won: number | null
  settled_at: string | null
  created_at?: string | null
}

// What a visitor without Pro may know about a pending slip: its shape, never its picks
// (public.slip_teasers(), migration 0042).
type Teaser = {
  id: number
  slip_date: string
  target_odds: number
  variant: number
  combined_odds: number
  model_prob: number
  legs_count: number
  created_at: string
}

// The last day whose members' slips have all settled, as a receipt: how many landed, which,
// and when members were shown them. The count is stated whatever it is, a bad day included.
function lastDeskDay(settled: Slip[]) {
  const desk = settled.filter(
    (s) => s.target_odds !== 1 && (s.status === 'won' || s.status === 'lost')
  )
  const date = desk[0]?.slip_date
  if (!date) return null
  const day = desk.filter((s) => s.slip_date === date)
  const wins = day.filter((s) => s.status === 'won')
  const shownAt = day.map((s) => s.created_at).filter(Boolean).sort()[0] ?? null
  return { date, total: day.length, wins, shownAt }
}

async function matchLabels(slips: Slip[]): Promise<Map<number, MatchLabel>> {
  const ids = [...new Set(slips.flatMap((s) => s.legs.map((l) => l.match_id)))]
  if (ids.length === 0) return new Map()
  const db = supabase()
  const [{ data: matches }, teams] = await Promise.all([
    db.from('matches').select('id, home_team_id, away_team_id').in('id', ids),
    getTeams(),
  ])
  const nm = (id: number | null) => {
    const t = id != null ? teams.get(id) : undefined
    return t?.short_name ?? t?.name ?? '?'
  }
  return new Map(
    (matches ?? []).map((m) => [m.id, { home: nm(m.home_team_id), away: nm(m.away_team_id) }])
  )
}

// Thin-slate context: how much raw material today's window actually offered, so an empty (or
// best-available-only) day explains itself instead of looking broken.
async function slateStats(): Promise<{ fixtures: number; withOdds: number }> {
  const db = supabase()
  const now = new Date()
  const { data: matches } = await db
    .from('matches')
    .select('id')
    .in('status', ['SCHEDULED', 'TIMED'])
    .gte('utc_date', now.toISOString())
    .lte('utc_date', new Date(now.getTime() + 86_400_000).toISOString())
    .limit(200)
  const ids = (matches ?? []).map((m) => m.id)
  if (ids.length === 0) return { fixtures: 0, withOdds: 0 }
  const { data: odds } = await db.from('odds').select('match_id').in('match_id', ids).limit(2000)
  return { fixtures: ids.length, withOdds: new Set((odds ?? []).map((o) => o.match_id)).size }
}

export default async function SlipsPage() {
  const pro = await isPro()

  // Pending free-tier slips are public; a pending Banker is RLS-gated to Pro members —
  // the same query simply returns one more row for them.
  const authed = await supabaseAuth()
  // Free Pro passes: signed-in non-members with passes left get a one-tap 24h unlock here —
  // the strongest possible answer to "why pay?" is letting them see today's slips once.
  const {
    data: { user },
  } = await authed.auth.getUser()
  let passes = 0
  if (!pro && user) {
    const { data: prof } = await authed
      .from('profiles')
      .select('pro_passes')
      .eq('id', user.id)
      .single()
    passes = prof?.pro_passes ?? 0
  }
  const { data: pendingRows } = await authed
    .from('daily_slips')
    .select('*')
    .eq('status', 'pending')
    .order('slip_date', { ascending: false })
    .order('target_odds')
    .limit(10)

  // The settled record is public — the honesty contract in table form.
  const { data: settledRows } = await supabase()
    .from('daily_slips')
    .select('*')
    .neq('status', 'pending')
    .order('slip_date', { ascending: false })
    .order('target_odds')
    .limit(90)

  const pending = ((pendingRows ?? []) as Slip[]).sort(
    (a, b) => (TIER_ORDER[a.target_odds] ?? 9) - (TIER_ORDER[b.target_odds] ?? 9)
  )
  // Free for everyone before kickoff; the rest of the desk stays behind Pro (migration 0039).
  const call = pending.find((s) => s.target_odds === 1) ?? null
  const rest = pending.filter((s) => s.target_odds !== 1)
  const settled = (settledRows ?? []) as Slip[]
  const labels = await matchLabels([...pending, ...settled])
  // Without Pro the pending slips themselves are not readable; their shape is.
  let locked: Teaser[] = []
  if (!pro) {
    const { data: teasers } = await supabase().rpc('slip_teasers')
    locked = ((teasers ?? []) as Teaser[])
      .filter((t) => t.target_odds !== 1)
      .sort((a, b) => (TIER_ORDER[a.target_odds] ?? 9) - (TIER_ORDER[b.target_odds] ?? 9))
  }
  const receipt = pro ? null : lastDeskDay(settled)

  const decided = settled.filter((s) => s.status === 'won' || s.status === 'lost')
  const won = decided.filter((s) => s.status === 'won').length
  const expected =
    decided.length > 0 ? decided.reduce((a, s) => a + s.model_prob, 0) / decided.length : null
  // Oldest on the left, newest on the right - the grid reads like a timeline.
  const timeline = [...decided].reverse()

  // Beside the Call of the Day: the members block for everyone else, or the thin-slate note
  // for a member on a day with nothing to show.
  const side = !pro ? (
    <MembersBlock
      hasCall={call != null}
      signedIn={user != null}
      passes={user ? passes : 0}
      lockedCount={locked.length}
      receipt={receipt}
    />
  ) : rest.length === 0 && !call ? (
    <ThinSlateNote />
  ) : null

  return (
    <div className="wrap pb-16 pt-8 lg:pt-12">
      <Label>Pro</Label>
      <h1 className="t-display-lg anim-lines mt-2">
        <span>
          <span>Daily Slips</span>
        </span>
      </h1>
      <p className="t-body-lg anim-rise mt-3 max-w-[68ch] text-mut" style={{ '--delay': '60ms' } as CSSProperties}>
        Every morning, from the same model: the{' '}
        <b className="text-ink">Call of the Day</b> - our single strongest pick, which lands
        most days - then <b className="text-ink">The Banker</b>, and accumulators at{' '}
        <b className="text-ink">3 and 5</b> combined odds (up to two of each on a deep slate).
        How often a slip lands is decided by its odds, not by how clever we are: the short
        ones win often and pay little, the long ones the other way round. We show you the
        trade and let you pick. Members see them{' '}
        <b className="text-ink">before kickoff</b>; everyone sees how they ended, wins and
        losses alike, below. If a match is postponed or called off, that leg is void and the
        slip settles on the rest at their odds. No match appears in more than two of a
        day’s slips, so one result can’t decide them all. Statistics and information -{' '}
        <b className="text-ink">not betting advice</b>.
      </p>

      <h2 className="t-display-md mt-10">Today’s slips</h2>

      {(call || side) && (
        <div className="mt-4 grid items-start gap-3 lg:grid-cols-12 lg:gap-6">
          {/* The Call of the Day is free before kickoff for everyone (migration 0039). It is the
              only pending slip RLS returns to a signed-out visitor, so this block renders the
              same row for members and guests alike - no branch, no duplication. It is also the
              page's one hero block. */}
          {call && (
            <div className="grid gap-3 lg:col-span-7">
              <p className="max-w-[62ch] text-[14px] leading-relaxed text-mut">
                <b className="text-ink">Free for everyone.</b> Our single strongest pick today -
                one match, no accumulator. It lands about 7 days in 10, and every one of them is
                scored below, wins and losses alike.
              </p>
              <SlipCard slip={call} labels={labels} hero />
            </div>
          )}
          {side && <div className={call ? 'lg:col-span-5' : 'lg:col-span-12'}>{side}</div>}
        </div>
      )}

      {pro && rest.length > 0 && (
        <div className="mt-6">
          {rest.some((s) => s.target_odds === 0) && (
            <p className="mb-3 max-w-[68ch] text-[14px] leading-relaxed text-mut">
              Thin slate today - the usual 3x/5x targets couldn’t be hit closely with the
              matches on offer, so this is the{' '}
              <b className="text-ink">best slip the day allows</b>, at its real combined odds.
              A slip that lands more than a quarter over its target is never sold as that
              target, and no slip gets padded with longshots to hit a number.
            </p>
          )}
          <div className="anim-stagger grid gap-2.5 [grid-template-columns:repeat(auto-fill,minmax(min(100%,340px),1fr))]">
            {rest.map((s, i) => (
              <div key={s.id} style={{ '--i': i } as CSSProperties}>
                <SlipCard slip={s} labels={labels} />
              </div>
            ))}
          </div>
        </div>
      )}

      {!pro && locked.length > 0 && (
        <div className="mt-6">
          <p className="mb-3 max-w-[68ch] text-[14px] leading-relaxed text-mut">
            <b className="text-ink">On the desk right now, for members.</b> The odds and the
            chance of landing below are the real ones for each slip. The matches and picks
            open with Pro, and for everyone once the slip settles.
          </p>
          <div className="anim-stagger grid gap-2.5 [grid-template-columns:repeat(auto-fill,minmax(min(100%,340px),1fr))]">
            {locked.map((t, i) => (
              <div key={t.id} style={{ '--i': i } as CSSProperties}>
                <LockedSlipCard t={t} />
              </div>
            ))}
          </div>
        </div>
      )}

      <h2 className="t-display-md mt-12">The record</h2>
      {decided.length > 0 && (
        <Reveal className="mt-4">
          <Block>
            <div className="flex flex-wrap gap-x-12 gap-y-5">
              <div>
                <Numeral value={won} unit={`/${decided.length}`} size="lg" countUp />
                <Label className="mt-2">Settled slips landed</Label>
              </div>
              {expected != null && (
                <div>
                  <Numeral value={pctInt(expected)} unit="%" size="lg" countUp />
                  <Label className="mt-2">Model expected to land</Label>
                </div>
              )}
            </div>
            <Label className="mt-6">
              Last {timeline.length} settled slip{timeline.length === 1 ? '' : 's'}
            </Label>
            <TickGrid
              className="mt-2"
              ticks={timeline.map((s) => ({ key: s.id, hit: s.status === 'won' }))}
              label={`${won} hit${won === 1 ? '' : 's'} and ${decided.length - won} miss${
                decided.length - won === 1 ? '' : 'es'
              } in the last ${decided.length} settled slip${decided.length === 1 ? '' : 's'}`}
            />
            <TickLegend className="mt-1.5" />
            <p className="mt-4 max-w-[68ch] text-[13.5px] leading-relaxed text-mut">
              That’s the point: accumulators are long odds, and we show it.
            </p>
          </Block>
        </Reveal>
      )}
      {settled.length === 0 ? (
        <Block className="mt-4">
          <div className="t-display-md text-faint" aria-hidden="true">
            00
          </div>
          <p className="mt-2 text-mut">
            Nothing settled yet - the record starts with the first slip’s final whistle.
          </p>
        </Block>
      ) : (
        <div className="mt-3 grid gap-2.5 [grid-template-columns:repeat(auto-fill,minmax(min(100%,340px),1fr))]">
          {settled.map((s, i) => (
            <Reveal key={s.id} delay={(i % 3) * 40}>
              <SlipCard slip={s} labels={labels} />
            </Reveal>
          ))}
        </div>
      )}
    </div>
  )
}

// Pending Pro slips are never shown blurred: a visitor without Pro gets a lock chip, the
// reason, one action, and the receipt for the last settled day. The slips' real odds and
// chances follow in LockedSlipCard.
function MembersBlock({
  hasCall,
  signedIn,
  passes,
  lockedCount,
  receipt,
}: {
  hasCall: boolean
  signedIn: boolean
  passes: number
  lockedCount: number
  receipt: ReturnType<typeof lastDeskDay>
}) {
  const dayText = receipt
    ? new Date(`${receipt.date}T00:00:00Z`).toLocaleDateString('en-GB', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        timeZone: 'UTC',
      })
    : null
  return (
    <Block className="anim-rise" style={{ '--delay': '140ms' } as CSSProperties}>
      <Chip variant="pro">
        <LockIcon /> Pro
      </Chip>
      <h3 className="t-display-sm mt-3">
        {lockedCount > 0
          ? `${lockedCount} more slip${lockedCount === 1 ? ' is' : 's are'} on the desk for members.`
          : hasCall
            ? 'The rest of today’s desk is for members.'
            : 'Today’s slips are for members.'}
      </h3>
      {receipt && (
        <p className="mt-3 max-w-[62ch] rounded-[12px] bg-surface px-3.5 py-3 text-[14.5px] leading-relaxed">
          <b>{dayText}:</b> {receipt.wins.length} of {receipt.total} members’ slip
          {receipt.total === 1 ? '' : 's'} landed
          {receipt.wins.length > 0 && (
            <>
              {' '}
              -{' '}
              {receipt.wins
                .map((s) => `${slipTitle(s.target_odds)} at ${s.combined_odds.toFixed(2)}`)
                .join(', ')}
            </>
          )}
          .
          {receipt.shownAt && (
            <>
              {' '}
              Members had them at <LocalTime iso={receipt.shownAt} withDate={false} />.
            </>
          )}
        </p>
      )}
      <p className="mt-3 max-w-[62ch] text-[15px] leading-relaxed text-mut">
        The next call is the mystery - the past calls are the proof, and the proof is free:
        every slip we publish is settled in public, wins and losses alike, and the latest 90
        are below. When the record earns your trust, <b className="text-ink">Pro</b> puts
        tomorrow’s slips - The Banker among them - in your hands before kickoff.
      </p>
      <div className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-2">
        {signedIn && passes > 0 ? (
          <>
            <ProPassButton passes={passes} />
            <span className="t-body-sm text-mut">24 hours of the full Pro desk - no card, no catch.</span>
          </>
        ) : (
          <Button href={signedIn ? '/account' : '/login'} variant="hero">
            {signedIn ? 'Go Pro' : 'Sign up free - get 3 Pro passes'}
          </Button>
        )}
      </div>
    </Block>
  )
}

// A pending members' slip as a visitor without Pro sees it: every number is the real one, and
// each leg is a locked row. Nothing is blurred and nothing is invented.
function LockedSlipCard({ t }: { t: Teaser }) {
  const title = `${slipTitle(t.target_odds)}${t.variant === 2 ? ' · B' : ''}`
  return (
    <Block
      as="article"
      aria-label={`${title}, ${t.slip_date}, ${t.legs_count} legs, picks for members`}
      className="flex h-full flex-col"
    >
      <div className="flex items-center justify-between gap-3">
        <Label>
          {t.slip_date} · {t.legs_count} leg{t.legs_count === 1 ? '' : 's'}
        </Label>
        <Chip variant="pro">
          <LockIcon /> Pro
        </Chip>
      </div>
      <h3 className="t-display-sm mt-3">{title}</h3>
      <ul className="mt-3 border-t border-bd">
        {Array.from({ length: t.legs_count }).map((_, i) => (
          <li key={i} className="flex min-h-11 items-center gap-2.5 border-b border-bd text-[14px] font-medium text-mut">
            <LockIcon size={13} /> Leg {i + 1} - match and pick for members
          </li>
        ))}
      </ul>
      <div className="mt-auto pt-4">
        <Label>Combined odds</Label>
        <Numeral value={t.combined_odds.toFixed(2)} unit="x" size="lg" className="mt-1.5" />
        <p className="mt-3 text-[13px] leading-relaxed text-mut">
          Model probability this slip lands: <b className="text-ink">{pct(t.model_prob)}</b> · a
          slip like this <b className="text-ink">{landsText(t.model_prob)}</b>
        </p>
      </div>
    </Block>
  )
}

async function ThinSlateNote() {
  const { fixtures, withOdds } = await slateStats()
  if (fixtures === 0) {
    const next = await getNextFixture()
    const when = next
      ? new Date(next.utc_date).toLocaleDateString('en-GB', {
          weekday: 'long',
          day: 'numeric',
          month: 'long',
          timeZone: 'UTC',
        })
      : null
    return (
      <Block>
        <div className="t-display-md text-faint" aria-hidden="true">
          00
        </div>
        <p className="mt-2 max-w-[62ch] text-[15px] leading-relaxed text-mut">
          Season break - no fixtures in our competitions in the next 24 hours, so there is
          nothing honest to build a slip from.
          {when && (
            <>
              {' '}
              Next slate: <b className="text-ink">{when}</b>
              {next?.competitionName ? ` (${next.competitionName})` : ''} - slips return that
              morning.
            </>
          )}{' '}
          The record below stays open all the while.
        </p>
      </Block>
    )
  }
  return (
    <Block>
      <div className="t-display-md text-faint" aria-hidden="true">
        00
      </div>
      <p className="mt-2 max-w-[62ch] text-[15px] leading-relaxed text-mut">
        No open slips right now. Today’s 24-hour slate has{' '}
        <b className="text-ink">{fixtures}</b> fixture{fixtures === 1 ? '' : 's'},{' '}
        <b className="text-ink">{withOdds}</b> with bookmaker odds - not enough confident legs to
        build an honest slip. We’d rather publish nothing than pad a slip with longshots.
        Slips build each morning; full matchdays produce all three.
      </p>
    </Block>
  )
}

function slipCopyText(slip: Slip, labels: Map<number, MatchLabel>): string {
  const title = slipTitle(slip.target_odds)
  const legs = slip.legs.map((leg) => {
    const lb = labels.get(leg.match_id)
    return `• ${lb ? `${lb.home} v ${lb.away}` : `Match #${leg.match_id}`} — ${legLabel(leg, lb)} @${leg.book_odds.toFixed(2)} (model ${Math.round(leg.model_p * 100)}%)`
  })
  return [
    `PitchOdds — ${title} · ${slip.combined_odds.toFixed(2)}x combined`,
    ...legs,
    `Model says ${Math.round(slip.model_prob * 100)}% it lands (${Math.round((1 - slip.model_prob) * 100)}% it doesn't).`,
    'https://pitchodds.app/slips — never betting advice',
  ].join('\n')
}

const SLIP_STATUS: Record<Slip['status'], { variant: ChipVariant; text: string }> = {
  won: { variant: 'hit', text: 'Hit' },
  lost: { variant: 'miss', text: 'Miss' },
  pending: { variant: 'pending', text: 'Pending' },
  void: { variant: 'outline', text: 'Void' },
}
const LEG_STATUS: Record<SlipLeg['result'], { variant: ChipVariant; text: string }> = {
  won: { variant: 'hit', text: 'Hit' },
  lost: { variant: 'miss', text: 'Miss' },
  pending: { variant: 'pending', text: 'Pending' },
  void: { variant: 'outline', text: 'Void' },
}

// One slip: title, legs with a result chip each (hit, miss and pending at the same size and
// weight), the combined odds as the block's one big numeral, and how often a slip like it
// lands. `hero` is the yellow treatment, used once per page for the pending Call of the Day.
function SlipCard({
  slip,
  labels,
  hero = false,
}: {
  slip: Slip
  labels: Map<number, MatchLabel>
  hero?: boolean
}) {
  const status = SLIP_STATUS[slip.status] ?? SLIP_STATUS.pending
  const title = `${slipTitle(slip.target_odds)}${slip.variant === 2 ? ' · B' : ''}`
  // A leg whose match was not played is void: the slip settles on the legs that were played.
  const voidLegs = slip.legs.filter((l) => l.result === 'void').length
  const mut = hero ? 'text-on-hero/75' : 'text-mut'
  const strong = hero ? 'text-on-hero' : 'text-ink'
  const rule = hero ? 'border-on-hero/20' : 'border-bd'
  // The outlined chip borrows the theme's ink, which is the wrong way round on yellow.
  const onHero = (variant: ChipVariant) =>
    hero && (variant === 'pending' || variant === 'outline') ? 'border-on-hero/50! text-on-hero!' : ''
  return (
    <Block
      as="article"
      aria-label={`${title}, ${slip.slip_date}, ${status.text}`}
      tone={hero ? 'hero' : 'bg'}
      radius={hero ? 'lg' : 'md'}
      className={`flex h-full flex-col ${hero ? 'anim-scale' : ''}`}
      style={hero ? ({ '--delay': '100ms' } as CSSProperties) : undefined}
    >
      <div className="flex items-center justify-between gap-3">
        <Label>
          {slip.slip_date} · {slip.legs.length} leg{slip.legs.length === 1 ? '' : 's'}
        </Label>
        <Chip variant={status.variant} className={onHero(status.variant)}>
          {status.text}
        </Chip>
      </div>
      <h3 className="t-display-sm mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5">
        {title}
        {slip.target_odds === 2 && (
          <Chip variant="pro" size="sm">
            Members
          </Chip>
        )}
      </h3>

      <ul className={`mt-3 border-t ${rule}`}>
        {slip.legs.map((leg, i) => {
          const lb = labels.get(leg.match_id)
          const legStatus = LEG_STATUS[leg.result] ?? LEG_STATUS.pending
          return (
            <li key={i} className={`flex min-h-11 items-center justify-between gap-3 border-b ${rule}`}>
              <Link href={`/match/${leg.match_id}`} className="group block min-w-0 flex-1 py-2.5">
                <span className="block text-[14.5px] font-bold leading-snug group-hover:underline">
                  {lb ? `${lb.home} v ${lb.away}` : `Match #${leg.match_id}`}
                </span>
                <span className={`mt-0.5 block text-[12.5px] font-medium leading-snug ${mut}`}>
                  {legLabel(leg, lb)} · @{leg.book_odds.toFixed(2)} · model {pct(leg.model_p)}
                </span>
              </Link>
              <Chip variant={legStatus.variant} size="sm" className={onHero(legStatus.variant)}>
                {legStatus.text}
              </Chip>
            </li>
          )
        })}
      </ul>

      <div className="mt-auto pt-4">
        <div className="flex items-end justify-between gap-4">
          <div>
            <Label>{voidLegs > 0 ? 'Combined odds, void legs removed' : 'Combined odds'}</Label>
            <Numeral
              value={slip.combined_odds.toFixed(2)}
              unit="x"
              size="lg"
              className={`mt-1.5 ${hero ? '[&_.t-unit]:text-on-hero/50' : ''}`}
            />
          </div>
          <CopySlipButton text={slipCopyText(slip, labels)} tone={hero ? 'hero' : 'default'} />
        </div>
        {voidLegs > 0 && (
          <p className={`mt-3 text-[13px] leading-relaxed ${mut}`}>
            {voidLegs === 1 ? 'One match was' : `${voidLegs} matches were`} not played, so{' '}
            {voidLegs === 1 ? 'that leg is' : 'those legs are'} void and the slip settles on the
            rest, at their odds.
          </p>
        )}
        <p className={`mt-3 text-[13px] leading-relaxed ${mut}`}>
          Model probability this slip lands: <b className={strong}>{pct(slip.model_prob)}</b> ·
          probability it doesn’t: <b className={strong}>{pct(1 - slip.model_prob)}</b> · a slip
          like this <b className={strong}>{landsText(slip.model_prob)}</b>
        </p>
      </div>
    </Block>
  )
}
