import { supabaseAuth } from '@/lib/supabaseAuth'

// The payout sheet: every referred conversion (= real first payment by a referred member),
// grouped per referrer. RLS: admins read all; this renders inside the gated /admin page.
export default async function AdminReferrals() {
  const supabase = await supabaseAuth()
  const [{ data: rewards }, { data: profiles }] = await Promise.all([
    supabase
      .from('referral_rewards')
      .select('referrer_id, referee_id, amount_ngn, paid, created_at')
      .order('created_at', { ascending: false })
      .limit(500),
    supabase.from('profiles').select('id, email, referral_code'),
  ])
  const byId = new Map((profiles ?? []).map((p) => [p.id, p]))
  const totals = new Map<string, number>()
  for (const r of rewards ?? [])
    totals.set(r.referrer_id, (totals.get(r.referrer_id) ?? 0) + (r.paid ? 0 : (r.amount_ngn ?? 0)))

  return (
    <div className="mx-auto max-w-3xl px-4 pt-6">
      <h2 className="font-display text-lg font-bold">Referral conversions</h2>
      <p className="mt-1 text-[12px] text-mut">
        One row per referred member&apos;s first real payment — the payout ledger (10% commission).
        Settle marked-unpaid rows manually; totals show unpaid \u20a6 per referrer.
      </p>
      {(rewards ?? []).length === 0 ? (
        <p className="mt-3 rounded-xl border border-bd bg-surface px-4 py-3 text-[13px] text-mut">
          No referred conversions yet. Share links look like /?ref=CODE — codes are on each
          member&apos;s account page.
        </p>
      ) : (
        <div className="no-scrollbar mt-3 overflow-x-auto">
          <table className="w-full min-w-[460px] border-collapse text-[13px]">
            <thead>
              <tr className="border-b border-bd text-[11px] uppercase tracking-wider text-mut">
                <th className="py-2 text-left font-medium">Referrer</th>
                <th className="py-2 px-2 text-left font-medium">Converted member</th>
                <th className="py-2 px-2 text-right font-medium">Commission</th>
                <th className="py-2 px-2 text-right font-medium">Date</th>
                <th className="py-2 pl-2 text-right font-medium">Unpaid total</th>
              </tr>
            </thead>
            <tbody>
              {(rewards ?? []).map((r) => (
                <tr key={`${r.referrer_id}-${r.referee_id}`} className="border-b border-bd/60">
                  <td className="py-2 font-semibold">{byId.get(r.referrer_id)?.email ?? r.referrer_id}</td>
                  <td className="py-2 px-2">{byId.get(r.referee_id)?.email ?? r.referee_id}</td>
                  <td className="py-2 px-2 text-right tabular-nums">
                    \u20a6{(r.amount_ngn ?? 0).toLocaleString('en-NG')}{r.paid ? ' \u2713' : ''}
                  </td>
                  <td className="py-2 px-2 text-right tabular-nums text-mut">{String(r.created_at).slice(0, 10)}</td>
                  <td className="py-2 pl-2 text-right tabular-nums">\u20a6{(totals.get(r.referrer_id) ?? 0).toLocaleString('en-NG')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
