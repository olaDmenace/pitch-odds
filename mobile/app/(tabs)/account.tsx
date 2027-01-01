import { useCallback, useEffect, useRef, useState } from 'react'
import { ActivityIndicator, Alert, Linking, Pressable, ScrollView, Text, TextInput, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import * as Haptics from 'expo-haptics'
import type { Session } from '@supabase/supabase-js'
import { configureIap, getProOffers, iapAvailable, localProActive, restorePurchases, STORE_ACCOUNT, STORE_MANAGE, type ProOffer, type ProOffers } from '../../lib/iap'
import { getPassState, isProUser, redeemProPass, type PassState } from '../../lib/pro'
import { pushEnabled, registerForPush, unregisterPush } from '../../lib/push'
import { supabase } from '../../lib/supabaseMobile'
import { Block, Button, Field, Hairline, Label, PressScale, Rise, ScaleIn, ScreenHeader, Segmented, toneOf } from '../../components/ui'
import { seq } from '../../lib/motion'
import { alpha, radius, setThemePref, size, space, THEME_PREFS, themed, type as typo, useTheme, useThemePref } from '../../lib/theme'
import { TourAnchor } from '../../components/Tour'
import { startTour, tourRef, useTourAt } from '../../lib/tour'
import { track } from '../../lib/track'

// Account: email OTP sign-in (one-time code — requires {{ .Token }} in the Supabase magic-link
// email template), Pro status, IN-APP PURCHASE of membership (App Review 3.1.1 — StoreKit via
// RevenueCat), free Pro passes, notification toggle, sign out, and account deletion (5.1.1(v):
// an app with sign-up must let the user delete the account from inside the app).
export default function Account() {
  const s = useStyles()
  const T = useTheme()
  const [session, setSession] = useState<Session | null>(null)
  const [ready, setReady] = useState(false)
  // Entitlement held by the StoreKit receipt on this device, with no account behind it —
  // the 5.1.1(v) path. Refreshed after a guest purchase so the screen flips immediately.
  const [guestPro, setGuestPro] = useState(false)
  const refreshGuestPro = useCallback(() => {
    localProActive().then(setGuestPro)
  }, [])

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setReady(true)
    })
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    refreshGuestPro()
    return () => sub.subscription.unsubscribe()
  }, [refreshGuestPro])

  // The tour's last step points at the membership section. Signed out, that sits under the
  // sign-in form, so bring it into view.
  const scroller = useRef<ScrollView>(null)
  const tourAtPro = useTourAt('pro')
  useEffect(() => {
    if (tourAtPro && ready && !session) scroller.current?.scrollToEnd({ animated: false })
  }, [tourAtPro, ready, session])

  return (
    <SafeAreaView style={s.root} edges={['top']}>
      <ScrollView ref={scroller} contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled">
        <ScreenHeader title={['Account']} />
        {!ready ? (
          <ActivityIndicator color={T.ink} style={s.spinner} />
        ) : session ? (
          <SignedIn email={session.user.email ?? ''} />
        ) : (
          <SignIn guestPro={guestPro} onPurchased={refreshGuestPro} />
        )}
        <ThemeRow />
        {/* Replays the guided tour, for anyone who skipped it or installed before it existed. */}
        <Button variant="ghost" label="Show me around" onPress={startTour} />
      </ScrollView>
    </SafeAreaView>
  )
}

// Theme: System follows the device; Matchday (light) and Floodlit (dark) are explicit choices
// that always win over it. Shown signed in or out.
function ThemeRow() {
  const pref = useThemePref()
  return (
    <Block>
      <Label>Theme</Label>
      <Segmented options={THEME_PREFS} value={pref} onChange={setThemePref} />
    </Block>
  )
}

