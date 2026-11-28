import { ImageResponse } from 'next/og'
import { OG, ogFonts } from '@/lib/ogBrand'

// Site-wide share card: any PitchOdds URL pasted into WhatsApp/Telegram/X/Slack renders this
// branded 1200x630 image unless a deeper route provides its own (e.g. /mix/[set]).
export const size = { width: 1200, height: 630 }
export const contentType = 'image/png'
export const runtime = 'nodejs'
export const alt = 'PitchOdds - football predictions, rated and scored'

// A 40-tick bar, 26 filled: the brand's signature mark.
const TICKS = Array.from({ length: 40 }, (_, i) => i < 26)

export default async function Image() {
  return new ImageResponse(
    (
      <div
        style={{
          height: '100%',
          width: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          background: OG.page,
          color: OG.ink,
          padding: 64,
          fontFamily: 'Archivo',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', fontFamily: 'Teko', fontSize: 64, lineHeight: 1 }}>
            <span>PITCH</span>
            <span style={{ color: OG.signal }}>ODDS</span>
          </div>
          <div style={{ display: 'flex', fontSize: 22, letterSpacing: 3, color: OG.mut }}>PITCHODDS.APP</div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <div style={{ display: 'flex', fontFamily: 'Teko', fontSize: 112, lineHeight: 0.92, whiteSpace: 'nowrap' }}>
            EVERY MATCH, RATED.
          </div>
          <div style={{ display: 'flex', fontFamily: 'Teko', fontSize: 112, lineHeight: 0.92, whiteSpace: 'nowrap', color: OG.signal }}>
            EVERY RESULT, SCORED.
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
          <div style={{ display: 'flex', gap: 8, height: 34 }}>
            {TICKS.map((on, i) => (
              <div
                key={i}
                style={{ width: 12, height: 34, borderRadius: 3, background: on ? OG.ink : OG.sunken }}
              />
            ))}
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 22, color: OG.mut }}>
            <div style={{ display: 'flex' }}>Predictions checked against bookmaker prices</div>
            <div style={{ display: 'flex' }}>Statistics and information - never betting advice. 18+</div>
          </div>
        </div>
      </div>
    ),
    { ...size, fonts: await ogFonts() }
  )
}
