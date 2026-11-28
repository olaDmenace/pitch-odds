'use client'

import { useState } from 'react'

// Matchday is the light theme, Floodlit the dark one (a night game under the lights).
type Theme = 'matchday' | 'floodlit'

// The inline script in the layout sets data-theme before paint (cookie first, then the system
// preference). Read it lazily here so the toggle matches; SSR falls back to Matchday.
function initialTheme(): Theme {
  if (typeof document !== 'undefined') {
    const t = document.documentElement.dataset.theme
    if (t === 'matchday' || t === 'floodlit') return t
  }
  return 'matchday'
}

export default function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>(initialTheme)

  function flip() {
    const next: Theme = theme === 'floodlit' ? 'matchday' : 'floodlit'
    const root = document.documentElement
    // Colours cross-fade only for the length of the switch, then the class comes off so
    // nothing else on the page inherits a colour transition.
    root.classList.add('theme-switching')
    window.setTimeout(() => root.classList.remove('theme-switching'), 520)
    setTheme(next)
    root.dataset.theme = next
    document.cookie = `theme=${next};path=/;max-age=31536000;samesite=lax`
  }

  const nextName = theme === 'floodlit' ? 'Matchday (light)' : 'Floodlit (dark)'
  return (
    <button
      type="button"
      onClick={flip}
      aria-label={`Switch to the ${nextName} theme`}
      title={`Switch to ${nextName}`}
      suppressHydrationWarning
      className="press grid h-9 w-9 shrink-0 place-items-center rounded-sm border border-bd text-ink hover:border-ink"
    >
      {/* A floodlight: lamp head on a mast. Lit beams show in Floodlit. */}
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="7" y="3" width="10" height="6" rx="1.5" fill={theme === 'floodlit' ? 'currentColor' : 'none'} suppressHydrationWarning />
        <path d="M12 9v12M9 21h6" />
        <path d="M4 12l2.5-1.5M20 12l-2.5-1.5" opacity={theme === 'floodlit' ? 1 : 0.35} suppressHydrationWarning />
      </svg>
    </button>
  )
}
