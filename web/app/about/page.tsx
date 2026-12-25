import JsonLd from '@/components/JsonLd'
import { breadcrumbLd, faqLd, pageMeta } from '@/lib/seo'
import type { Metadata } from 'next'
import Link from 'next/link'
import Button from '@/components/ui/Button'
import Label from '@/components/ui/Label'
import Reveal from '@/components/ui/Reveal'

export const revalidate = 86400

export const metadata: Metadata = pageMeta({
  title: 'How PitchOdds football predictions work',
  description:
    'How PitchOdds rates a football match: one Dixon-Coles model per competition, blended with bookmaker prices, and every result scored in public. No promise of a win or a profit.',
  path: '/about',
})

const LINK = 'text-signal-ink underline underline-offset-2'

const SHORT = [
  [
    'The model',
    'One Dixon–Coles model per competition turns recent results into a probability for every scoreline.',
  ],
  [
    'The market blend',
    'Published numbers blend the model with bookmaker prices wherever a price exists for the match: four parts prices to one part model.',
  ],
  [
    'Strongest first',
    'The strongest picks are surfaced first, so you see where the numbers lean hardest before anything else.',
  ],
  [
    'Scored in public',
    'Every result is scored in public afterwards, hits and misses alike.',
  ],
] as const


// Plain questions with direct answers: what people type into a search box or ask an assistant.
// The same text is shown on the page and published as FAQPage structured data, so the two
// can never disagree. Keep every answer true of the shipped product (see docs/ROADMAP.md).
const FAQ = [
  [
    'How accurate are PitchOdds predictions?',
    'Every prediction is scored against the real result and the full record is public on the Results page, hits and misses alike. The model is judged on calibration: when it says 60%, the outcome should happen about 60% of the time. The Calibration page shows how close it gets.',
  ],
  [
    'How does PitchOdds predict a football match?',
    'A Dixon-Coles statistical model, fitted separately for each competition, estimates how many goals each team is likely to score and turns that into a probability for every scoreline. Where bookmaker prices exist, the published numbers blend the model with the market, four parts market to one part model. Win, draw, over/under 2.5 goals and both-teams-to-score all come from the same scoreline grid.',
  ],
  [
    'Can PitchOdds guarantee a winning bet?',
    'No. Nobody can. A 70% pick still loses about three times in ten, and every one of those losses stays on the public record. PitchOdds is statistics and information, not betting advice.',
  ],
  [
    'Does PitchOdds beat the bookmakers?',
    'We do not claim to. On its own the model beats naive baselines and sits near the market, not above it. What PitchOdds offers is a clear rating for every match, the strongest picks first, a comparison with bookmaker prices, and an honest record.',
  ],
  [
    'What do over 2.5 goals and both teams to score mean?',
    'Over 2.5 goals means three or more goals are scored in the match in total; under 2.5 means two or fewer. Both teams to score (BTTS) means each side scores at least once. PitchOdds gives a probability for each.',
  ],
  [
    'Which competitions does PitchOdds cover?',
    'Twelve competitions, including the Premier League, the Championship, La Liga, the Bundesliga, Serie A, Ligue 1, the Eredivisie, the Primeira Liga, the Brazilian Série A, the Champions League, the World Cup and the European Championship.',
  ],
  [
    'Is PitchOdds free?',
    'Yes for the core: match predictions, the reasoning behind them and the full public record are free. A paid Pro membership adds the full scoreline board, the bookmaker price comparison and the daily slips before they settle.',
  ],
  [
    'Is there a PitchOdds app?',
    'Yes. PitchOdds for Android is free on Google Play: search for PitchOdds or follow the Android app link at the foot of any page. It shows the same predictions, live scores and public record as the website.',
  ],
  [
    'When are predictions published and updated?',
    'Predictions are refreshed daily before matches and are never written or changed after kickoff. A fixture that was missed stays a visible no-call instead of getting a prediction after the fact.',
  ],
] as const

