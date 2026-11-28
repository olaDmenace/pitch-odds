import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { supabaseAuth } from '@/lib/supabaseAuth'
import UsageStats from '@/components/UsageStats'
import Audience from '@/components/Audience'
import AdminControls from '@/components/AdminControls'
import AdminReferrals from '@/components/AdminReferrals'
import AdminMembers from '@/components/AdminMembers'
import PipelineHealth from '@/components/PipelineHealth'
import ScorelineMonitor from '@/components/ScorelineMonitor'
import AdminTabs from '@/components/AdminTabs'
import SignOut from '@/components/SignOut'

export const metadata: Metadata = {
  title: 'Admin',
  robots: { index: false, follow: false },
}

// Stage-1 admin shell: role-gated home for the usage stats (moved from the unlinked /stats)
// and, next, pipeline health + member management. RLS enforces the same boundary at the data
// layer; this gate is the UX. Dynamic: reads the caller's session cookie.
export const dynamic = 'force-dynamic'

export default async function AdminPage() {
  const supabase = await supabaseAuth()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: profile } = await supabase
    .from('profiles')
    .select('role, referral_code')
    .eq('id', user.id)
    .single()
  if (profile?.role !== 'admin') redirect('/login')
  const { data: plan } = await supabase.from('plans').select('price_ngn').eq('id', 'pro').single()

  return (
    <div>
      <div className="mx-auto max-w-3xl px-4 pt-8">
        <div className="flex items-baseline justify-between rounded-xl border border-bd bg-surface px-4 py-2.5 text-[13px]">
          <span>
            <b className="t-btn text-[16px]">Admin</b> · signed in as {user.email}
          </span>
          <span className="flex items-center gap-3 text-mut">referral code: {profile?.referral_code ?? '-'} <SignOut /></span>
        </div>
      </div>
      <AdminTabs
        labels={['Members', 'Referrals', 'Pipeline', 'Scorelines', 'Traffic', 'Audience', 'Settings']}
      >
        <AdminMembers />
        <AdminReferrals />
        <PipelineHealth />
        <ScorelineMonitor />
        <UsageStats />
        <Audience />
        <AdminControls currentPrice={plan?.price_ngn ?? 20000} />
      </AdminTabs>
    </div>
  )
}