// Supabase enforces a per-address cooldown on OTP sends (60s by default) and answers 429
// `over_email_send_rate_limit`. App Review 2.1(a) (2026-09-03) failed on exactly this: the
// reviewer tested on an iPad and an iPhone with the same demo address, the second device was
// inside the cooldown, and the old catch-all copy told them to "check the address" — so a
// working sign-in read as a broken one. Return the wait in seconds so the UI can say the
// truth and count down; null means it was some other failure.
function rateLimitSeconds(error: unknown): number | null {
  const e = (error ?? {}) as { status?: number; code?: string; message?: string }
  const msg = e.message ?? ''
  const isRateLimit =
    e.status === 429 || e.code === 'over_email_send_rate_limit' || /only request this after/i.test(msg)
  if (!isRateLimit) return null
  const m = msg.match(/after (\d+)\s*second/i)
  return m ? Number(m[1]) : 60
}

// supabase-js reports a request that never got an answer (offline, DNS, timeout) as an
// AuthRetryableFetchError with no HTTP status; anything with a status came from the server.
function isNetworkFailure(error: unknown): boolean {
  const e = (error ?? {}) as { status?: number; name?: string }
  return e.name === 'AuthRetryableFetchError' || !e.status
}

function SignIn({ guestPro, onPurchased }: { guestPro: boolean; onPurchased: () => void }) {
  const s = useStyles()
  const T = useTheme()
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [stage, setStage] = useState<'email' | 'code'>('email')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const [cooldown, setCooldown] = useState(0)

  // Tick the resend cooldown down to zero, one second at a time.
  useEffect(() => {
    if (cooldown <= 0) return
    const t = setTimeout(() => setCooldown((c) => Math.max(0, c - 1)), 1000)
    return () => clearTimeout(t)
  }, [cooldown])

  const sendCode = async () => {
    if (cooldown > 0 || busy) return
    setBusy(true)
    setMsg(null)
    const { error } = await supabase.auth.signInWithOtp({ email: email.trim() })
    setBusy(false)
    if (!error) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
      setStage('code')
      // Start the clock on OUR side too, so the resend button is disabled through the
      // window rather than letting the user walk into a 429.
      setCooldown(60)
      return
    }
    const wait = rateLimitSeconds(error)
    if (wait !== null) {
      setCooldown(wait)
      setMsg(`Too many code requests. You can ask for another in ${wait} seconds.`)
    } else if (isNetworkFailure(error)) {
      setMsg('Could not reach PitchOdds — check your connection and try again.')
    } else {
      // The server answered and refused. Blaming the reader's connection here sends them
      // (and App Review) looking in the wrong place, so say it is on our side.
      setMsg('Our sign-in service could not send the code just now. Please try again in a minute.')
    }
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)
  }
  const verify = async () => {
    setBusy(true)
    setMsg(null)
    const { error } = await supabase.auth.verifyOtp({
      email: email.trim(),
      token: code.trim(),
      type: 'email',
    })
    if (error) {
      // Fixed-code fallback. The App Review demo account carries a fixed numeric code (set
      // as its password in Supabase, quoted in the review notes, never in this repo) so a
      // reviewer can sign in even when the email is slow, filtered or never sent - which
      // has cost a 2.1(a) rejection. Ordinary accounts have no password, so for them this
      // simply fails and the message below is shown.
      const fixed = await supabase.auth.signInWithPassword({ email: email.trim(), password: code.trim() })
      if (fixed.error) {
        setBusy(false)
        setMsg('That code did not match — try again or resend.')
        return
      }
    }
    setBusy(false)
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
    // Alias any anonymous StoreKit purchase onto the account that just signed in, so the
    // RevenueCat webhook re-fires and grants the membership server-side (which is what
    // makes it work on their other devices and the website).
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser()
      if (user) await configureIap(user.id)
    } catch {
      /* aliasing is best-effort; the on-device receipt still grants Pro here */
    }
  }

  return (
    <Rise delay={seq.block}>
    {/* With no store on this binary, signing in (3 free passes) is how Pro is turned on,
        so the tour points at this whole block; otherwise at the membership section below. */}
    <TourAnchor id={iapAvailable() ? 'sign-in' : 'pro'}>
    <Block>
      {stage === 'email' ? (
        <>
          <Text style={s.label}>Sign in with your email</Text>
          {/* 5.1.1(v): registration must be optional and must READ as optional. */}
          <Text style={s.fine}>
            Optional — predictions, the track record and membership all work without an
            account. Sign in to carry your membership to your other devices.
          </Text>
          <Field
            value={email}
            onChangeText={setEmail}
            placeholder="you@example.com"
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
          />
          <Button
            variant="signal"
            disabled={busy || cooldown > 0 || !email.includes('@')}
            onPress={sendCode}
            label={busy ? 'Sending…' : cooldown > 0 ? `Try again in ${cooldown}s` : 'Email me a code'}
          />
          {/* A way past a failed or delayed send: someone holding a code must never be
              stuck on this step because a second email could not go out. */}
          <Pressable
            disabled={busy || !email.includes('@')}
            onPress={() => {
              setMsg(null)
              setStage('code')
            }}
          >
            <Text style={s.dimLink}>I already have a code</Text>
          </Pressable>
        </>
      ) : (
        <>
          {/* The back affordance sits ABOVE the input, not below it — below the input it
              hides under the keyboard and the screen feels like a dead end (real tester
              feedback: "users can't navigate away from that page"). */}
          <Pressable
            onPress={() => {
              setCode('')
              setMsg(null)
              setStage('email')
            }}
            style={s.backRow}
          >
            <Text style={s.backText}>← Back</Text>
          </Pressable>
          <Text style={s.label}>Enter the one-time code we emailed to {email.trim()}</Text>
          <Text style={s.fine}>It can take a minute. If it is not in your inbox, check spam or junk.</Text>
          <TextInput
            value={code}
            onChangeText={setCode}
            placeholder="12345678"
            placeholderTextColor={T.mut}
            keyboardType="number-pad"
            // Supabase's OTP length is a project setting (currently 8; 6–10 possible) — never
            // hard-cap the input at one length, or valid codes become untypeable.
            maxLength={10}
            returnKeyType="done"
            onSubmitEditing={() => {
              if (!busy && code.trim().length >= 6) verify()
            }}
            style={[s.input, s.codeInput]}
          />
          <Button
            variant="signal"
            disabled={busy || code.trim().length < 6}
            onPress={verify}
            label={busy ? 'Checking…' : 'Sign in'}
          />
          <Pressable disabled={busy || cooldown > 0} onPress={sendCode}>
            <Text style={s.dimLink}>
              {cooldown > 0 ? `Resend available in ${cooldown}s` : 'Resend the code'}
            </Text>
          </Pressable>
        </>
      )}
      {msg && <Text style={s.err}>{msg}</Text>}
      <MembershipForGuests guestPro={guestPro} onPurchased={onPurchased} />
      {/* App Review 5.1.1(v), 2026-12-28: the reviewer did not find deletion, which only
          shows once signed in. Say where it is on the signed-out screen too. */}
      <Text style={s.fine}>
        Have an account and want it gone? Sign in, then tap Delete account at the bottom of
        this screen. It is removed at once.
      </Text>
    </Block>
    </TourAnchor>
    </Rise>
  )
}

