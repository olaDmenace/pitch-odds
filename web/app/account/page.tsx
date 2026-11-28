import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { supabaseAuth } from '@/lib/supabaseAuth'
import { activateFromTransaction } from '@/lib/billing'
import BillingActions from '@/components/BillingActions'
import TierComparison from '@/components/TierComparison'
import DigestToggle from '@/components/DigestToggle'
import ProPassButton from '@/components/ProPassButton'
import DeleteAccount from '@/components/DeleteAccount'
import Block from '@/components/ui/Block'
import { buttonClass } from '@/components/ui/Button'
import Chip from '@/components/ui/Chip'
import Label from '@/components/ui/Label'
import Numeral from '@/components/ui/Numeral'

export const metadata: Metadata = { title: 'Account', robots: { index: false, follow: false } }
export const dynamic = 'force-dynamic'

// Every account starts with this many free Pro passes; the row always shows at least three
// tokens so used ones stay visible as outlines.
const PASS_SLOTS = 3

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
  // API - same trust bar as the webhook, which still covers renewals and closed-tab cases).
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
  // concern - the page is force-dynamic).
  // eslint-disable-next-line react-hooks/purity
  const now = Date.now()
  const activeSub =
    (sub?.status === 'active' || sub?.status === 'trialing') &&
    (!sub?.current_period_end || new Date(sub.current_period_end).getTime() > now)
  // Admins are Pro everywhere (is_pro() covers them) - the account page must agree, not upsell.
  const isAdmin = profile?.role === 'admin'
  const active = activeSub || isAdmin
  const until = sub?.current_period_end?.slice(0, 10)
  const passActive =
    !!profile?.pro_pass_until && new Date(profile.pro_pass_until).getTime() > now
  const passes = profile?.pro_passes ?? 0
  const slots = Math.max(PASS_SLOTS, passes)
  const perks = (plan?.perks as string[]) ?? []

  return (
    <div className="wrap pb-16 pt-8 lg:pt-12">
      <Label>Member</Label>
      <h1 className="t-display-lg anim-lines mt-2">
        <span>
          <span>Account</span>
        </span>
      </h1>

      <div className="mt-6 grid items-start gap-3 lg:grid-cols-12 lg:gap-6">
        <div className="grid min-w-0 gap-3 lg:col-span-7">
          {/* Profile: the one inverse block on the page. */}
          <Block tone="inv" radius="lg" className="anim-scale">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Label>Signed in as</Label>
              <span className="flex flex-wrap gap-1.5">
                {isAdmin && (
                  <Chip size="sm" className="border-inv-mut! text-on-inv!">
                    Admin
                  </Chip>
                )}
                {active ? (
                  <Chip variant="pro" size="sm">
                    Pro
                  </Chip>
                ) : passActive ? (
                  <Chip variant="pro" size="sm">
                    Pro pass
                  </Chip>
                ) : (
                  <Chip size="sm" className="border-inv-mut! text-on-inv!">
                    Free
                  </Chip>
                )}
              </span>
            </div>
            <p className="mt-2 break-all text-[18px] font-bold leading-snug">{user.email}</p>
            <p className="mt-3 text-[14.5px]">
              {isAdmin ? (
                <span>Pro included with your admin account.</span>
              ) : active ? (
                <span>Pro is active{until ? ` until ${until}` : ''}.</span>
              ) : passActive ? (
                <span>
                  Pro pass active until {new Date(profile!.pro_pass_until!).toLocaleString()}.
                </span>
              ) : (
                <span className="text-inv-mut">You’re on the free tier.</span>
              )}
            </p>

            <div className="mt-5 border-t border-on-inv/20 pt-4">
              <Label>Free Pro passes</Label>
              <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-2">
                <div
                  role="img"
                  aria-label={`${passes} of ${slots} free Pro passes left`}
                  className="flex gap-2"
                >
                  {Array.from({ length: slots }).map((_, i) => (
                    <span
                      key={i}
                      aria-hidden="true"
                      className={`anim-pop grid h-10 w-10 place-items-center rounded-full pt-[0.14em] font-display text-[18px] font-semibold leading-none ${
                        i < passes
                          ? 'bg-hero text-on-hero'
                          : 'border border-dashed border-inv-mut text-inv-mut'
                      }`}
                      style={{ '--delay': `${200 + i * 60}ms` } as React.CSSProperties}
                    >
                      24H
                    </span>
                  ))}
                </div>
                <span className="text-[13px] text-inv-mut">
                  <b className="text-on-inv">{passes} left</b> · each one is 24 hours of full Pro
                </span>
              </div>
            </div>
          </Block>

          <Block className="anim-rise" style={{ '--delay': '100ms' }}>
            <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
              <div>
                <Label>Plan</Label>
                <h2 className="t-display-sm mt-1.5">{plan?.name ?? 'PitchOdds Pro'}</h2>
              </div>
              <Numeral
                value={`₦${(plan?.price_ngn ?? 0).toLocaleString('en-NG')}`}
                unit="/month"
                size="md"
              />
            </div>
            {perks.length > 0 && (
              <ul className="anim-stagger-rows mt-4 grid gap-2">
                {perks.map((p, i) => (
                  <li
                    key={p}
                    className="flex gap-2.5 text-[14px] leading-snug text-mut"
                    style={{ '--i': i } as React.CSSProperties}
                  >
                    <i aria-hidden="true" className="mt-[0.5em] block h-1.5 w-1.5 shrink-0 bg-faint" />
                    <span>{p}</span>
                  </li>
                ))}
              </ul>
            )}
            {!active && !passActive && passes > 0 && (
              <div className="mt-5 border-t border-bd pt-4">
                <ProPassButton passes={passes} />
                <p className="mt-2 text-[12.5px] leading-relaxed text-mut">
                  Each pass unlocks the full Pro desk - today’s slips, The Banker, live
                  probabilities, the whole scoreline board - for 24 hours. No card needed.
                </p>
              </div>
            )}
            {!isAdmin && <BillingActions active={activeSub} />}
          </Block>
        </div>

        <div className="grid min-w-0 gap-3 lg:col-span-5">
          <section aria-label="Settings" className="anim-rise" style={{ '--delay': '140ms' } as React.CSSProperties}>
            <Label>Settings</Label>
            <ul className="mt-2 divide-y divide-bd border-y border-bd">
              <li className="flex min-h-14 items-center justify-between gap-4 py-2.5">
                <span className="min-w-0">
                  <span className="t-team block">Weekly email</span>
                  <span className="mt-0.5 block text-[12.5px] leading-snug text-mut">
                    One email each Monday: last week’s record (misses included), slip results,
                    and the week ahead’s most confident calls.
                  </span>
                </span>
                <DigestToggle initial={profile?.email_digest ?? true} />
              </li>
              <li className="flex min-h-14 flex-col justify-center gap-0.5 py-2.5">
                <span className="t-team">Your referral link</span>
                <span className="break-all text-[13px] text-ink">
                  {process.env.NEXT_PUBLIC_SITE_URL ?? 'https://pitchodds.app'}/?ref=
                  {profile?.referral_code}
                </span>
                <span className="text-[12.5px] leading-snug text-mut">
                  Every friend who goes Pro earns you a 10% commission of their payment - tracked on
                  your ledger.
                </span>
              </li>
              {active && (
                <li className="flex min-h-14 items-center justify-between gap-4 py-2.5">
                  <span className="min-w-0">
                    <span className="t-team block">Members-only Telegram</span>
                    <span className="mt-0.5 block text-[12.5px] leading-snug text-mut">
                      Included with Pro.
                    </span>
                  </span>
                  <a href="/api/telegram/join" className={buttonClass('ghost')}>
                    Join <span className="arrow" aria-hidden="true">&rarr;</span>
                  </a>
                </li>
              )}
            </ul>
          </section>

          <DeleteAccount />
        </div>
      </div>

      {!active && <TierComparison />}
    </div>
  )
}
