import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { supabaseAuth } from '@/lib/supabaseAuth'
import { activateFromTransaction } from '@/lib/billing'
import BillingActions from '@/components/BillingActions'
import TierComparison from '@/components/TierComparison'
import DigestToggle from '@/components/DigestToggle'
import ProPassButton from '@/components/ProPassButton'
import DeleteAccount from '@/components/DeleteAccount'

export const metadata: Metadata = { title: 'Account', robots: { index: false, follow: false } }
export const dynamic = 'force-dynamic'

// Member home: plan status, subscribe/renew, promo redemption, referral link. Reads use the
// caller's session (RLS: own rows only); mutations go through the billing routes.
export default async function AccountPage({
  searchParams,
}: {
  searchParams: Promise<{ transaction_id?: string; status?: string }>
}) {
  const supabase = await supabaseAuth()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  // Checkout redirect fallback: activate instantly on return (verified against the Flutterwave
  // API — same trust bar as the webhook, which still covers renewals and closed-tab cases).
  const sp = await searchParams
  if (sp.transaction_id && sp.status === 'successful') {
    try {
      await activateFromTransaction(sp.transaction_id)
    } catch {
      /* webhook will catch up */
    }
    redirect('/account')
  }

  const [{ data: profile }, { data: sub }, { data: plan }] = await Promise.all([
    supabase
      .from('profiles')
      .select('role, referral_code, email_digest, pro_passes, pro_pass_until')
      .eq('id', user.id)
      .single(),
    supabase
      .from('subscriptions')
      .select('status, current_period_end')
      .eq('profile_id', user.id)
      .eq('plan_id', 'pro')
      .maybeSingle(),
    supabase.from('plans').select('name, price_ngn, perks').eq('id', 'pro').single(),
  ])

  // Entitlement checks need the real clock (this is a server component; no re-render purity
  // concern — the page is force-dynamic).
  // eslint-disable-next-line react-hooks/purity
  const now = Date.now()
  const activeSub =
    (sub?.status === 'active' || sub?.status === 'trialing') &&
    (!sub?.current_period_end || new Date(sub.current_period_end).getTime() > now)
  // Admins are Pro everywhere (is_pro() covers them) — the account page must agree, not upsell.
  const isAdmin = profile?.role === 'admin'
  const active = activeSub || isAdmin
  const until = sub?.current_period_end?.slice(0, 10)
  const passActive =
    !!profile?.pro_pass_until && new Date(profile.pro_pass_until).getTime() > now
  const passes = profile?.pro_passes ?? 0

  return (
    <div className="mx-auto max-w-xl px-4 pb-20 pt-12">
      <h1 className="font-display text-[30px] font-extrabold tracking-tight">Account</h1>
      <p className="mt-1 text-[14px] text-mut">{user.email}{profile?.role === 'admin' ? ' · admin' : ''}</p>

      <div className="mt-6 rounded-2xl border border-bd bg-surface px-5 py-4">
        <div className="flex items-baseline justify-between">
          <b className="font-display text-lg">{plan?.name ?? 'PitchOdds Pro'}</b>
          <span className="text-[14px] text-mut">₦{(plan?.price_ngn ?? 0).toLocaleString('en-NG')}/month</span>
        </div>
        <ul className="mt-2 ml-4 list-disc space-y-1 text-[13px] text-mut">
          {((plan?.perks as string[]) ?? []).map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
        <p className="mt-3 text-[14px]">
          {isAdmin ? (
            <span className="text-home">Pro included with your admin account ✓</span>
          ) : active ? (
            <span className="text-home">Pro is active{until ? ` until ${until}` : ''} ✓</span>
          ) : passActive ? (
            <span className="text-home">
              Pro pass active until {new Date(profile!.pro_pass_until!).toLocaleString()} ✓
            </span>
          ) : (
            <span className="text-mut">You&apos;re on the free tier.</span>
          )}
        </p>
        {!active && !passActive && passes > 0 && (
          <div className="mt-3">
            <ProPassButton passes={passes} />
            <p className="mt-1.5 text-[12px] text-mut">
              Each pass unlocks the full Pro desk — today&apos;s slips, The Banker, live
              probabilities, the whole scoreline board — for 24 hours. No card needed.
            </p>
          </div>
        )}
        {!isAdmin && <BillingActions active={activeSub} />}
        {active && (
          <a
            href="/api/telegram/join"
            className="mt-3 inline-block rounded-full border border-bd bg-bg px-4 py-2 text-[13px] font-semibold transition hover:border-home"
          >
            Join the members-only Telegram →
          </a>
        )}
      </div>

      <div className="mt-6 rounded-2xl border border-bd bg-surface px-5 py-4">
        <b className="font-display">Your referral link</b>
        <p className="mt-1 break-all text-[13px] text-mut">
          {process.env.NEXT_PUBLIC_SITE_URL ?? 'https://pitchodds.app'}/?ref=
          {profile?.referral_code}
        </p>
        <p className="mt-2 text-[12px] text-mut">
          Every friend who goes Pro earns you a 10% commission of their payment — tracked on your ledger.
        </p>
      </div>

      <div className="mt-6 rounded-2xl border border-bd bg-surface px-5 py-4">
        <b className="font-display">Emails</b>
        <p className="mt-1 text-[13px] text-mut">
          One email each Monday: last week&apos;s record (misses included), slip results, and the
          week ahead&apos;s most confident calls.
        </p>
        <div className="mt-3">
          <DigestToggle initial={profile?.email_digest ?? true} />
        </div>
      </div>

      <DeleteAccount />

      {!active && <TierComparison />}
    </div>
  )
}
