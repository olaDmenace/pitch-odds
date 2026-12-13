import type { CSSProperties } from 'react'
import type { Metadata } from 'next'
import Link from 'next/link'
import { pageMeta } from '@/lib/seo'
import { isPro } from '@/lib/entitlement'
import { getCompetitions, getSimCompetitionIds, getTeams, getUpcomingFixtures } from '@/lib/queries'
import { toFixtureVM } from '@/lib/fixtures'
import { SHORTLIST_SIZE, callsCopyText, strongestCalls } from '@/lib/shortlist'
import { pctInt } from '@/lib/ticks'
import CopySlipButton from '@/components/CopySlipButton'
import LocalTime from '@/components/LocalTime'
import Block from '@/components/ui/Block'
import Button from '@/components/ui/Button'
import Chip, { LockIcon } from '@/components/ui/Chip'
import Label from '@/components/ui/Label'
import Numeral from '@/components/ui/Numeral'

export const metadata: Metadata = pageMeta({
  title: 'Top calls: today’s strongest football predictions, ranked',
  description:
    'The ten calls our model is surest of in the next 24 hours, across every league we cover, in one ranked list. Each one is scored in public afterwards. Statistics and information, not betting advice.',
  path: '/top',
})

// Reads the session to decide what to show, so this page is rendered per request. The
// probabilities themselves are public on every match page; the ranking across leagues is the
// Pro feature. A visitor without Pro gets the same ten rows with the real rank, competition
// and probability, and the match and pick left out of the HTML entirely.
export default async function TopCallsPage() {
  const [pro, rows, teams, comps, simIds] = await Promise.all([
    isPro(),
    getUpcomingFixtures(),
    getTeams(),
    getCompetitions(),
    getSimCompetitionIds(),
  ])
  const items = rows.map(({ match, pred }) => toFixtureVM(match, pred, teams, simIds))
  const calls = strongestCalls(items, new Date())

  return (
    <div className="wrap pb-16 pt-8 lg:pt-12">
      <Label>Pro</Label>
      <h1 className="t-display-lg anim-lines mt-2">
        <span>
          <span>Top calls</span>
        </span>
      </h1>
      <p className="t-body-lg anim-rise mt-3 max-w-[66ch] text-mut" style={{ '--delay': '60ms' } as CSSProperties}>
        The calls the model is surest of in the next 24 hours, up to {SHORTLIST_SIZE} of them, across
        every league we cover, in one ranked list: one call per match, always its most likely
        outcome. Every
        match page shows its own numbers for free; this is the shortlist, so you don’t have to
        open them all. Each call is scored in public once the match ends. Statistics and
        information - <b className="text-ink">not betting advice</b>.
      </p>

      {calls.length === 0 ? (
        <Block className="mt-8">
          <div className="t-display-md text-faint" aria-hidden="true">
            00
          </div>
          <p className="mt-2 max-w-[60ch] text-mut">
            No rated matches kick off in the next 24 hours, so there is nothing to rank. The list
            fills again when the next slate is a day away.
          </p>
        </Block>
      ) : (
        <div className="mt-8 grid items-start gap-3 lg:grid-cols-12 lg:gap-6">
          <ol className="anim-stagger-rows grid gap-2 lg:col-span-8">
            {calls.map((c, i) => {
              const comp = comps.get(c.compId)?.name ?? 'Competition'
              const rank = (
                <span className="t-display-sm w-9 shrink-0 text-faint" aria-hidden="true">
                  {String(i + 1).padStart(2, '0')}
                </span>
              )
              const number = (
                <Numeral value={pctInt(c.p)} unit="%" size="md" className="shrink-0" />
              )
              return (
                <li key={pro ? c.id : i} style={{ '--i': i } as CSSProperties}>
                  {pro ? (
                    <Link
                      href={`/match/${c.id}`}
                      className="lift flex items-center gap-3 rounded-md bg-bg px-4 py-3 sm:px-5"
                    >
                      {rank}
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[15.5px] font-bold leading-snug">
                          {c.home} v {c.away}
                        </span>
                        <span className="mt-0.5 block text-[13px] leading-snug text-mut">
                          <b className="text-ink">{c.label}</b> · {comp} · <LocalTime iso={c.iso} />
                        </span>
                      </span>
                      {number}
                    </Link>
                  ) : (
                    <div
                      className="flex items-center gap-3 rounded-md bg-bg px-4 py-3 sm:px-5"
                      aria-label={`Call ${i + 1}: ${comp}, ${pctInt(c.p)}% - match and pick are for members`}
                    >
                      {rank}
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2 text-[15.5px] font-bold leading-snug text-mut">
                          <LockIcon size={13} /> Match and pick for members
                        </span>
                        <span className="mt-0.5 block text-[13px] leading-snug text-mut">{comp}</span>
                      </span>
                      {number}
                    </div>
                  )}
                </li>
              )
            })}
          </ol>

          <aside className="lg:col-span-4">
            {pro ? (
              <Block>
                <Label>How to read it</Label>
                <p className="mt-2 text-[14px] leading-relaxed text-mut">
                  The number is the model’s probability for that one outcome. A 75% call still
                  misses one time in four, and the list is rebuilt as kickoffs pass. The same
                  calls feed the <Link href="/slips" className="font-semibold text-ink underline underline-offset-4">daily slips</Link>.
                </p>
                <div className="mt-4">
                  <CopySlipButton text={callsCopyText(calls)} label="Copy the list" />
                </div>
              </Block>
            ) : (
              <Block>
                <Chip variant="pro">
                  <LockIcon /> Pro
                </Chip>
                <h2 className="t-display-sm mt-3">The numbers are real. The names are for members.</h2>
                <p className="mt-3 text-[14.5px] leading-relaxed text-mut">
                  These are today’s {calls.length} strongest calls, ranked, with the model’s actual
                  probability for each. Every one of these matches has its own free page - Pro
                  is the list that tells you which ones to open.
                </p>
                <div className="mt-5 grid gap-2">
                  <Button href="/account" variant="hero" full arrow>
                    Go Pro
                  </Button>
                  <Button href="/login" variant="ghost" full>
                    Sign up free - 3 Pro passes
                  </Button>
                </div>
              </Block>
            )}
          </aside>
        </div>
      )}
    </div>
  )
}
