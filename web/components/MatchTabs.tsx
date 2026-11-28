'use client'

import { useState, type ReactNode } from 'react'
import Label from './ui/Label'
import Segmented from './ui/Segmented'

type Tab = 'Head-to-head' | 'Scorelines' | 'Form' | 'The model'

// Short segment labels so four equal segments fit a 390px screen; the panel keeps the full name.
const OPTIONS: readonly (readonly [Tab, string])[] = [
  ['Head-to-head', 'H2H'],
  ['Scorelines', 'Scores'],
  ['Form', 'Form'],
  ['The model', 'Model'],
]

const slug = (t: Tab) => t.toLowerCase().replace(/[^a-z]+/g, '-')

export default function MatchTabs({ panels }: { panels: Record<Tab, ReactNode> }) {
  const [active, setActive] = useState<Tab>('Head-to-head')

  return (
    <div>
      <Label>Match details</Label>
      {/* Padding keeps the focus ring inside the scroll container on very narrow screens. */}
      <div className="no-scrollbar -mx-1 mt-1.5 overflow-x-auto p-1">
        <Segmented value={active} options={OPTIONS} onChange={setActive} />
      </div>
      {/* Re-keyed on the active segment so the incoming panel rises in. */}
      <section key={active} id={`panel-${slug(active)}`} aria-label={active} className="anim-rise pt-5">
        {panels[active]}
      </section>
    </div>
  )
}
