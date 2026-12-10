'use client'

import { useEffect, useState } from 'react'
import { supabaseBrowser } from './supabaseBrowser'

// Client-side Pro check for components that live inside statically rendered pages, where the
// server cannot read the session. `null` while unknown, so a member is never shown the free
// view for a moment and then corrected. A visitor with no session cookie is known to be free
// without a network call. The database function is_pro() stays the single source of truth.
export function usePro(): boolean | null {
  const [pro, setPro] = useState<boolean | null>(null)
  useEffect(() => {
    let stop = false
    if (!document.cookie.includes('sb-')) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setPro(false)
      return
    }
    const db = supabaseBrowser()
    db.auth
      .getUser()
      .then(async ({ data: { user } }) => {
        if (!user) return false
        const { data } = await db.rpc('is_pro')
        return data === true
      })
      .catch(() => false)
      .then((v) => {
        if (!stop) setPro(v)
      })
    return () => {
      stop = true
    }
  }, [])
  return pro
}