// Membership for people WITHOUT an account — buyable right here.
//
// App Review 5.1.1(v) (2026-09-03): an app may not require registration to purchase products
// that aren't account-specific. So the buy buttons live on the signed-out screen too, and
// registration is offered for what it genuinely adds (the same membership on your other
// devices and the website) rather than as a toll gate. GoPro carries the price, the length,
// the renewal terms and the Terms/Privacy links, so this flow satisfies 3.1.2(c) as well.
function MembershipForGuests({
  guestPro,
  onPurchased,
}: {
  guestPro: boolean
  onPurchased: () => void
}) {
  const s = useStyles()
  if (!iapAvailable()) return null
  return (
    <View ref={tourRef('pro')} collapsable={false} style={s.membership}>
      <Hairline />
      <Text style={s.label}>Membership</Text>
      {guestPro ? (
        <>
          <Text style={s.status}>Pro active on this device ✓</Text>
          <Text style={s.fine}>
            Your membership is running here. Sign in above to use it on your other devices
            and on pitchodds.app — your purchase moves across with you.
          </Text>
        </>
      ) : (
        <>
          <Text style={s.fine}>
            Today&apos;s slips before kickoff, The Banker, live win probabilities, the full
            scoreline board and kickoff alerts.
          </Text>
          <GoPro onDone={onPurchased} />
          <Text style={s.fine}>
            No account required to buy. Signing in is optional — it lets you use the same
            membership on your other devices and on pitchodds.app, and new accounts include
            3 free Pro passes, no payment needed.
          </Text>
        </>
      )}
    </View>
  )
}

