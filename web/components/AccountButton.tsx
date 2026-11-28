'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { supabaseBrowser } from '@/lib/supabaseBrowser'
import { buttonClass } from './ui/Button'

// The navbar's session-aware pill. Client-side on purpose: the TopBar renders inside every
// ISR-cached page, so reading the session cookie server-side here would force the whole site
// dynamic. SSR paints the signed-out default; the label corrects itself right after hydration.
//
// signed out -> "Go Pro"  ·  signed in, free -> "Go Pro" (account page manages everything)
// signed in, Pro/admin -> "Account" (no selling to people who already bought)
export default function AccountButton() {
  const [label, setLabel] = useState<'Go Pro' | 'Account'>('Go Pro')

  useEffect(() => {
    let stop = false
    const db = supabaseBrowser()
    db.auth.getUser().then(async ({ data: { user } }) => {
      if (!user || stop) return
      const { data } = await db.rpc('is_pro')
      if (!stop && data === true) setLabel('Account')
    })
    return () => {
      stop = true
    }
  }, [])

  return (
    <Link
      href="/account"
      className={buttonClass(label === 'Go Pro' ? 'hero' : 'ghost', 'sm')}
    >
      {label}
    </Link>
  )
}