export default function AboutPage() {
  return (
    <div className="pb-16 pt-8 lg:pt-12">
      <JsonLd data={faqLd(FAQ)} />
      <JsonLd data={breadcrumbLd([['Fixtures', '/'], ['How it works', '/about']])} />
      <div className="wrap">
        <Label>Football predictions, scored in public</Label>
        <h1 className="t-display-lg anim-lines mt-2">
          <span>
            <span>How it works</span>
          </span>
        </h1>
        <p className="t-body-lg mt-3 max-w-[62ch] text-mut">
          PitchOdds rates every upcoming match before kickoff: who is likely to win, whether there
          are over or under 2.5 goals, and whether both teams score. Each number comes with the
          reasoning behind it and <span className="text-ink">a public record of how we’ve done</span>.
        </p>
      </div>

      {/* Full-bleed band: the four-line version, wiped in. */}
      <Reveal className="anim-wipe mt-10 bg-inv text-on-inv">
        <div className="wrap py-10 lg:py-14">
          <Label className="text-inv-mut!">The short version</Label>
          <h2 className="t-display-md anim-lines mt-2">
            <span>
              <span style={{ '--i': 1 } as React.CSSProperties}>Four things</span>
            </span>
            <span>
              <span style={{ '--i': 2 } as React.CSSProperties}>to know</span>
            </span>
          </h2>
          <ol className="anim-stagger-rows mt-8 grid gap-x-8 md:grid-cols-2">
            {SHORT.map(([name, text], i) => (
              <li
                key={name}
                className="flex gap-4 border-t border-on-inv/20 py-4"
                style={{ '--i': i } as React.CSSProperties}
              >
                <span className="t-num-md w-9 shrink-0 text-inv-mut" aria-hidden="true">
                  0{i + 1}
                </span>
                <span>
                  <span className="t-display-sm block">{name}</span>
                  <span className="mt-1.5 block max-w-[46ch] leading-relaxed text-inv-mut">{text}</span>
                </span>
              </li>
            ))}
          </ol>
        </div>
      </Reveal>

      <div className="wrap">
        <Section title="How the numbers are made">
          <p>
            One statistical model per competition - a time-decayed{' '}
            <b className="text-ink">Dixon–Coles</b> model. It learns each team’s attacking and
            defending strength from recent results (weighting recent matches more heavily) and a
            home-advantage term, then produces a full grid of exact-scoreline probabilities for the
            fixture.
          </p>
          <p>
            Every market we show is just a sum of cells in that grid: the 1X2 result, over/under 2.5
            goals, both-teams-to-score, and the most likely scorelines all come from the same place. We
            never model a market separately, and we never pool different leagues into one model.
          </p>
          <p>
            In the major leagues where the data exists, we sharpen those strength estimates with{' '}
            <b className="text-ink">expected goals (xG)</b> - a measure of chance quality, not just the
            goals that happened to go in - blending xG with actual goals only where a pre-registered
            test showed it genuinely improves accuracy. Everywhere else the model runs on goals alone.
          </p>
        </Section>

        <Section title="The market blend">
          <p>
            What we publish blends the model with bookmaker prices,{' '}
            <b className="text-ink">four parts prices to one part model</b>, wherever a price
            exists for the match. Where no price exists, the number is the model’s own.
          </p>
          <p>
            Bookmaker prices carry information that results alone do not. On our test matches the
            blend forecast better than the model alone, and a blend that leans on the prices
            forecast better than an even one. The backtest on the{' '}
            <Link href="/calibration" className={LINK}>Calibration</Link> page measures the model on
            its own; the live record on the{' '}
            <Link href="/results" className={LINK}>Results</Link> page measures exactly what was
            published.
          </p>
        </Section>

        <Section title="Strongest picks first">
          <p>
            The home page leads with the strongest pick on the slate. A match with no clear lean is
            marked <span className="text-ink">too close to call</span> rather than forced into a pick.
          </p>
          <p>
            Strong is not certain. A 70% pick still loses about three times in ten, and the record
            shows every one of those losses.
          </p>
        </Section>

        <Section title="How we score ourselves">
          <p>
            We score ourselves on <b className="text-ink">calibration</b>. When we say a result is 55%
            likely, it should happen about 55% of the time across many such predictions. We never
            promise a win or a profit.
          </p>
          <p>
            We measure ourselves with the Ranked Probability Score (RPS) on the match result - the
            standard football metric, lower is better - plus Brier score and log-loss on each market,
            and reliability diagrams. All of it is public on the{' '}
            <Link href="/results" className={LINK}>Results</Link> and{' '}
            <Link href="/calibration" className={LINK}>Calibration</Link> pages, and it updates as
            fixtures resolve.
          </p>
        </Section>

        <Section title="Cup competitions and neutral venues">
          <p>
            Tournaments like the <b className="text-ink">World Cup</b> and the{' '}
            <b className="text-ink">Euros</b> are the model’s hardest case. A team plays only a
            couple of group games - far too few to judge its strength from results alone - and matches
            are at neutral venues, so there is no home advantage to apply.
          </p>
          <p>
            For these we do two things: we drop the home-advantage term entirely, and we anchor each
            national side to an external strength rating (<span className="text-ink">World Football
            Elo</span>) so an elite squad isn’t mistaken for a minnow on the basis of two matches.
            Even so, these are our least-certain numbers, and we mark them{' '}
            <span className="text-ink">low confidence</span> rather than dress them up.
          </p>
        </Section>

        <Section title="Where the words come from">
          <p>
            The short explanation on each match is written by a language model - but it only{' '}
            <i>describes</i> numbers the statistical model already computed. The language model never
            invents a probability. If it quotes a figure, that figure came from the Dixon–Coles grid.
          </p>
        </Section>

        <Section title="What we never do">
          <ul className="anim-stagger-rows grid gap-2.5">
            {[
              'We never promise a win or a profit. Probabilities are estimates, and they are often wrong.',
              'We don’t hide our misses. The track record counts every published prediction, including the ones that were wrong.',
              'We don’t hide a pick after it settles. Every settled pick and slip stays public.',
            ].map((t, i) => (
              <li key={t} className="flex gap-2.5" style={{ '--i': i } as React.CSSProperties}>
                <i aria-hidden="true" className="mt-[0.6em] block h-1.5 w-1.5 shrink-0 bg-faint" />
                <span>{t}</span>
              </li>
            ))}
          </ul>
        </Section>

        <Section title="Honest about the method">
          <p>
            The track record is built without cheating on time: a prediction is always scored against
            the result using only what was known <i>before</i> kickoff, and the backtest fits on the
            past and predicts the next round, rolling forward and never peeking at the future.
          </p>
          <p>
            On its own the model beats the naive baselines (long-run base rates, “always home win”)
            and sits near the market, not above it - which is why the published numbers blend the
            two.
          </p>
        </Section>

        <Section title="Open data">
          <p>
            Everything here is public, so the numbers are too. A read-only JSON API serves the same
            calibrated probabilities you see on the site - no key, no sign-up:
          </p>
          <ul className="grid gap-2.5">
            <li className="flex gap-2.5">
              <i aria-hidden="true" className="mt-[0.6em] block h-1.5 w-1.5 shrink-0 bg-faint" />
              <span>
                <a href="/api/v1/fixtures" className={LINK}>/api/v1/fixtures</a> - upcoming fixtures
                with 1X2, Over/Under 2.5, BTTS, and expected goals.
              </span>
            </li>
            <li className="flex gap-2.5">
              <i aria-hidden="true" className="mt-[0.6em] block h-1.5 w-1.5 shrink-0 bg-faint" />
              <span>
                <a href="/api/v1" className={LINK}>/api/v1</a> - the index, including the
                single-match endpoint.
              </span>
            </li>
          </ul>
          <p>
            Use it for your own dashboards or embeds. Same honesty contract applies: these are
            calibrated probabilities, not betting advice.
          </p>
        </Section>

        <Section title="Follow along">
          <p>
            Daily prediction digests land on our Telegram channel:{' '}
            <a href="https://telegram.me/pitchOddsPredictions" className={LINK} rel="noopener">
              t.me/pitchOddsPredictions
            </a>
            . Same numbers as the site.
          </p>
        </Section>
        <Section title="Questions people ask">
          <dl className="grid gap-5">
            {FAQ.map(([q, a]) => (
              <div key={q}>
                <dt className="font-semibold text-ink">{q}</dt>
                <dd className="mt-1">{a}</dd>
              </div>
            ))}
          </dl>
        </Section>
      </div>

      {/* Full-bleed band: the record. */}
      <Reveal className="anim-wipe mt-14 bg-hero text-on-hero">
        <div className="wrap py-10 lg:py-14">
          <Label className="text-on-hero!">The record</Label>
          <h2 className="t-display-md anim-lines mt-2">
            <span>
              <span style={{ '--i': 1 } as React.CSSProperties}>Every result</span>
            </span>
            <span>
              <span style={{ '--i': 2 } as React.CSSProperties}>scored in public</span>
            </span>
          </h2>
          <p className="t-body-lg mt-3 max-w-[52ch] text-on-hero/80">
            A hit and a miss carry the same weight. Check the record before you lean on a number.
          </p>
          <div className="mt-6 flex flex-wrap gap-2">
            <Button href="/results" variant="ink" arrow>
              See the results
            </Button>
            <Button href="/calibration" variant="ghost" className="border-on-hero/40! text-on-hero!">
              Calibration
            </Button>
          </div>
        </div>
      </Reveal>

      {/* Owner's call (2026-07-13, informed of the provider's attribution clause): no provider
          branding on the site. Mitigation on the roadmap: migrate fixtures/results to the
          odds-api.io feed we already consume, removing the dependency entirely. */}
      <p className="wrap mt-10 text-[12.5px] text-mut">
        PitchOdds is for information and entertainment. It is not betting advice. Built on public
        football data sources.
      </p>
    </div>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Reveal>
      <section className="mt-12 max-w-[70ch]">
        <h2 className="t-display-sm border-t border-bd pt-5">{title}</h2>
        <div className="mt-3 space-y-3 leading-relaxed text-mut">{children}</div>
      </section>
    </Reveal>
  )
}