// Membership purchase through the platform's own store (Apple 3.1.1, Play payments policy):
// on binaries with the IAP module and a configured store key, sell Pro right here; otherwise show the neutral
// membership line. Restore + legal links are App Review requirements for subscriptions.
function GoPro({ onDone, passActive = false }: { onDone: () => void; passActive?: boolean }) {
  const s = useStyles()
  const [offers, setOffers] = useState<ProOffers | null>(null)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<string | null>(null)

  const [loading, setLoading] = useState(true)
  const alive = useRef(true)

  // The account lookup must never stand between the reader and the prices: if it fails
  // (offline, auth service down) the store is still asked, anonymously.
  const loadOffers = useCallback(async () => {
    if (!iapAvailable()) {
      setLoading(false)
      return
    }
    setLoading(true)
    let userId: string | null = null
    try {
      const { data } = await supabase.auth.getSession()
      userId = data.session?.user.id ?? null
    } catch {
      /* signed-out purchase path */
    }
    await configureIap(userId)
    const o = await getProOffers()
    if (!alive.current) return
    setOffers(o)
    setLoading(false)
  }, [])

  useEffect(() => {
    alive.current = true
    loadOffers()
    return () => {
      alive.current = false
    }
  }, [loadOffers])

  // Poll entitlement briefly so the UI flips without a manual refresh. isProUser() answers
  // for both shapes of buyer: signed in (the webhook grants server-side moments after the
  // purchase) and signed out (the StoreKit receipt on this device is the entitlement).
  const waitForPro = async () => {
    for (let i = 0; i < 10; i++) {
      await new Promise((r) => setTimeout(r, 2000))
      if (await isProUser()) return true
    }
    return false
  }

  const buy = async (offer: ProOffer | null) => {
    if (!offer) return
    setBusy(true)
    setNote(null)
    const product = offer === offers?.monthly ? 'monthly' : offer === offers?.season ? 'season' : 'weekend'
    track('buy_tap', { product })
    const res = await offer.buy()
    // 'ok' bought, 'error' failed; anything else is the reader closing the store sheet.
    track('buy_result', { product, result: res === 'ok' || res === 'error' ? res : 'cancelled' })
    if (res === 'ok') {
      setNote('Purchase received — activating…')
      await waitForPro()
      onDone()
      setNote(null)
    } else if (res === 'error') {
      setNote('Purchase didn’t complete — you were not charged. Try again.')
    } else {
      // Every press must end in something the reader can see (App Review 2.1(b),
      // 2026-12-28: "no action followed"). A closed store sheet says so.
      setNote('Nothing was bought and you were not charged.')
    }
    setBusy(false)
    Haptics.notificationAsync(
      res === 'ok' ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Error
    )
  }

  const restore = async () => {
    setBusy(true)
    const ok = await restorePurchases()
    track('restore', { found: ok })
    if (ok) {
      await waitForPro()
      onDone()
      setNote('Membership restored ✓')
    } else {
      setNote(`No previous purchase found for this ${STORE_ACCOUNT}.`)
    }
    setBusy(false)
  }

  // Restore, Terms of Use and Privacy Policy. Rendered in BOTH states below: App Review
  // 3.1.2(c) wants the legal links on the purchase screen, and when the store returned no
  // products the old screen dropped them along with the buttons — so a reviewer whose
  // products failed to load saw a paywall with no links at all.
  const links = (
    <View style={s.links}>
      <Pressable onPress={restore} disabled={busy}>
        <Text style={s.linkText}>Restore purchases</Text>
      </Pressable>
      <Pressable onPress={() => Linking.openURL('https://pitchodds.app/terms')}>
        <Text style={s.linkText}>Terms of Use</Text>
      </Pressable>
      <Pressable onPress={() => Linking.openURL('https://pitchodds.app/privacy')}>
        <Text style={s.linkText}>Privacy Policy</Text>
      </Pressable>
    </View>
  )

  if (!offers) {
    // Never mention outside purchase paths here (3.1.1): if the store can't be reached,
    // say so neutrally — a reviewer reading "manage membership elsewhere" with no buy
    // button sees a steering violation (exactly what happened 2026-08-17).
    return (
      <View style={s.goPro}>
        <Text style={s.fine}>
          {loading
            ? 'Loading membership options…'
            : 'Membership options aren’t loading right now.'}
        </Text>
        {!loading && (
          <Button variant="ghost" small full={false} haptic={false} label="Try again" onPress={loadOffers} />
        )}
        {links}
        {note && <Text style={s.fine}>{note}</Text>}
      </View>
    )
  }
  return (
    <View style={s.goPro}>
      {passActive && (
        <Text style={s.fine}>Enjoying the full desk? Keep it after your pass:</Text>
      )}
      {offers.monthly && (
        <Button
          variant="hero"
          onPress={() => buy(offers.monthly)}
          disabled={busy}
          haptic={false}
          label={busy ? 'One moment…' : `Go Pro — ${offers.monthly.price}/month`}
        />
      )}
      {(offers.weekend || offers.season) && (
        <View style={s.passOpts}>
          {offers.season && (
            <Button
              variant="ghost"
              small
              onPress={() => buy(offers.season)}
              disabled={busy}
              haptic={false}
              style={s.passOpt}
              label={`Season · ${offers.season.price}`}
            />
          )}
          {offers.weekend && (
            <Button
              variant="ghost"
              small
              onPress={() => buy(offers.weekend)}
              disabled={busy}
              haptic={false}
              style={s.passOpt}
              label={`Weekend · ${offers.weekend.price}`}
            />
          )}
        </View>
      )}
      {/* Title, length and price for every product, spelled out in the purchase flow —
          App Review 3.1.2(c) requires all three in the app itself, not only on the buttons. */}
      <Text style={s.fine}>
        {offers.monthly
          ? `PitchOdds Pro — ${offers.monthly.price} per month, auto-renewing. Payment is charged to your ${STORE_ACCOUNT} at confirmation of purchase and renews automatically unless auto-renew is turned off at least 24 hours before the period ends; manage or cancel it any time in ${STORE_MANAGE}.\n`
          : ''}
        {offers.season ? `Season Pass — ${offers.season.price}, one payment, the whole season (about 10 months). Does not renew.\n` : ''}
        {offers.weekend ? `Weekend Pass — ${offers.weekend.price}, one payment, 3 days of Pro. Does not renew.\n` : ''}
        All three unlock today&apos;s slips, The Banker, live win probabilities, the full
        scoreline board and kickoff alerts.
      </Text>
      {links}
      {note && <Text style={s.fine}>{note}</Text>}
    </View>
  )
}

