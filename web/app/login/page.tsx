'use client'

import { useEffect, useState } from 'react'
import { supabaseBrowser } from '@/lib/supabaseBrowser'

// Supabase rate-limits OTP sends per address (60s by default, answering 429
// `over_email_send_rate_limit`). Mirrors mobile/app/(tabs)/account.tsx — telling someone to
// "try again" when the server has told us exactly how long to wait is a needless dead end.
function rateLimitSeconds(error: unknown): number | null {
  const e = (error ?? {}) as { status?: number; code?: string; message?: string }
  const msg = e.message ?? ''
  const isRateLimit =
    e.status === 429 || e.code === 'over_email_send_rate_limit' || /only request this after/i.test(msg)
  if (!isRateLimit) return null
  const m = msg.match(/after (\d+)\s*second/i)
  return m ? Number(m[1]) : 60
}

// Magic-link sign-in. Stage 1 this gates /admin only; membership arrives in stage 2.
export default function LoginPage() {
  const [email, setEmail] = useState('')
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle')
  const [cooldown, setCooldown] = useState(0)

  useEffect(() => {
    if (cooldown <= 0) return
    const t = setTimeout(() => setCooldown((c) => Math.max(0, c - 1)), 1000)
    return () => clearTimeout(t)
  }, [cooldown])

  const send = async (e: React.FormEvent) => {
    e.preventDefault()
    if (cooldown > 0) return
    setState('sending')
    const ref = document.cookie.match(/(?:^|; )po_ref=([a-z0-9]{4,16})/i)?.[1]
    const { error } = await supabaseBrowser().auth.signInWithOtp({
      email,
      options: {
        emailRedirectTo: `${location.origin}/auth/callback`,
        // Referral attribution: read by the signup trigger; ignored for existing accounts.
        data: ref ? { referred_by_code: ref } : undefined,
      },
    })
    if (!error) {
      setState('sent')
      return
    }
    const wait = rateLimitSeconds(error)
    if (wait !== null) setCooldown(wait)
    setState('error')
  }

  return (
    <div className="mx-auto max-w-md px-4 pb-20 pt-16">
      <h1 className="font-display text-[30px] font-extrabold tracking-tight">Sign in</h1>
      <p className="mt-1.5 text-[14px] text-mut">
        We&apos;ll email you a one-tap sign-in link. No passwords.
      </p>
      {state === 'sent' ? (
        <p className="mt-6 rounded-xl border border-home/40 bg-home/10 px-4 py-3 text-[14px]">
          Check your inbox — the link signs you straight in.
        </p>
      ) : (
        <form onSubmit={send} className="mt-6 flex flex-col gap-3">
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            className="rounded-xl border border-bd bg-surface px-4 py-2.5 text-[15px] outline-none focus:border-home/60"
          />
          <button
            disabled={state === 'sending' || cooldown > 0}
            className="rounded-xl border border-home bg-home px-4 py-2.5 text-[15px] font-semibold text-on-home transition disabled:opacity-60"
          >
            {state === 'sending'
              ? 'Sending…'
              : cooldown > 0
                ? `Try again in ${cooldown}s`
                : 'Email me a sign-in link'}
          </button>
          {state === 'error' && (
            <p className="text-[13px] text-away-ink">
              {cooldown > 0
                ? `Too many requests for this address. You can ask for another link in ${cooldown}s.`
                : 'Couldn’t send the link just now — check your connection and try again.'}
            </p>
          )}
        </form>
      )}
    </div>
  )
}
