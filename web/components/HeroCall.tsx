import type { FixtureVM } from '@/lib/fixtures'
import { pct } from '@/lib/format'
import { pctInt } from '@/lib/ticks'
import Button from './ui/Button'
import Label from './ui/Label'
import Numeral from './ui/Numeral'
import TickBar from './ui/TickBar'
import TeamLogo from './TeamLogo'
import LocalTime from './LocalTime'

// The strongest pick on the upcoming slate: the one hero block on the page. It only
// ever shows a real, free-to-read number - never a blurred or locked one.
export function pickHeroCall(items: FixtureVM[]): FixtureVM | null {
  const calls = items.filter((f) => f.leanKind === 'team' && !f.lowConf)
  if (calls.length === 0) return null
  return calls.reduce((best, f) => (f.leanP > best.leanP ? f : best))
}

// The slate runs months ahead, and the strongest pick on all of it can be five weeks away,
// which reads as "nothing is on sooner". So the hero is the strongest pick kicking off in the
// next seven days; only when that window is empty does it fall back to the whole slate.
export const HERO_WINDOW_DAYS = 7

export function pickHeroThisWeek(items: FixtureVM[], now: number): { f: FixtureVM; thisWeek: boolean } | null {
  const until = now + HERO_WINDOW_DAYS * 86_400_000
  const soon = pickHeroCall(items.filter((f) => Date.parse(f.iso) <= until))
  if (soon) return { f: soon, thisWeek: true }
  const any = pickHeroCall(items)
  return any ? { f: any, thisWeek: false } : null
}

export default function HeroCall({
  f,
  competition,
  thisWeek = false,
}: {
  f: FixtureVM
  competition: string
  thisWeek?: boolean
}) {
  const leanIsHome = f.leanName === f.home
  return (
    <section
      aria-label="Strongest pick"
      className="anim-scale rounded-lg bg-hero p-5 text-on-hero sm:p-6 lg:p-8"
      style={{ '--delay': '100ms' } as React.CSSProperties}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <Label className="text-on-hero!">{thisWeek ? 'Strongest pick this week' : 'Strongest pick on the slate'}</Label>
        <Label className="text-on-hero/70!">
          {competition} · <LocalTime iso={f.iso} />
        </Label>
      </div>

      <div className="mt-4 grid items-end gap-x-8 gap-y-4 sm:grid-cols-[auto_1fr]">
        <div>
          <div className="t-label text-on-hero!">{f.leanName} to win</div>
          <Numeral
            value={pctInt(f.leanP)}
            unit="%"
            size="xl"
            countUp
            delay={180}
            className="mt-1 [&_.t-unit]:text-on-hero/50"
          />
        </div>
        <div className="min-w-0 sm:pb-2">
          <div className="t-display-sm flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="inline-flex items-center gap-2">
              <TeamLogo src={f.homeCrest} name={f.home} size={26} />
              <span className={leanIsHome ? '' : 'opacity-70'}>{f.home}</span>
            </span>
            <span className="text-[0.6em] opacity-50">v</span>
            <span className="inline-flex items-center gap-2">
              <TeamLogo src={f.awayCrest} name={f.away} size={26} />
              <span className={leanIsHome ? 'opacity-70' : ''}>{f.away}</span>
            </span>
          </div>
          <TickBar
            value={f.leanP}
            ticks={40}
            size="lg"
            tone="on-hero"
            track="hero"
            delay={180}
            label={`${f.leanName} to win, ${pct(f.leanP)}`}
            className="mt-4"
          />
          <p className="mt-3 text-[13.5px] leading-snug text-on-hero/80">
            Over 2.5 goals {pct(f.pOver)} · Both teams to score {pct(f.pBtts)}
          </p>
        </div>
      </div>

      <Button href={`/match/${f.id}`} variant="ink" full arrow className="mt-5">
        Open match
      </Button>
    </section>
  )
}
