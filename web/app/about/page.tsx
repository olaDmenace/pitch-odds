import type { Metadata } from 'next'
import Link from 'next/link'

export const revalidate = 86400

export const metadata: Metadata = {
  title: 'How it works',
  description:
    'Our honesty contract: calibrated pre-match probabilities with shown reasoning and a public track record. We do not claim to beat bookmakers.',
}

export default function AboutPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 pb-20 pt-11">
      <div className="text-xs uppercase tracking-[0.18em] text-mut">The honesty contract</div>
      <h1 className="mt-2 font-display text-[34px] font-extrabold tracking-tight">How it works</h1>
      <p className="mt-1.5 max-w-[62ch] text-[15px] leading-relaxed text-mut">
        PitchOdds shows calibrated probabilities for upcoming football matches — who wins, whether
        there are over/under 2.5 goals, and whether both teams score — with the reasoning behind each
        number and a public record of how we&apos;ve done. The value here is{' '}
        <span className="text-ink">shown reasoning and an honest track record</span>, not a claim to
        beat the bookmakers.
      </p>

      <Section title="What “success” means">
        <p>
          Success is <b className="text-ink">calibration, not profit</b>. When we say a result is 55%
          likely, it should happen about 55% of the time across many such predictions. We don&apos;t
          publish a betting return, because beating bookmaker prices is{' '}
          <span className="text-ink">not</span> what we&apos;re claiming to do.
        </p>
        <p>
          We measure ourselves with the Ranked Probability Score (RPS) on the match result — the
          standard football metric, lower is better — plus Brier score and log-loss on each market,
          and reliability diagrams. All of it is public on the{' '}
          <Link href="/results" className="text-home">Results</Link> and{' '}
          <Link href="/calibration" className="text-home">Calibration</Link> pages, and it updates as
          fixtures resolve.
        </p>
      </Section>

      <Section title="How the numbers are made">
        <p>
          One statistical model per competition — a time-decayed{' '}
          <b className="text-ink">Dixon–Coles</b> model. It learns each team&apos;s attacking and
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
          <b className="text-ink">expected goals (xG)</b> — a measure of chance quality, not just the
          goals that happened to go in — blending xG with actual goals only where a pre-registered
          test showed it genuinely improves accuracy. Everywhere else the model runs on goals alone.
        </p>
      </Section>

      <Section title="Cup competitions and neutral venues">
        <p>
          Tournaments like the <b className="text-ink">World Cup</b> and the{' '}
          <b className="text-ink">Euros</b> are the model&apos;s hardest case. A team plays only a
          couple of group games — far too few to judge its strength from results alone — and matches
          are at neutral venues, so there is no home advantage to apply.
        </p>
        <p>
          For these we do two things: we drop the home-advantage term entirely, and we anchor each
          national side to an external strength rating (<span className="text-ink">World Football
          Elo</span>) so an elite squad isn&apos;t mistaken for a minnow on the basis of two matches.
          Even so, these are our least-certain numbers, and we mark them{' '}
          <span className="text-ink">low confidence</span> rather than dress them up.
        </p>
      </Section>

      <Section title="Where the words come from">
        <p>
          The short explanation on each match is written by a language model — but it only{' '}
          <i>describes</i> numbers the statistical model already computed. The language model never
          invents a probability. If it quotes a figure, that figure came from the Dixon–Coles grid.
        </p>
      </Section>

      <Section title="What we don’t do">
        <ul className="ml-4 list-disc space-y-1.5">
          <li>We don&apos;t claim to beat bookmaker odds, and we publish no ROI or tips.</li>
          <li>We don&apos;t predict live, in-play, or settled matches — these are pre-match only.</li>
          <li>
            We don&apos;t hide our misses. The track record counts every published prediction,
            including the ones that were wrong.
          </li>
        </ul>
      </Section>

      <Section title="Honest about the method">
        <p>
          The track record is built without cheating on time: a prediction is always scored against
          the result using only what was known <i>before</i> kickoff, and the backtest fits on the
          past and predicts the next round, rolling forward and never peeking at the future.
        </p>
        <p>
          We expect to clearly beat naive baselines (long-run base rates, “always home win”) and to
          land <i>near</i> the market — not above it. That&apos;s the honest ceiling for a public
          model with free data, and we&apos;d rather say so than oversell.
        </p>
      </Section>

      <Section title="Open data">
        <p>
          Everything here is public, so the numbers are too. A read-only JSON API serves the same
          calibrated probabilities you see on the site — no key, no sign-up:
        </p>
        <ul className="ml-4 list-disc space-y-1.5">
          <li>
            <a href="/api/v1/fixtures" className="text-home">/api/v1/fixtures</a> — upcoming fixtures
            with 1X2, Over/Under 2.5, BTTS, and expected goals.
          </li>
          <li>
            <a href="/api/v1" className="text-home">/api/v1</a> — the index, including the
            single-match endpoint.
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
          <a href="https://telegram.me/pitchOddsPredictions" className="text-home" rel="noopener">
            t.me/pitchOddsPredictions
          </a>
          . Same honest numbers as the site — calibrated probabilities, never tips.
        </p>
      </Section>

      {/* Data-provider attribution is required by the provider's terms ("include a disclaimer
          'Data provided by football-data.org' in a visible section") — do not remove while we
          consume their API. De-branding fully means switching data providers first. */}
      <p className="mt-10 text-[13px] text-mut">
        PitchOdds is for information and entertainment. It is not betting advice. Data provided by
        football-data.org.
      </p>
    </div>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-9">
      <h2 className="font-display text-lg font-bold">{title}</h2>
      <div className="mt-2 max-w-[62ch] space-y-3 text-[15px] leading-relaxed text-mut">{children}</div>
    </section>
  )
}
