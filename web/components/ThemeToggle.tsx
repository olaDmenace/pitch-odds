'use client'

import { useState } from 'react'

// The inline script in the layout sets data-theme from the cookie before paint.
// Read it lazily here so the toggle label matches (SSR falls back to 'dark').
function initialTheme(): 'dark' | 'light' {
  if (typeof document !== 'undefined') {
    const t = document.documentElement.dataset.theme
    if (t === 'light' || t === 'dark') return t
  }
  return 'dark'
}

export default function ThemeToggle() {
  const [theme, setTheme] = useState<'dark' | 'light'>(initialTheme)

  function flip() {
    const next = theme === 'dark' ? 'light' : 'dark'
    setTheme(next)
    document.documentElement.dataset.theme = next
    document.cookie = `theme=${next};path=/;max-age=31536000;samesite=lax`
  }

  return (
    <button
      onClick={flip}
      aria-label="Toggle colour theme"
      suppressHydrationWarning
      className="flex shrink-0 items-center gap-2 rounded-full border border-bd bg-surface px-3 py-1.5 text-[13px] sm:px-3.5"
    >
      <span suppressHydrationWarning>{theme === 'dark' ? '☾' : '☀'}</span>
      <span className="hidden sm:inline" suppressHydrationWarning>{theme === 'dark' ? 'Dark' : 'Light'}</span>
    </button>
  )
}
