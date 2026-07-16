import { NextResponse } from 'next/server'
import { supabaseAuth } from '@/lib/supabaseAuth'

// Members-only Telegram access: an active member (or admin) gets a SINGLE-USE invite link
// that expires in 10 minutes, minted on demand via the bot. No standing invite link exists
// anywhere, so the link can't be shared onward usefully. Needs TELEGRAM_BOT_TOKEN and
// TELEGRAM_PREMIUM_CHANNEL in the server env; degrades to /account with a flag otherwise.
export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  const home = new URL('/account', req.url)
  const db = await supabaseAuth()
  const {
    data: { user },
  } = await db.auth.getUser()
  if (!user) return NextResponse.redirect(new URL('/login', req.url))
  const { data: pro } = await db.rpc('is_pro')
  if (pro !== true) {
    home.searchParams.set('telegram', 'pro-only')
    return NextResponse.redirect(home)
  }

  const token = process.env.TELEGRAM_BOT_TOKEN?.trim()
  let chat = process.env.TELEGRAM_PREMIUM_CHANNEL?.trim()
  // Channel ids are negative (-100...); tolerate a dropped minus in the env value.
  if (chat && /^\d+$/.test(chat)) chat = `-${chat}`
  if (!token || !chat) {
    home.searchParams.set('telegram', 'unconfigured')
    return NextResponse.redirect(home)
  }

  const res = await fetch(`https://api.telegram.org/bot${token}/createChatInviteLink`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: chat,
      member_limit: 1,
      expire_date: Math.floor(Date.now() / 1000) + 600,
      name: `member-${user.id.slice(0, 8)}`,
    }),
    cache: 'no-store',
  })
  const j = await res.json().catch(() => null)
  const link: string | undefined = j?.result?.invite_link
  if (!res.ok || !link) {
    home.searchParams.set('telegram', 'failed')
    return NextResponse.redirect(home)
  }
  return NextResponse.redirect(link)
}
