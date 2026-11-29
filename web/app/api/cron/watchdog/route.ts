import { NextResponse } from 'next/server'
import { supabaseService } from '@/lib/supabaseService'
import { sendEmail, templates } from '@/lib/emails'
import { assess, decide, signatureOf, type AlertState } from '@/lib/health'
import { readHealthFacts } from '@/lib/healthFacts'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

// Outage watchdog. Vercel calls this every hour (web/vercel.json) with
// `Authorization: Bearer $CRON_SECRET`. It runs on Vercel on purpose: the two things it
// watches, the database and the GitHub jobs, are exactly the things that went dark for ten
// weeks in 2026, so the watcher must not depend on either.
//
// Who gets the email: ALERT_EMAIL (comma-separated) if set, plus every admin profile while
// the database is readable. Set ALERT_EMAIL: with the database down there is no other way
// to know who to tell.
//
// Repeat control: the last alert is kept in ops_state (migration 0040), so an unchanged
// problem is re-sent every 12 hours, not every hour, and a recovery sends one all-clear.
// With the database down that table is unreachable, so alerts go out on fixed six-hourly
// slots instead (see lib/health.ts).
const STATE_KEY = 'watchdog'

async function adminEmails(): Promise<string[]> {
  try {
    const db = supabaseService()
    const { data } = await db.from('profiles').select('id').eq('role', 'admin').limit(10)
    const out: string[] = []
    for (const p of data ?? []) {
      const { data: u } = await db.auth.admin.getUserById(p.id as string)
      if (u.user?.email) out.push(u.user.email)
    }
    return out
  } catch {
    return []
  }
}

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  }

  const now = new Date()
  const facts = await readHealthFacts(now)
  const problems = assess(facts, now)

  let state: AlertState = null
  if (facts.dbReachable) {
    try {
      const { data } = await supabaseService().from('ops_state').select('value').eq('key', STATE_KEY).maybeSingle()
      state = (data?.value as AlertState) ?? null
    } catch {
      state = null // no state table yet: alert rather than stay silent
    }
  }

  const decision = decide(problems, state, now)
  let sentTo = 0
  if (decision !== 'none') {
    const fixed = (process.env.ALERT_EMAIL ?? '').split(',').map((s) => s.trim()).filter(Boolean)
    const to = [...new Set([...fixed, ...(facts.dbReachable ? await adminEmails() : [])])]
    const tpl =
      decision === 'recovered'
        ? templates.ops_recovered(now.toISOString())
        : templates.ops_alert(problems.map((p) => p.detail), now.toISOString())
    for (const addr of to) await sendEmail(addr, tpl)
    sentTo = to.length

    if (facts.dbReachable) {
      try {
        const db = supabaseService()
        if (decision === 'recovered') await db.from('ops_state').delete().eq('key', STATE_KEY)
        else
          await db.from('ops_state').upsert({
            key: STATE_KEY,
            value: { signature: signatureOf(problems), alertedAt: now.toISOString() },
            updated_at: now.toISOString(),
          })
      } catch {
        /* state is best-effort: worst case is a repeated email */
      }
    }
  }

  // Logged so a missed alert can be traced in Vercel's function logs.
  console.log('watchdog', JSON.stringify({ problems: problems.map((p) => p.code), decision, sentTo }))
  return NextResponse.json({ ok: problems.length === 0, problems, decision, sentTo })
}
