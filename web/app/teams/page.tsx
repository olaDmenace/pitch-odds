import { pageMeta } from '@/lib/seo'
import type { Metadata } from 'next'
import { getTeams } from '@/lib/queries'
import TeamSearch, { type TeamItem } from '@/components/TeamSearch'
import Label from '@/components/ui/Label'

export const revalidate = 86400

export const metadata: Metadata = pageMeta({
  title: 'Teams: predictions and record for every club',
  description:
    'Find any team to see its upcoming fixtures with win, draw and goals probabilities, its recent form, and how our predictions for it have actually done.',
  path: '/teams',
})

export default async function TeamsPage() {
  const teams = await getTeams()
  const list: TeamItem[] = [...teams.values()]
    .map((t) => ({ id: t.id, name: t.name, short: t.short_name, crest: t.crest_url }))
    .sort((a, b) => a.name.localeCompare(b.name))

  return (
    <div className="wrap pb-16 pt-8 lg:pt-12">
      <Label>Directory · {list.length} teams</Label>
      <h1 className="t-display-lg anim-lines mt-2">
        <span>
          <span>Teams</span>
        </span>
      </h1>
      <p className="t-body-lg mt-3 max-w-[58ch] text-mut">
        Find any team to see its upcoming fixtures with our numbers, and how our picks for them
        have actually done.
      </p>
      <TeamSearch teams={list} />
    </div>
  )
}
