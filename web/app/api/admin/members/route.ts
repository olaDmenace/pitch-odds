import { NextResponse } from 'next/server'
import { supabaseAuth } from '@/lib/supabaseAuth'
import { supabaseService } from '@/lib/supabaseService'

// Admin member management: list every member with their subscription state (GET) and
// grant/revoke Pro manually (POST). Guarded twice — the session must belong to an admin
// profile before the service client is ever created.
export const dynamic = 'force-dynamic'

async function requireAdmin(): Promise<boolean> {
  const db = await supabaseAuth()
  const {
    data: { user },
  } = await db.auth.getUser()
  if (!user) return false
  const { data: p } = await db.from('profiles').select('role').eq('id', user.id).single()
  return p?.role === 'admin'
}

type Sub = { profile_id: string; plan_id: string; status: string; current_period_end: string | null }

const isLive = (s: Sub) =>
  (s.status === 'active' || s.status === 'trialing') &&
  (!s.current_period_end || new Date(s.current_period_end).getTime() > Date.now())

export async function GET() {
  if (!(await requireAdmin())) return NextResponse.json({ error: 'forbidden' }, { status: 403 })
  const svc = supabaseService()
  const [{ data: profiles }, { data: subs }, { data: plans }] = await Promise.all([
    svc
      .from('profiles')
      .select('id, email, role, created_at')
      .order('created_at', { ascending: false })
      .limit(500),
    svc.from('subscriptions').select('profile_id, plan_id, status, current_period_end'),
    svc.from('plans').select('id, price_ngn'),
  ])
  const bySub = new Map<string, Sub[]>()
  for (const s of (subs ?? []) as Sub[]) {
    const list = bySub.get(s.profile_id) ?? []
    list.push(s)
    bySub.set(s.profile_id, list)
  }
  const members = (profiles ?? []).map((p) => {
    const list = bySub.get(p.id) ?? []
    const live = list.find(isLive)
    return {
      id: p.id,
      email: p.email,
      role: p.role,
      joined: p.created_at?.slice(0, 10) ?? null,
      plan: live?.plan_id ?? null,
      status: live?.status ?? list[0]?.status ?? null,
      until: live?.current_period_end?.slice(0, 10) ?? null,
    }
  })
  const price = new Map((plans ?? []).map((p) => [p.id, p.price_ngn as number]))
  const liveSubs = ((subs ?? []) as Sub[]).filter(isLive)
  const monthly = liveSubs.filter((s) => s.plan_id === 'pro').length
  const finance = {
    members: members.length,
    activePro: liveSubs.length,
    estMonthlyNgn: monthly * (price.get('pro') ?? 0),
    passes: liveSubs.length - monthly,
  }
  return NextResponse.json({ members, finance })
}

export async function POST(req: Request) {
  if (!(await requireAdmin())) return NextResponse.json({ error: 'forbidden' }, { status: 403 })
  const { profileId, action, days } = (await req.json()) as {
    profileId?: string
    action?: 'grant' | 'revoke'
    days?: number
  }
  if (!profileId || !action) return NextResponse.json({ error: 'bad request' }, { status: 400 })
  const svc = supabaseService()
  if (action === 'grant') {
    const period = Math.min(Math.max(days ?? 32, 1), 400)
    const end = new Date(Date.now() + period * 86_400_000).toISOString()
    const { error } = await svc.from('subscriptions').upsert(
      {
        profile_id: profileId,
        plan_id: 'pro',
        status: 'active',
        current_period_end: end,
        flw_tx_ref: `admin-comp-${new Date().toISOString().slice(0, 10)}`,
      },
      { onConflict: 'profile_id,plan_id' }
    )
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  } else {
    const { error } = await svc
      .from('subscriptions')
      .update({ status: 'cancelled', current_period_end: new Date().toISOString() })
      .eq('profile_id', profileId)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  }
  return NextResponse.json({ ok: true })
}