function passUntilActive(pass: PassState | null): boolean {
  return !!pass?.activeUntil && new Date(pass.activeUntil).getTime() > Date.now()
}

// A real (paid) subscription with time left — pass-riders and expired subs return false.
function subLive(until: string | null): boolean {
  return !!until && new Date(until).getTime() > Date.now()
}

function fmtPassUntil(iso: string): string {
  const d = new Date(iso)
  return `${d.toLocaleDateString()} ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
}

function SignedIn({ email }: { email: string }) {
  const s = useStyles()
  const T = useTheme()
  const inv = toneOf(T, 'inv')
  const [pro, setPro] = useState<boolean | null>(null)
  const [until, setUntil] = useState<string | null>(null)
  const [pass, setPass] = useState<PassState | null>(null)
  const [redeeming, setRedeeming] = useState(false)
  const [notif, setNotif] = useState<boolean | null>(null)
  const [notifBusy, setNotifBusy] = useState(false)

  const loadPro = useCallback(() => {
    supabase.rpc('is_pro').then(({ data }) => setPro(data === true))
    supabase
      .from('subscriptions')
      .select('current_period_end')
      .eq('plan_id', 'pro')
      .maybeSingle()
      .then(({ data }) => setUntil(data?.current_period_end?.slice(0, 10) ?? null))
    getPassState().then(setPass)
  }, [])

  useEffect(() => {
    loadPro()
    pushEnabled().then(setNotif)
  }, [loadPro])

  const usePass = async () => {
    setRedeeming(true)
    const res = await redeemProPass()
    if (res.ok) loadPro()
    setRedeeming(false)
    Haptics.notificationAsync(
      res.ok ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Error
    )
  }

  // In-app account deletion is mandatory for apps with sign-up (App Review 5.1.1(v)).
  // Two-step native confirm; the DB function does the work and we sign out after.
  const deleteAccount = () => {
    Alert.alert(
      'Delete account?',
      'This permanently deletes your account and personal data — email, membership record, followed teams and notification devices. It cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete permanently',
          style: 'destructive',
          onPress: async () => {
            const { error } = await supabase.rpc('delete_own_account')
            if (error) {
              Alert.alert('Could not delete', 'Please try again in a moment.')
              return
            }
            await supabase.auth.signOut()
          },
        },
      ]
    )
  }

  const toggleNotifications = async () => {
    setNotifBusy(true)
    const ok = notif ? await unregisterPush() : await registerForPush()
    if (ok) setNotif(!notif)
    setNotifBusy(false)
    Haptics.notificationAsync(
      ok ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Error
    )
  }

  return (
    <View style={s.stack}>
      {/* Inverse profile block. */}
      <ScaleIn>
        <Block tone="inv" r="lg">
          <Label color={inv.mut}>Signed in as</Label>
          <Text style={[s.email, { color: inv.fg }]}>{email}</Text>
          <Text style={[s.status, { color: pro ? inv.fg : inv.mut }]}>
            {pro === null
              ? '…'
              : pro
                ? passUntilActive(pass) && !until
                  ? `Pro pass active ✓  ·  until ${fmtPassUntil(pass!.activeUntil!)}`
                  : `Pro member ✓${until ? `  ·  until ${until}` : ''}`
                : 'Free tier'}
          </Text>
        </Block>
      </ScaleIn>
      {(pro === false || (passUntilActive(pass) && !subLive(until))) && (
        <Rise delay={seq.block}>
          <TourAnchor id="pro">
          <Block>
            {pro === false && pass !== null && pass.passes > 0 && (
              <>
                {/* Pro passes as hero tokens: one square per pass left. */}
                <View style={s.tokens} accessible accessibilityLabel={`${pass.passes} left`}>
                  {Array.from({ length: Math.max(3, pass.passes) }, (_, i) => (
                    <View key={i} style={[s.token, i < pass.passes && s.tokenOn]} />
                  ))}
                </View>
                <Button
                  variant="hero"
                  onPress={usePass}
                  disabled={redeeming}
                  haptic={false}
                  label={redeeming ? 'Unlocking…' : `Use a free Pro pass (${pass.passes} left)`}
                />
                <Text style={s.fine}>
                  Each pass unlocks the full Pro desk — today&apos;s slips, The Banker, live
                  probabilities, the whole scoreline board — for 24 hours.
                </Text>
              </>
            )}
            {/* Purchase options for free users AND pass-riders (a running pass is the trial —
                the best moment to convert; web behaves the same). Real subscribers see none. */}
            <GoPro onDone={loadPro} passActive={passUntilActive(pass)} />
          </Block>
          </TourAnchor>
        </Rise>
      )}
      <Button
        variant={notif ? 'ghost' : 'inv'}
        disabled={notifBusy || notif === null}
        haptic={false}
        onPress={toggleNotifications}
        label={
          notif === null
            ? '…'
            : notifBusy
              ? 'Working…'
              : notif
                ? 'Disable notifications'
                : 'Enable notifications'
        }
      />
      {notif && (
        <Text style={s.fine}>
          Notifications on ✓ — daily digest ping, plus kickoff alerts for teams you follow.
        </Text>
      )}
      <Button
        variant="ghost"
        haptic={false}
        label="Sign out"
        onPress={async () => {
          await supabase.auth.signOut()
          Haptics.selectionAsync()
        }}
      />
      <PressScale onPress={deleteAccount} style={s.deleteBtn}>
        <Text style={s.deleteText}>Delete account</Text>
      </PressScale>
      <Text style={s.fine}>
        Deleting removes your account and personal data permanently — email, membership
        record, followed teams and notification devices. Questions: contact@pitchodds.app.
        Statistics &amp; information — never betting advice. 18+.
      </Text>
      <View style={s.legalRow}>
        <Text style={s.legalLink} onPress={() => Linking.openURL('https://pitchodds.app/terms')}>
          Terms
        </Text>
        <Text style={s.fine}> · </Text>
        <Text style={s.legalLink} onPress={() => Linking.openURL('https://pitchodds.app/privacy')}>
          Privacy
        </Text>
      </View>
    </View>
  )
}

const useStyles = themed((T) => ({
  root: { flex: 1, backgroundColor: T.page },
  scroll: { padding: space[4], paddingBottom: space[10], gap: space[3] },
  spinner: { marginTop: space[10] },
  stack: { gap: space[3] },
  label: { ...typo.body, color: T.mut },
  input: {
    ...typo.bodyLg,
    lineHeight: undefined,
    height: size.button,
    // Centre the text and placeholder in the fixed-height box on both platforms: without
    // these Android keeps its own vertical padding and font padding and the text sits low.
    paddingVertical: 0,
    textAlignVertical: 'center',
    includeFontPadding: false,
    backgroundColor: T.surface,
    borderColor: T.bd,
    borderWidth: size.hairline,
    borderRadius: radius.sm,
    color: T.ink,
    paddingHorizontal: space[4],
  },
  codeInput: { ...typo.numMd, lineHeight: undefined, marginTop: 0, marginBottom: 0, letterSpacing: space[1], textAlign: 'center' },
  dimLink: { ...typo.body, color: T.mut, textAlign: 'center', marginTop: space[1] },
  backRow: { alignSelf: 'flex-start', height: size.hit, justifyContent: 'center', paddingRight: space[3] },
  backText: { ...typo.button, color: T.ink },
  // Error: 3px signal left rule; the words carry the meaning, not the colour.
  err: { ...typo.body, color: T.ink, borderLeftWidth: size.rule, borderLeftColor: T.signal, paddingLeft: space[3] },
  email: { ...typo.displaySm, textTransform: 'none' },
  status: { ...typo.bodyBold, color: T.ink },
  membership: { marginTop: space[2], gap: space[3] },
  goPro: { gap: space[2] },
  passOpts: { flexDirection: 'row', gap: space[2] },
  passOpt: { flex: 1 },
  links: { flexDirection: 'row', gap: space[4], flexWrap: 'wrap' },
  tokens: { flexDirection: 'row', gap: space[2] },
  token: {
    width: space[6],
    height: space[6],
    borderRadius: radius.xs,
    borderWidth: size.hairline,
    borderColor: T.bd,
    opacity: alpha.ghost,
  },
  tokenOn: { backgroundColor: T.hero, borderColor: T.hero, opacity: 1 },
  deleteBtn: {
    height: size.hit,
    borderWidth: size.hairline,
    borderColor: T.ink,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: space[2],
  },
  deleteText: { ...typo.chip, color: T.ink, paddingTop: 2 },
  fine: { ...typo.bodySm, color: T.mut },
  linkText: { ...typo.bodySm, color: T.mut, textDecorationLine: 'underline' },
  legalRow: { flexDirection: 'row', marginTop: space[1] },
  legalLink: { ...typo.bodySm, color: T.mut, textDecorationLine: 'underline' },
}))
