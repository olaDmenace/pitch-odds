'use client'

import { useCallback, useEffect, useState } from 'react'

// Audience: who is actually visiting — country, city, device, browser, OS, referrer,
// campaign, top pages. First-party data from our own page_views sink; no third-party
// analytics anywhere. Feeds the weekly keep/kill channel ritual in docs/GTM.md §8.

type Split = { k: string; n: number }
type Data = {
  days: number
  views: number
  sessions: number
  app: { ios: number; android: number; linked: number; newInRange: number }
  newAccounts: number
  countries: Split[]
  cities: Split[]
  devices: Split[]
  browsers: Split[]
  oses: Split[]
  referrers: Split[]
  campaigns: Split[]
  paths: Split[]
}

const RANGES = [7, 30, 90] as const

// "NG" -> 🇳🇬 (regional-indicator pair). Falls back to the raw code for odd values.
function flag(cc: string): string {
  if (!/^[A-Za-z]{2}$/.test(cc)) return cc
  return String.fromCodePoint(...[...cc.toUpperCase()].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65))
}

const COUNTRY_NAMES: Intl.DisplayNames | null =
  typeof Intl !== 'undefined' && 'DisplayNames' in Intl
    ? new Intl.DisplayNames(['en'], { type: 'region' })
    : null

function countryLabel(cc: string): string {
  try {
    return `${flag(cc)}  ${COUNTRY_NAMES?.of(cc.toUpperCase()) ?? cc}`
  } catch {
    return cc
  }
}

export default function Audience() {
  const [days, setDays] = useState<number>(30)
  const [data, setData] = useState<Data | null>(null)
  const [failed, setFailed] = useState(false)

  const load = useCallback(async (d: number) => {
    try {
      const res = await fetch(`/api/admin/audience?days=${d}`)
      if (!res.ok) throw new Error()
      const json = await res.json()
      setData(json)
      setFailed(false)
    } catch {
      setFailed(true)
    }
  }, [])

  useEffect(() => {
    // setState fires after the fetch resolves, not synchronously — the rule can't see
    // through the async boundary (same pattern as AdminMembers).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load(days)
  }, [days, load])

  return (
    <div className="mx-auto grid max-w-3xl gap-4 px-4 pb-16 pt-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-extrabold">Audience</h2>
          <p className="mt-0.5 text-[13px] text-mut">
            First-party only — our own beacon, Vercel geo headers, no third-party trackers.
          </p>
        </div>
        <div className="flex gap-1.5">
          {RANGES.map((d) => (
            <button
              key={d}
              onClick={() => setDays(d)}
              className={`whitespace-nowrap rounded-full border px-3 py-1 text-[12.5px] font-semibold transition ${
                days === d ? 'border-home bg-home/10 text-home' : 'border-bd bg-surface text-mut'
              }`}
            >
              {d}d
            </button>
          ))}
        </div>
      </div>

      {failed && (
        <p className="text-[13px] text-mut">Couldn&apos;t load audience data — try again.</p>
      )}
      {!data && !failed && <p className="text-[13px] text-mut">Loading…</p>}

      {data && (
        <>
          <div className="grid grid-cols-3 gap-3">
            <Stat label="Page views" value={data.views} />
            <Stat label="Visits" value={data.sessions} />
            <Stat label="Countries" value={data.countries.length} />
          </div>

          <div className="rounded-2xl border border-bd bg-surface px-4 py-4">
            <div className="flex items-baseline justify-between gap-3">
              <b className="font-display text-[15px]">The app</b>
              <span className="text-[11.5px] text-mut">
                from push registrations — the app itself runs no analytics, as declared to Apple
              </span>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <MiniStat label="🍎 iOS devices" value={data.app.ios} />
              <MiniStat label="🤖 Android devices" value={data.app.android} />
              <MiniStat label="Signed-in devices" value={data.app.linked} />
              <MiniStat label={`New in ${data.days}d`} value={data.app.newInRange} />
            </div>
            <p className="mt-3 border-t border-bd pt-2.5 text-[12px] text-mut">
              {data.newAccounts.toLocaleString()} account{data.newAccounts === 1 ? '' : 's'}{' '}
              created in the last {data.days} days (web + app combined).
            </p>
          </div>

          {data.views === 0 ? (
            <p className="text-[13px] leading-relaxed text-mut">
              No enriched views in this range yet — audience data starts accruing from the
              moment this shipped. Give it a day of traffic.
            </p>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              <SplitCard title="Countries" rows={data.countries} label={countryLabel} />
              <SplitCard title="Cities" rows={data.cities} />
              <SplitCard title="Devices" rows={data.devices} />
              <SplitCard title="Operating systems" rows={data.oses} />
              <SplitCard title="Browsers" rows={data.browsers} />
              <SplitCard
                title="Referrers"
                rows={data.referrers}
                empty="All direct so far — no external referrers in range."
              />
              <SplitCard
                title="Campaigns (UTM)"
                rows={data.campaigns}
                empty="No tagged links in range — add ?utm_source=… to shared links."
              />
              <SplitCard title="Top pages" rows={data.paths} />
            </div>
          )}
        </>
      )}
    </div>
  )
}

function MiniStat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border border-bd bg-bg px-3 py-2">
      <div className="font-display text-lg font-extrabold tabular-nums">
        {value.toLocaleString()}
      </div>
      <div className="text-[11.5px] text-mut">{label}</div>
    </div>
  )
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-2xl border border-bd bg-surface px-4 py-3">
      <div className="font-display text-2xl font-extrabold tabular-nums">
        {value.toLocaleString()}
      </div>
      <div className="text-[12px] uppercase tracking-wider text-mut">{label}</div>
    </div>
  )
}

function SplitCard({
  title,
  rows,
  label,
  empty,
}: {
  title: string
  rows: Split[]
  label?: (k: string) => string
  empty?: string
}) {
  const max = rows[0]?.n ?? 0
  const total = rows.reduce((a, r) => a + r.n, 0)
  return (
    <div className="rounded-2xl border border-bd bg-surface px-4 py-4">
      <b className="font-display text-[15px]">{title}</b>
      {rows.length === 0 ? (
        <p className="mt-2 text-[13px] text-mut">{empty ?? 'Nothing in range.'}</p>
      ) : (
        <div className="mt-3 grid gap-2">
          {rows.map((r) => (
            <div key={r.k} className="grid gap-1">
              <div className="flex items-baseline justify-between gap-3 text-[13px]">
                <span className="min-w-0 truncate">{label ? label(r.k) : r.k}</span>
                <span className="shrink-0 tabular-nums text-mut">
                  {r.n.toLocaleString()}
                  <span className="ml-1.5 text-[11px]">
                    {total > 0 ? `${Math.round((r.n / total) * 100)}%` : ''}
                  </span>
                </span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-bg">
                <div
                  className="h-full rounded-full bg-home/70"
                  style={{ width: `${max > 0 ? Math.max(3, (r.n / max) * 100) : 0}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
