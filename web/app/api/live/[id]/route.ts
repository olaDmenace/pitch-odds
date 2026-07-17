import { NextResponse } from 'next/server'
import { supabaseAuth } from '@/lib/supabaseAuth'

// Per-match live view under the caller's session: live_state is public, live_probs is RLS'd
// to Pro members — free users simply get probs: null, no branching needed here.
export const dynamic = 'force-dynamic'

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const matchId = Number(id)
  if (!Number.isFinite(matchId)) {
    return NextResponse.json({ state: null, probs: null }, { status: 400 })
  }
  const db = await supabaseAuth()
  const [{ data: state }, { data: probs }] = await Promise.all([
    db
      .from('live_state')
      .select('status, minute_est, home_goals, away_goals, updated_at')
      .eq('match_id', matchId)
      .maybeSingle(),
    db
      .from('live_probs')
      .select('p_home, p_draw, p_away, updated_at')
      .eq('match_id', matchId)
      .maybeSingle(),
  ])
  // A "live" row the tick hasn't touched in 45 min is a leftover from a skipped final tick —
  // report it as not-live rather than showing a match frozen mid-play.
  const staleLive =
    state &&
    (state.status === 'IN_PLAY' || state.status === 'PAUSED') &&
    Date.now() - new Date(state.updated_at).getTime() > 45 * 60_000
  return NextResponse.json(
    { state: staleLive ? null : state, probs: staleLive ? null : probs },
    { headers: { 'cache-control': 'no-store' } }
  )
}
