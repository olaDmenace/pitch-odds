import { NextResponse } from 'next/server'
import { supabaseAuth } from '@/lib/supabaseAuth'
import { supabaseService } from '@/lib/supabaseService'

// Audience splits for the admin dashboard: country, city, device, browser, OS, referrer,
// campaign and top pages over a date range. Same double guard as the other admin routes —
// the service client is only created after the session proves admin.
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

type Row = {
  session: string | null
  path: string | null
  country: string | null
  city: string | null
  device: string | null
  browser: string | null
  os: string | null
  referrer_host: string | null
  utm_source: string | null
  utm_campaign: string | null
}

function tally(rows: Row[], key: (r: Row) => string | null, top = 12) {
  const m = new Map<string, number>()
  for (const r of rows) {
    const k = key(r)
    if (!k) continue
    m.set(k, (m.get(k) ?? 0) + 1)
  }
  return [...m.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, top)
    .map(([k, n]) => ({ k, n }))
}

export async function GET(req: Request) {
  if (!(await requireAdmin())) return NextResponse.json({ error: 'forbidden' }, { status: 403 })
  const days = Math.min(365, Math.max(1, Number(new URL(req.url).searchParams.get('days')) || 30))
  const cutoff = new Date(Date.now() - days * 86_400_000).toISOString()

  const svc = supabaseService()
  const [{ data, error }, { data: tokens }, { count: newAccounts }] = await Promise.all([
    svc
      .from('page_views')
      .select(
        'session, path, country, city, device, browser, os, referrer_host, utm_source, utm_campaign'
      )
      .gte('ts', cutoff)
      .order('ts', { ascending: false })
      .limit(50_000),
    // The native app runs no analytics (the Apple privacy label declares none) — its story
    // is told from data we already hold under App Functionality: push device registrations.
    svc.from('push_tokens').select('platform, profile_id, created_at'),
    svc.from('profiles').select('id', { count: 'exact', head: true }).gte('created_at', cutoff),
  ])
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  const rows = (data ?? []) as Row[]
  const sessions = new Set(rows.map((r) => r.session).filter(Boolean)).size
  const toks = (tokens ?? []) as { platform: string | null; profile_id: string | null; created_at: string }[]
  const app = {
    ios: toks.filter((t) => t.platform === 'ios').length,
    android: toks.filter((t) => t.platform === 'android').length,
    linked: toks.filter((t) => t.profile_id).length,
    newInRange: toks.filter((t) => t.created_at >= cutoff).length,
  }

  return NextResponse.json({
    days,
    views: rows.length,
    sessions,
    app,
    newAccounts: newAccounts ?? 0,
    countries: tally(rows, (r) => r.country),
    cities: tally(rows, (r) => (r.city ? `${r.city}${r.country ? `, ${r.country}` : ''}` : null)),
    devices: tally(rows, (r) => r.device, 3),
    browsers: tally(rows, (r) => r.browser, 8),
    oses: tally(rows, (r) => r.os, 8),
    referrers: tally(rows, (r) => r.referrer_host),
    campaigns: tally(rows, (r) => r.utm_campaign ?? r.utm_source),
    paths: tally(rows, (r) => r.path),
  })
}
