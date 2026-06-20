'use client'

import { useState } from 'react'

export default function ThemeToggle({ initial }: { initial: 'dark' | 'light' }) {
  const [theme, setTheme] = useState<'dark' | 'light'>(initial)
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
      className="flex items-center gap-2 rounded-full border border-bd bg-surface px-3.5 py-1.5 text-[13px]"
    >
      <span>{theme === 'dark' ? '☾' : '☀'}</span>
      <span>{theme === 'dark' ? 'Dark' : 'Light'}</span>
    </button>
  )
}
