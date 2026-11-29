import { ImageResponse } from 'next/og'
import { getCompetitions, getMatchOnly, getMatchWithPrediction, getTeams } from '@/lib/queries'
import { OG, ogFonts } from '@/lib/ogBrand'
import { matchDay } from '@/lib/seo'

// The card a match link unfurls into on WhatsApp, Telegram, X, Slack and iMessage: the two
// teams and the three published probabilities, so the preview itself answers "who wins?".
export const size = { width: 1200, height: 630 }
export const contentType = 'image/png'
export const runtime = 'nodejs'
// Rendering a PNG is the most CPU-expensive thing this app does; numbers change at most a few
// times a day, so one render serves every unfurl for six hours.
export const revalidate = 21600
export const alt = 'PitchOdds match prediction: win, draw and win probabilities'

const pc = (p: number) => `${Math.round(p * 100)}%`
// Teko is narrow, but two long club names still have to share one 1,088px line.
const nameSize = (home: string, away: string) => {
  const n = home.length + away.length
  return n <= 18 ? 108 : n <= 24 ? 88 : n <= 32 ? 70 : 56
}

export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const row = await getMatchWithPrediction(Number(id))
  const m = row?.match ?? (await getMatchOnly(Number(id)))
  const [teams, comps] = await Promise.all([getTeams(), getCompetitions()])
  const name = (tid: number | null | undefined) => {
    const t = teams.get(tid ?? -1)
    return (t?.short_name ?? t?.name ?? 'TBC').toUpperCase()
  }
  const home = name(m?.home_team_id)
  const away = name(m?.away_team_id)
  const p = row?.pred ?? null
  const finished = m?.status === 'FINISHED' && m.home_goals != null && m.away_goals != null
  const middle = finished ? `${m.home_goals}-${m.away_goals}` : 'V'
  const context = m
    ? `${(comps.get(m.competition_id)?.name ?? 'Football').toUpperCase()}  ·  ${matchDay(m.utc_date).toUpperCase()}`
    : 'PITCHODDS.APP'
  const cells: [string, number][] = p
    ? [
        [home, p.p_home],
        ['DRAW', p.p_draw],
        [away, p.p_away],
      ]
    : []
  const top = Math.max(...cells.map(([, v]) => v), 0)
  const fs = nameSize(home, away)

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
          padding: 56,
          fontFamily: 'Archivo',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', fontFamily: 'Teko', fontSize: 56, lineHeight: 1 }}>
            <span>PITCH</span>
            <span style={{ color: OG.signal }}>ODDS</span>
          </div>
          <div style={{ display: 'flex', fontSize: 22, letterSpacing: 2, color: OG.mut }}>{context}</div>
        </div>

        <div style={{ display: 'flex', alignItems: 'baseline', fontFamily: 'Teko', fontSize: fs, lineHeight: 1 }}>
          <div style={{ display: 'flex' }}>{home}</div>
          <div style={{ display: 'flex', color: finished ? OG.signal : OG.faint, margin: '0 22px' }}>{middle}</div>
          <div style={{ display: 'flex' }}>{away}</div>
        </div>

        {cells.length > 0 ? (
          <div style={{ display: 'flex', gap: 14 }}>
            {cells.map(([label, v]) => {
              const pick = v === top
              return (
                <div
                  key={label}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    flex: 1,
                    background: pick ? OG.ink : OG.bg,
                    color: pick ? OG.page : OG.ink,
                    borderRadius: 18,
                    padding: '20px 26px 12px',
                  }}
                >
                  <div style={{ display: 'flex', fontSize: 22, letterSpacing: 2, color: pick ? OG.sunken : OG.mut }}>
                    {label.length > 16 ? `${label.slice(0, 15)}…` : label}
                  </div>
                  <div style={{ display: 'flex', fontFamily: 'Teko', fontSize: 120, lineHeight: 1, marginTop: 6 }}>
                    {pc(v)}
                  </div>
                </div>
              )
            })}
          </div>
        ) : (
          <div style={{ display: 'flex', fontFamily: 'Teko', fontSize: 72, lineHeight: 1, color: OG.mut }}>
            {m ? 'RESULT, FORM AND HEAD-TO-HEAD' : 'EVERY MATCH, RATED.'}
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 22, color: OG.mut }}>
          <div style={{ display: 'flex' }}>
            {finished ? 'Pre-match prediction, scored in public' : 'Pre-match prediction · every result scored in public'}
          </div>
          <div style={{ display: 'flex' }}>Not betting advice · 18+</div>
        </div>
      </div>
    ),
    { ...size, fonts: await ogFonts() }
  )
}
