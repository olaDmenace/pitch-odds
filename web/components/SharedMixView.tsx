'use client'

import { useState } from 'react'
import { track } from '@vercel/analytics'

export default function SharedMixView({ count }: { count: number }) {
  // Lazy initialiser fires exactly once on mount (no setState-in-effect).
  useState(() => {
    track('mix_open_shared', { size: count })
    return null
  })
  return null
}
