'use client'

import { useState } from 'react'
import { supabaseBrowser } from '@/lib/supabaseBrowser'

// Magic-link sign-in. Stage 1 this gates /admin only; membership arrives in stage 2.
export default function LoginPage() {
  const [email, setEmail] = useState('')
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle')

  const send = async (e: React.FormEvent) => {
    e.preventDefault()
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
    setState(error ? 'error' : 'sent')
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
            disabled={state === 'sending'}
            className="rounded-xl border border-home bg-home px-4 py-2.5 text-[15px] font-semibold text-on-home transition disabled:opacity-60"
          >
            {state === 'sending' ? 'Sending…' : 'Email me a sign-in link'}
          </button>
          {state === 'error' && (
            <p className="text-[13px] text-away-ink">Couldn&apos;t send the link — try again.</p>
          )}
        </form>
      )}
    </div>
  )
}
