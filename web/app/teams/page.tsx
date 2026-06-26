import type { Metadata } from 'next'
import { getTeams } from '@/lib/queries'
import TeamSearch, { type TeamItem } from '@/components/TeamSearch'

export const revalidate = 86400

export const metadata: Metadata = {
  title: 'Teams',
  description:
    'Find any team to see its upcoming fixtures with calibrated probabilities and how our calls for them have actually done.',
}

export default async function TeamsPage() {
  const teams = await getTeams()
  const list: TeamItem[] = [...teams.values()]
    .map((t) => ({ id: t.id, name: t.name, short: t.short_name, crest: t.crest_url }))
    .sort((a, b) => a.name.localeCompare(b.name))

  return (
    <div className="mx-auto max-w-3xl px-4 pb-20 pt-11">
      <div className="text-xs uppercase tracking-[0.18em] text-mut">Directory</div>
      <h1 className="mt-2 font-display text-[34px] font-extrabold tracking-tight">Teams</h1>
      <p className="mt-1.5 max-w-[60ch] text-[15px] leading-relaxed text-mut">
        Find any team to see its upcoming fixtures with our calibrated probabilities, and how our
        calls for them have actually done.
      </p>
      <TeamSearch teams={list} />
    </div>
  )
}
