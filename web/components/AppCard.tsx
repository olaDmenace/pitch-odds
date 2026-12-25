import Label from '@/components/ui/Label'
import { buttonClass } from '@/components/ui/Button'
import { PLAY_STORE_URL } from '@/lib/seo'

// The Android app, as a card in the home page rail. Words only: no store badge artwork.
export default function AppCard() {
  return (
    <section
      aria-label="PitchOdds for Android"
      className="anim-rise rounded-md bg-bg p-4 sm:p-5"
      style={{ '--delay': '240ms' } as React.CSSProperties}
    >
      <Label>The app</Label>
      <div className="t-display-sm mt-2 text-[24px]!">PitchOdds for Android</div>
      <p className="mt-1 text-[13.5px] leading-relaxed text-mut">
        Every rated match, live scores and the public record on your phone. Free on Google Play.
      </p>
      <a href={PLAY_STORE_URL} rel="noopener" className={`${buttonClass('primary', 'sm')} mt-3`}>
        Get it on Google Play
        <span className="arrow" aria-hidden="true">
          &rarr;
        </span>
      </a>
    </section>
  )
}
