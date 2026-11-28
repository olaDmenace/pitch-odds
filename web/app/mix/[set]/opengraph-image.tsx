import { ImageResponse } from 'next/og'
import { getFixturesByIds } from '@/lib/queries'
import { parseSet } from '@/lib/mix'
import { OG, ogFonts } from '@/lib/ogBrand'

export const size = { width: 1200, height: 630 }
export const contentType = 'image/png'
export const runtime = 'nodejs'
// A mix set is immutable (the ids ARE the URL), so its card never changes - cache it hard.
// Satori PNG rendering is the most CPU-expensive thing this app does, and every WhatsApp/
// Telegram unfurl and crawler hit was re-rendering it from scratch.
export const revalidate = 604800
export const alt = 'PitchOdds · The Mix'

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
          background: OG.page,
          color: OG.ink,
          padding: 56,
          fontFamily: 'Archivo',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          {/* Satori requires explicit display:flex on any element with multiple children. */}
          <div style={{ display: 'flex', fontFamily: 'Teko', fontSize: 56, lineHeight: 1 }}>
            <span>PITCH</span>
            <span style={{ color: OG.signal }}>ODDS</span>
          </div>
          <div
            style={{
              display: 'flex',
              fontFamily: 'Teko',
              fontSize: 40,
              lineHeight: 1,
              background: OG.ink,
              color: OG.page,
              padding: '10px 20px 4px',
              borderRadius: 12,
            }}
          >
            THE MIX
          </div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 30, flex: 1 }}>
          {head.map((f) => (
            <div
              key={f.id}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                background: OG.bg,
                borderRadius: 14,
                padding: '10px 22px',
                fontSize: 28,
              }}
            >
              {/* Single text node per div - Satori treats each interpolation/literal as a child. */}
              <div style={{ display: 'flex' }}>{`${f.home} v ${f.away}`}</div>
              <div style={{ display: 'flex', fontFamily: 'Teko', fontSize: 40, lineHeight: 1, paddingTop: 6 }}>
                {`${f.leanName.toUpperCase()} ${Math.round(f.leanP * 100)}%`}
              </div>
            </div>
          ))}
          {more > 0 && (
            <div style={{ display: 'flex', fontSize: 24, color: OG.mut }}>{`+${more} more on pitchodds.app`}</div>
          )}
          {head.length === 0 && (
            <div style={{ display: 'flex', fontFamily: 'Teko', fontSize: 96, lineHeight: 0.9 }}>
              BUILD YOUR OWN SLIP
            </div>
          )}
        </div>
        <div style={{ display: 'flex', fontSize: 22, color: OG.mut }}>
          Model probabilities checked against bookmaker prices · not betting advice · 18+
        </div>
      </div>
    ),
    { ...size, fonts: await ogFonts() }
  )
}
