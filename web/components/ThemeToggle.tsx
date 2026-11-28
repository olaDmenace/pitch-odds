'use client'

import { useState } from 'react'

type Theme = 'paper' | 'pit'

// The inline script in the layout sets data-theme before paint (cookie first, then the system
// preference). Read it lazily here so the toggle matches; SSR falls back to Paper, the default.
function initialTheme(): Theme {
  if (typeof document !== 'undefined') {
    const t = document.documentElement.dataset.theme
    if (t === 'paper' || t === 'pit') return t
  }
  return 'paper'
}

export default function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>(initialTheme)

  function flip() {
    const next: Theme = theme === 'pit' ? 'paper' : 'pit'
    const root = document.documentElement
    // Colours cross-fade only for the length of the switch, then the class comes off so
    // nothing else on the page inherits a colour transition.
    root.classList.add('theme-switching')
    window.setTimeout(() => root.classList.remove('theme-switching'), 520)
    setTheme(next)
    root.dataset.theme = next
    document.cookie = `theme=${next};path=/;max-age=31536000;samesite=lax`
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', getComputedStyle(root).getPropertyValue('--page').trim())
  }

  return (
    <button
      type="button"
      onClick={flip}
      aria-label={`Switch to the ${theme === 'pit' ? 'Paper (light)' : 'Pit (dark)'} theme`}
      title="Switch theme"
      suppressHydrationWarning
      className="press grid h-9 w-9 shrink-0 place-items-center rounded-sm border border-bd text-ink hover:border-ink"
    >
      <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="2.2" />
        <path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor" />
      </svg>
    </button>
  )
}
