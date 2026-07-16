import { NextResponse } from 'next/server'
import { supabaseAuth } from '@/lib/supabaseAuth'
import { supabaseService } from '@/lib/supabaseService'

// Toggle the weekly email digest for the signed-in user only.
export const dynamic = 'force-dynamic'

export async function POST(req: Request) {
  const db = await supabaseAuth()
  const {
    data: { user },
  } = await db.auth.getUser()
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  const { enabled } = (await req.json()) as { enabled?: boolean }
  if (typeof enabled !== 'boolean') {
    return NextResponse.json({ error: 'bad request' }, { status: 400 })
  }
  const { error } = await supabaseService()
    .from('profiles')
    .update({ email_digest: enabled })
    .eq('id', user.id)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true })
}
