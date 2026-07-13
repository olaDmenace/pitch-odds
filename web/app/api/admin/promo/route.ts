import { NextResponse } from 'next/server'
import { supabaseAuth } from '@/lib/supabaseAuth'
import { supabaseService } from '@/lib/supabaseService'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// Admin-only: mint a promo code granting free Pro days.
export async function POST(request: Request) {
  const supabase = await supabaseAuth()
  const { data: admin } = await supabase.rpc('is_admin')
  if (admin !== true) return NextResponse.json({ error: 'admin only' }, { status: 403 })

  const body = (await request.json().catch(() => ({}))) as {
    code?: string
    free_days?: number
    max_redemptions?: number | null
    expires_at?: string | null
  }
  const code = (body.code ?? '').trim().toUpperCase()
  if (!/^[A-Z0-9]{3,24}$/.test(code)) {
    return NextResponse.json({ error: 'code: 3-24 letters/digits' }, { status: 400 })
  }
  if (!Number.isInteger(body.free_days) || body.free_days! < 1 || body.free_days! > 365) {
    return NextResponse.json({ error: 'free_days: 1-365' }, { status: 400 })
  }
  const { error } = await supabaseService().from('promo_codes').insert({
    code,
    free_days: body.free_days,
    max_redemptions: body.max_redemptions ?? null,
    expires_at: body.expires_at ?? null,
  })
  if (error) return NextResponse.json({ error: 'code already exists' }, { status: 400 })
  return NextResponse.json({ ok: true, code })
}
