'use client'

import { useEffect } from 'react'
import { track } from '@vercel/analytics'

export default function SharedMixView({ count }: { count: number }) {
  // Fire once on the client after mount — never during SSR (where the client `track` is a no-op).
  useEffect(() => {
    track('mix_open_shared', { size: count })
  }, [count])
  return null
}
