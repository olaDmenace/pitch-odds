import { NextResponse } from 'next/server'
import { supabaseAuth } from '@/lib/supabaseAuth'

// Account deletion, initiated by the account holder (App Review 5.1.1(v)). The DB function
// owns the order of operations; this route only proves the session and calls it.
export const dynamic = 'force-dynamic'

export async function POST() {
  const db = await supabaseAuth()
  const {
    data: { user },
  } = await db.auth.getUser()
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  const { error } = await db.rpc('delete_own_account')
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  await db.auth.signOut()
  return NextResponse.json({ ok: true })
}
