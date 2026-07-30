'use client'

import { useCallback, useEffect, useState } from 'react'

type Member = {
  id: string
  email: string | null
  role: string
  joined: string | null
  plan: string | null
  status: string | null
  until: string | null
}
type Finance = { members: number; activePro: number; estMonthlyNgn: number; passes: number }

type Tier = 'all' | 'pro' | 'free' | 'admin'
const PAGE_SIZE = 15

const isLive = (m: Member) =>
  (m.status === 'active' || m.status === 'trialing') &&
  (!m.until || new Date(m.until) >= new Date(new Date().toDateString()))

// Admin: every member with their subscription state, manual grant/revoke, and the money
// summary. All mutations go through the admin-guarded API route (service role stays server-side).
export default function AdminMembers() {
  const [members, setMembers] = useState<Member[] | null>(null)
  const [finance, setFinance] = useState<Finance | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const [tier, setTier] = useState<Tier>('all')
  const [page, setPage] = useState(1)

  const load = useCallback(async () => {
    const res = await fetch('/api/admin/members')
    if (!res.ok) return
    const j = await res.json()
    setMembers(j.members)
    setFinance(j.finance)
  }, [])
  useEffect(() => {
    // setState fires after the fetch resolves, not synchronously — the rule can't see
    // through the async boundary.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load()
  }, [load])

  const act = async (profileId: string, action: 'grant' | 'revoke') => {
    if (action === 'revoke' && !confirm('Revoke this member’s Pro access?')) return
    setBusy(profileId)
    await fetch('/api/admin/members', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ profileId, action, days: 32 }),
    })
    await load()
    setBusy(null)
  }

  return (
    <div className="mx-auto max-w-3xl px-4 pt-8">
      <div className="rounded-2xl border border-bd bg-surface px-5 py-5">
        <h2 className="font-display text-lg font-extrabold">Members &amp; finances</h2>
        {finance && (
          <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <Stat label="Members" value={String(finance.members)} />
            <Stat label="Active Pro" value={String(finance.activePro)} />
            <Stat label="Est. monthly" value={`₦${finance.estMonthlyNgn.toLocaleString('en-NG')}`} />
            <Stat label="Passes live" value={String(finance.passes)} />
          </div>
        )}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <input
            value={q}
            onChange={(e) => {
              setQ(e.target.value)
              setPage(1)
            }}
            placeholder="Search email or id…"
            className="min-w-[200px] flex-1 rounded-lg border border-bd bg-bg px-3 py-1.5 text-[13px] outline-none transition focus:border-home"
          />
          <div className="inline-flex overflow-hidden rounded-lg border border-bd">
            {(['all', 'pro', 'free', 'admin'] as Tier[]).map((t, i) => (
              <button
                key={t}
                aria-pressed={tier === t}
                onClick={() => {
                  setTier(t)
                  setPage(1)
                }}
                className={`whitespace-nowrap px-2.5 py-1 text-[12px] capitalize transition ${i > 0 ? 'border-l border-bd' : ''} ${
                  tier === t ? 'bg-home font-semibold text-on-home' : 'bg-surface text-mut hover:text-ink'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </div>
        {members === null ? (
          <p className="mt-4 text-[13px] text-mut">Loading members…</p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-[13px]">
              <thead>
                <tr className="text-left text-[11px] uppercase tracking-wider text-mut">
                  <th className="py-1.5 pr-3 font-normal">Email</th>
                  <th className="py-1.5 pr-3 font-normal">Plan</th>
                  <th className="py-1.5 pr-3 font-normal">Until</th>
                  <th className="py-1.5 font-normal">Actions</th>
                </tr>
              </thead>
              <tbody>
                {pageRows(members, q, tier, page).map((m) => {
                  const live = isLive(m)
                  return (
                    <tr key={m.id} className="border-t border-bd">
                      <td className="max-w-[220px] truncate py-2 pr-3">
                        {m.email ?? m.id.slice(0, 8)}
                        {m.role === 'admin' && <span className="ml-1.5 text-[10px] uppercase text-home">admin</span>}
                      </td>
                      <td className="py-2 pr-3">
                        {live && m.plan ? (
                          <span className="text-home">{m.plan}</span>
                        ) : (
                          <span className="text-mut">{m.status ?? 'free'}</span>
                        )}
                      </td>
                      <td className="py-2 pr-3 text-mut">{live ? (m.until ?? '—') : '—'}</td>
                      <td className="py-2">
                        <span className="flex gap-2">
                          <button
                            onClick={() => act(m.id, 'grant')}
                            disabled={busy === m.id}
                            className="rounded-full border border-home px-2.5 py-1 text-[11px] font-semibold text-home transition hover:bg-home hover:text-black disabled:opacity-50"
                          >
                            {live ? '+32d' : 'Grant Pro'}
                          </button>
                          {live && m.role !== 'admin' && (
                            <button
                              onClick={() => act(m.id, 'revoke')}
                              disabled={busy === m.id}
                              className="rounded-full border border-away/60 px-2.5 py-1 text-[11px] font-semibold text-away-ink transition hover:bg-away/10 disabled:opacity-50"
                            >
                              Revoke
                            </button>
                          )}
                        </span>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            <Pager
              total={filterMembers(members, q, tier).length}
              page={page}
              onGo={setPage}
            />
          </div>
        )}
        <p className="mt-3 text-[11px] text-mut">
          Grants are 32-day comps recorded as admin-comp transactions; the nightly reconciliation
          leaves them alone. Referral commissions are in the ledger below.
        </p>
      </div>
    </div>
  )
}

function filterMembers(members: Member[], q: string, tier: Tier): Member[] {
  const needle = q.trim().toLowerCase()
  return members.filter((m) => {
    if (needle && !(m.email ?? '').toLowerCase().includes(needle) && !m.id.startsWith(needle)) {
      return false
    }
    if (tier === 'admin') return m.role === 'admin'
    if (tier === 'pro') return isLive(m) || m.role === 'admin'
    if (tier === 'free') return !isLive(m) && m.role !== 'admin'
    return true
  })
}

function pageRows(members: Member[], q: string, tier: Tier, page: number): Member[] {
  return filterMembers(members, q, tier).slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)
}

function Pager({ total, page, onGo }: { total: number; page: number; onGo: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  if (pages <= 1) {
    return <p className="mt-2 text-[11px] text-mut">{total} member{total === 1 ? '' : 's'}</p>
  }
  return (
    <div className="mt-3 flex items-center justify-between text-[12px]">
      <span className="text-mut">
        {total} member{total === 1 ? '' : 's'} · page {page} of {pages}
      </span>
      <span className="flex gap-1.5">
        <button
          onClick={() => onGo(page - 1)}
          disabled={page <= 1}
          className="rounded-lg border border-bd bg-bg px-2.5 py-1 transition enabled:hover:text-ink disabled:opacity-40"
        >
          Prev
        </button>
        <button
          onClick={() => onGo(page + 1)}
          disabled={page >= pages}
          className="rounded-lg border border-bd bg-bg px-2.5 py-1 transition enabled:hover:text-ink disabled:opacity-40"
        >
          Next
        </button>
      </span>
    </div>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-bd bg-bg px-3 py-2.5">
      <div className="font-display text-lg font-extrabold">{value}</div>
      <div className="text-[10px] uppercase tracking-wider text-mut">{label}</div>
    </div>
  )
}
