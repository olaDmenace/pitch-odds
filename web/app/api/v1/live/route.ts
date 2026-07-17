import { NextResponse } from 'next/server'
import { supabase } from '@/lib/supabase'

// Public live scoreboard: matches currently in play with the running score. Cached a minute —
// the live tick job writes every ~10 minutes, so this is as fresh as the data gets. Live model
// probabilities are NOT here: they're a Pro perk served per-match under the user's session.
export const revalidate = 60

// The live tick writes every ~10 min while matches play; a row this old is a leftover from
// a tick that never saw full time (cron skipped) — never show it as "live".
const STALE_MS = 45 * 60_000

export async function GET() {
  const db = supabase()
  const { data: states } = await db
    .from('live_state')
    .select('match_id, status, minute_est, home_goals, away_goals, updated_at')
    .in('status', ['IN_PLAY', 'PAUSED'])
    .limit(50)
  const now = Date.now()
  let live = (states ?? []).filter((s) => now - new Date(s.updated_at).getTime() < STALE_MS)
  if (live.length === 0) return NextResponse.json({ live: [] })

  const ids = live.map((s) => s.match_id)
  const { data: matches } = await db
    .from('matches')
    .select('id, home_team_id, away_team_id, status')
    .in('id', ids)
  // Belt and braces: the matches table is authoritative — a FINISHED match is never live.
  const finished = new Set((matches ?? []).filter((m) => m.status === 'FINISHED').map((m) => m.id))
  live = live.filter((s) => !finished.has(s.match_id))
  if (live.length === 0) return NextResponse.json({ live: [] })
  const teamIds = [...new Set((matches ?? []).flatMap((m) => [m.home_team_id, m.away_team_id]))]
  const { data: teams } = await db.from('teams').select('id, name, short_name').in('id', teamIds)
  const nm = new Map((teams ?? []).map((t) => [t.id, t.short_name ?? t.name]))
  const byId = new Map((matches ?? []).map((m) => [m.id, m]))

  return NextResponse.json({
    live: live.map((s) => {
      const m = byId.get(s.match_id)
      return {
        id: s.match_id,
        home: nm.get(m?.home_team_id ?? -1) ?? '?',
        away: nm.get(m?.away_team_id ?? -1) ?? '?',
        homeGoals: s.home_goals,
        awayGoals: s.away_goals,
        minute: s.minute_est,
        status: s.status,
      }
    }),
  })
}
