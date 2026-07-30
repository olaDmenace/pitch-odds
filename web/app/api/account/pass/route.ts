import { NextResponse } from 'next/server'
import { supabaseAuth } from '@/lib/supabaseAuth'

// Redeem one free Pro pass (24h of Pro) for the signed-in user. The SECURITY DEFINER
// function owns all the rules: no passes left / pass already running are refusals, not errors.
export const dynamic = 'force-dynamic'

export async function POST() {
  const db = await supabaseAuth()
  const {
    data: { user },
  } = await db.auth.getUser()
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  const { data, error } = await db.rpc('redeem_pro_pass')
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json(data)
}
