'use client'

import { useState } from 'react'

// Small team crest (club logo / national-team badge) with a graceful fallback to the initials
// when the crest is missing or fails to load. Plain <img> on purpose: crests are tiny external
// images where the next/image optimizer (an extra server hop + remote-pattern config) isn't worth
// it. onError requires a client component.
export default function TeamLogo({
  src,
  name,
  size = 20,
}: {
  src: string | null
  name: string
  size?: number
}) {
  const [failed, setFailed] = useState(false)
  const box = { width: size, height: size }

  if (!src || failed) {
    return (
      <span
        aria-hidden
        style={box}
        className="inline-grid shrink-0 place-items-center rounded-full bg-surface text-[9px] font-bold text-mut"
      >
        {name.slice(0, 3).toUpperCase()}
      </span>
    )
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element -- intentional: tiny external crest, no optimizer
    <img
      src={src}
      alt=""
      width={size}
      height={size}
      loading="lazy"
      onError={() => setFailed(true)}
      style={box}
      className="inline-block shrink-0 rounded-sm object-contain"
    />
  )
}
