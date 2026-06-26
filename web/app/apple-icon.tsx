import { ImageResponse } from 'next/og'

// iOS home-screen icon: the same 1X2 ProbBar mark as the favicon, rendered to PNG (Apple icons
// must be raster). Generated at build time, no external tooling.
export const size = { width: 180, height: 180 }
export const contentType = 'image/png'

export default function AppleIcon() {
  const bar = (height: number, background: string) => ({
    width: 32,
    height,
    background,
    borderRadius: 9,
  })
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          background: '#0f0f0e',
          display: 'flex',
          alignItems: 'flex-end',
          justifyContent: 'center',
          gap: 16,
          padding: '0 0 46px',
        }}
      >
        <div style={bar(58, '#ff5a4d')} />
        <div style={bar(86, '#4f86ff')} />
        <div style={bar(118, '#c6f135')} />
      </div>
    ),
    { ...size },
  )
}
