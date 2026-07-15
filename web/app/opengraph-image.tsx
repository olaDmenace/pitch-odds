import { ImageResponse } from 'next/og'

// Site-wide share card: any PitchOdds URL pasted into WhatsApp/Telegram/X/Slack renders this
// branded 1200x630 image unless a deeper route provides its own (e.g. /mix/[set]).
export const size = { width: 1200, height: 630 }
export const contentType = 'image/png'
export const runtime = 'nodejs'
export const alt = 'PitchOdds — calibrated football predictions'

const BG = '#070707'
const INK = '#f4f4ef'
const LIME = '#c6f135'
const BLUE = '#4f86ff'
const RED = '#ff5a4d'
const MUT = '#9a9a93'

export default function Image() {
  return new ImageResponse(
    (
      <div
        style={{
          height: '100%',
          width: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          background: BG,
          color: INK,
          padding: 72,
          fontFamily: 'sans-serif',
        }}
      >
        {/* Brand mark: three ascending probability bars (red short, blue mid, lime tall). */}
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: 14 }}>
          <div style={{ width: 34, height: 64, background: RED, borderRadius: 10 }} />
          <div style={{ width: 34, height: 100, background: BLUE, borderRadius: 10 }} />
          <div style={{ width: 34, height: 140, background: LIME, borderRadius: 10 }} />
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div style={{ display: 'flex', fontSize: 110, fontWeight: 800, letterSpacing: -4 }}>
            <span>Pitch</span>
            <span style={{ color: LIME }}>Odds</span>
          </div>
          <div style={{ display: 'flex', fontSize: 38, color: INK }}>
            Calibrated football predictions — reasoning shown.
          </div>
          <div style={{ display: 'flex', fontSize: 30, color: MUT }}>
            Every prediction scored publicly. Misses included.
          </div>
        </div>

        {/* Signature tri-color probability bar + disclaimer. */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 26 }}>
          <div style={{ display: 'flex', width: '100%', height: 14, borderRadius: 7, overflow: 'hidden' }}>
            <div style={{ width: '46%', background: LIME }} />
            <div style={{ width: '27%', background: BLUE }} />
            <div style={{ width: '27%', background: RED }} />
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 26, color: MUT }}>
            <div>pitchodds.app</div>
            <div>Statistics &amp; information — never betting advice</div>
          </div>
        </div>
      </div>
    ),
    size
  )
}
