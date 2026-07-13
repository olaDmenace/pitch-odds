import { NextResponse } from 'next/server'
import { supabaseAuth } from '@/lib/supabaseAuth'
import { supabaseService } from '@/lib/supabaseService'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// Admin-only: update the Pro price. The Flutterwave payment plan is per-amount, so changing
// price clears flw_plan_id — the next checkout creates a fresh plan at the new amount
// (existing subscribers keep renewing on their old plan until they cancel; standard practice).
export async function POST(request: Request) {
  const supabase = await supabaseAuth()
  const { data: admin } = await supabase.rpc('is_admin')
  if (admin !== true) return NextResponse.json({ error: 'admin only' }, { status: 403 })

  const { price_ngn } = (await request.json().catch(() => ({}))) as { price_ngn?: number }
  if (!Number.isInteger(price_ngn) || price_ngn! < 500 || price_ngn! > 10_000_000) {
    return NextResponse.json({ error: 'price must be an integer between 500 and 10,000,000' }, { status: 400 })
  }
  await supabaseService()
    .from('plans')
    .update({ price_ngn, flw_plan_id: null })
    .eq('id', 'pro')
  return NextResponse.json({ ok: true })
}
