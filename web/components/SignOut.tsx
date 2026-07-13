'use client'

import { supabaseBrowser } from '@/lib/supabaseBrowser'

export default function SignOut() {
  return (
    <button
      onClick={async () => {
        await supabaseBrowser().auth.signOut()
        location.href = '/login'
      }}
      className="rounded-full border border-bd bg-surface px-3 py-1 text-[12px] text-mut transition hover:text-ink"
    >
      Sign out
    </button>
  )
}
