'use client'

import { useEffect, useState } from 'react'
import { supabaseBrowser } from '@/lib/supabaseBrowser'
import Block from '@/components/ui/Block'
import Button from '@/components/ui/Button'
import Chip from '@/components/ui/Chip'
import Label from '@/components/ui/Label'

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
    <div className="wrap pb-16 pt-8 lg:pt-12">
      <Label>Members</Label>
      <h1 className="t-display-lg anim-lines mt-2">
        <span>
          <span>Sign in</span>
        </span>
      </h1>

      <div className="mt-6 grid items-start gap-3 lg:grid-cols-12 lg:gap-6">
        <div className="anim-rise lg:col-span-6" style={{ '--delay': '60ms' } as React.CSSProperties}>
          {state === 'sent' ? (
            <Block role="status">
              <Chip variant="hit">Link sent</Chip>
              <p className="t-body-lg mt-3">Check your inbox - the link signs you straight in.</p>
            </Block>
          ) : (
            <Block as="form" onSubmit={send} className="flex flex-col gap-3">
              <p className="text-mut">We’ll email you a one-tap sign-in link. No passwords.</p>
              <label htmlFor="login-email" className="t-label mt-1">
                Email address
              </label>
              <input
                id="login-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="h-12 w-full rounded-sm border border-bd bg-surface px-4 text-[16px] text-ink outline-none placeholder:text-mut focus:border-ink"
              />
              <Button
                type="submit"
                variant="signal"
                full
                arrow={state !== 'sending' && cooldown === 0}
                disabled={state === 'sending' || cooldown > 0}
                className="disabled:bg-sunken disabled:text-faint"
              >
                {state === 'sending'
                  ? 'Sending…'
                  : cooldown > 0
                    ? `Try again in ${cooldown}s`
                    : 'Email me a sign-in link'}
              </Button>
              {state === 'error' && (
                <p role="alert" className="border-l-[3px] border-signal pl-3 text-[13.5px] text-signal-ink">
                  {cooldown > 0
                    ? `Too many requests for this address. You can ask for another link in ${cooldown}s.`
                    : 'Couldn’t send the link just now - check your connection and try again.'}
                </p>
              )}
            </Block>
          )}
        </div>

        {/* What an account gets you: the inverse block, with the three free passes as tokens. */}
        <Block
          tone="inv"
          radius="lg"
          className="anim-scale lg:col-span-6"
        >
          <Label>New here</Label>
          <p className="t-display-sm mt-2">3 free Pro passes on signup</p>
          <div role="img" aria-label="Three free Pro passes" className="mt-4 flex gap-2">
            {[0, 1, 2].map((i) => (
              <span
                key={i}
                aria-hidden="true"
                className="anim-pop grid h-10 w-10 place-items-center rounded-full bg-hero pt-[0.14em] font-display text-[18px] font-semibold leading-none text-on-hero"
                style={{ '--delay': `${260 + i * 60}ms` } as React.CSSProperties}
              >
                24H
              </span>
            ))}
          </div>
          <p className="mt-4 max-w-[46ch] text-[14px] leading-relaxed text-inv-mut">
            Each pass is 24 hours of the full Pro desk. No card needed. Statistics and
            information, never betting advice. 18+.
          </p>
        </Block>
      </div>
    </div>
  )
}
