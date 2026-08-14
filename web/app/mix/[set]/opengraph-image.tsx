import { ImageResponse } from 'next/og'
import { getFixturesByIds } from '@/lib/queries'
import { parseSet } from '@/lib/mix'

export const size = { width: 1200, height: 630 }
export const contentType = 'image/png'
export const runtime = 'nodejs'
// A mix set is immutable (the ids ARE the URL), so its card never changes — cache it hard.
// Satori PNG rendering is the most CPU-expensive thing this app does, and every WhatsApp/
// Telegram unfurl and crawler hit was re-rendering it from scratch.
export const revalidate = 604800
export const alt = 'PitchOdds · The Mix'

const BG = '#0f0f0e'
const INK = '#f4f4ef'
const LIME = '#c6f135'
const MUT = '#9a9a93'

export default async function Image({ params }: { params: Promise<{ set: string }> }) {
  const { set } = await params
  const fixtures = await getFixturesByIds(parseSet(set))
  const head = fixtures.slice(0, 6)
  const more = fixtures.length - head.length

  return new ImageResponse(
    (
      <div
        style={{
          height: '100%',
          width: '100%',
          display: 'flex',
          flexDirection: 'column',
          background: BG,
          color: INK,
          padding: 64,
          fontFamily: 'sans-serif',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 12 }}>
          {/* Satori requires explicit display:flex on any element with multiple children. */}
          <div style={{ display: 'flex', fontSize: 44, fontWeight: 800 }}>
            <span>Pitch</span>
            <span style={{ color: LIME }}>Odds</span>
          </div>
          <div style={{ fontSize: 28, color: MUT }}>· The Mix</div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14, marginTop: 36, flex: 1 }}>
          {head.map((f) => (
            <div key={f.id} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 30 }}>
              {/* Single text node per div — Satori treats each interpolation/literal as a child. */}
              <div style={{ color: INK }}>{`${f.home} v ${f.away}`}</div>
              <div style={{ color: LIME, fontWeight: 700 }}>{`${f.leanName} ${Math.round(f.leanP * 100)}%`}</div>
            </div>
          ))}
          {more > 0 && <div style={{ fontSize: 26, color: MUT }}>{`+${more} more on pitchodds`}</div>}
          {head.length === 0 && (
            <div style={{ fontSize: 30, color: MUT }}>Calibrated football probabilities</div>
          )}
        </div>
        <div style={{ fontSize: 22, color: MUT }}>Calibrated probabilities · not betting advice</div>
      </div>
    ),
    size
  )
}
