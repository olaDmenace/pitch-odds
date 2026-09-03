import { useCallback, useEffect, useState } from 'react'
import { ActivityIndicator, Alert, Linking, Pressable, StyleSheet, Text, TextInput, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import * as Haptics from 'expo-haptics'
import type { Session } from '@supabase/supabase-js'
import { configureIap, getProOffers, iapAvailable, localProActive, restorePurchases, type ProOffer, type ProOffers } from '../../lib/iap'
import { getPassState, isProUser, redeemProPass, type PassState } from '../../lib/pro'
import { pushEnabled, registerForPush, unregisterPush } from '../../lib/push'
import { supabase } from '../../lib/supabaseMobile'
import { T } from '../../lib/theme'

// Account: email OTP sign-in (one-time code — requires {{ .Token }} in the Supabase magic-link
// email template), Pro status, IN-APP PURCHASE of membership (App Review 3.1.1 — StoreKit via
// RevenueCat), free Pro passes, notification toggle, sign out, and account deletion (5.1.1(v):
// an app with sign-up must let the user delete the account from inside the app).
export default function Account() {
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

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <Text style={styles.h1}>Account</Text>
      {!ready ? (
        <ActivityIndicator color={T.home} style={{ marginTop: 40 }} />
      ) : session ? (
        <SignedIn email={session.user.email ?? ''} />
      ) : (
        <SignIn guestPro={guestPro} onPurchased={refreshGuestPro} />
      )}
    </SafeAreaView>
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

function SignIn({ guestPro, onPurchased }: { guestPro: boolean; onPurchased: () => void }) {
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
    } else {
      setMsg('Could not send the code just now — check your connection and try again.')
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
    setBusy(false)
    if (error) {
      setMsg('That code did not match — try again or resend.')
      return
    }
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
    <View style={styles.card}>
      {stage === 'email' ? (
        <>
          <Text style={styles.label}>Sign in with your email</Text>
          {/* 5.1.1(v): registration must be optional and must READ as optional. */}
          <Text style={styles.fine}>
            Optional — predictions, the track record and membership all work without an
            account. Sign in to carry your membership to your other devices.
          </Text>
          <TextInput
            value={email}
            onChangeText={setEmail}
            placeholder="you@example.com"
            placeholderTextColor={T.mut}
            keyboardType="email-address"
            autoCapitalize="none"
            style={styles.input}
          />
          <Pressable
            style={[styles.cta, (busy || cooldown > 0) && { opacity: 0.6 }]}
            disabled={busy || cooldown > 0 || !email.includes('@')}
            onPress={sendCode}
          >
            <Text style={styles.ctaText}>
              {busy ? 'Sending…' : cooldown > 0 ? `Try again in ${cooldown}s` : 'Email me a code'}
            </Text>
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
            style={styles.backRow}
          >
            <Text style={styles.backText}>← Back</Text>
          </Pressable>
          <Text style={styles.label}>Enter the one-time code we emailed to {email.trim()}</Text>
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
            style={[styles.input, styles.codeInput]}
          />
          <Pressable style={styles.cta} disabled={busy || code.trim().length < 6} onPress={verify}>
            <Text style={styles.ctaText}>{busy ? 'Checking…' : 'Sign in'}</Text>
          </Pressable>
          <Pressable disabled={busy || cooldown > 0} onPress={sendCode}>
            <Text style={styles.dimLink}>
              {cooldown > 0 ? `Resend available in ${cooldown}s` : 'Resend the code'}
            </Text>
          </Pressable>
        </>
      )}
      {msg && <Text style={styles.err}>{msg}</Text>}
      <MembershipForGuests guestPro={guestPro} onPurchased={onPurchased} />
    </View>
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
  if (!iapAvailable()) return null
  return (
    <View style={{ marginTop: 18, borderTopWidth: 1, borderTopColor: T.border, paddingTop: 14 }}>
      <Text style={styles.label}>Membership</Text>
      {guestPro ? (
        <>
          <Text style={[styles.status, { color: T.home }]}>Pro active on this device ✓</Text>
          <Text style={styles.fine}>
            Your membership is running here. Sign in above to use it on your other devices
            and on pitchodds.app — your purchase moves across with you.
          </Text>
        </>
      ) : (
        <>
          <Text style={styles.fine}>
            Today&apos;s slips before kickoff, The Banker, live win probabilities, the full
            scoreline board and kickoff alerts.
          </Text>
          <GoPro onDone={onPurchased} />
          <Text style={styles.fine}>
            No account required to buy. Signing in is optional — it lets you use the same
            membership on your other devices and on pitchodds.app, and new accounts include
            3 free Pro passes, no payment needed.
          </Text>
        </>
      )}
    </View>
  )
}

// Membership purchase, Apple-compliant (3.1.1): on binaries with the IAP module and a
// configured store key, sell Pro right here via StoreKit; otherwise show the neutral
// membership line. Restore + legal links are App Review requirements for subscriptions.
function GoPro({ onDone, passActive = false }: { onDone: () => void; passActive?: boolean }) {
  const [offers, setOffers] = useState<ProOffers | null>(null)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<string | null>(null)

  useEffect(() => {
    let stop = false
    ;(async () => {
      if (!iapAvailable()) return
      const {
        data: { user },
      } = await supabase.auth.getUser()
      await configureIap(user?.id ?? null)
      const o = await getProOffers()
      if (!stop) setOffers(o)
    })()
    return () => {
      stop = true
    }
  }, [])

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
    const res = await offer.buy()
    if (res === 'ok') {
      setNote('Purchase received — activating…')
      await waitForPro()
      onDone()
      setNote(null)
    } else if (res === 'error') {
      setNote('Purchase didn’t complete — you were not charged. Try again.')
    }
    setBusy(false)
    Haptics.notificationAsync(
      res === 'ok' ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Error
    )
  }

  const restore = async () => {
    setBusy(true)
    const ok = await restorePurchases()
    if (ok) {
      await waitForPro()
      onDone()
      setNote('Membership restored ✓')
    } else {
      setNote('No previous purchase found for this Apple ID.')
    }
    setBusy(false)
  }

  if (!offers) {
    // Never mention outside purchase paths here (3.1.1): if the store can't be reached,
    // say so neutrally — a reviewer reading "manage membership elsewhere" with no buy
    // button sees a steering violation (exactly what happened 2026-08-17).
    return (
      <Text style={styles.fine}>
        Membership options aren&apos;t loading right now — please check back shortly.
      </Text>
    )
  }
  return (
    <View style={{ marginTop: 8, gap: 6 }}>
      {passActive && (
        <Text style={styles.fine}>Enjoying the full desk? Keep it after your pass:</Text>
      )}
      {offers.monthly && (
        <Pressable
          onPress={() => buy(offers.monthly)}
          disabled={busy}
          style={[styles.buyBtn, busy && { opacity: 0.6 }]}
        >
          <Text style={styles.buyBtnText}>
            {busy ? 'One moment…' : `Go Pro — ${offers.monthly.price}/month`}
          </Text>
        </Pressable>
      )}
      {(offers.weekend || offers.season) && (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {offers.season && (
            <Pressable
              onPress={() => buy(offers.season)}
              disabled={busy}
              style={[styles.passOptBtn, busy && { opacity: 0.6 }]}
            >
              <Text style={styles.passOptText}>Season · {offers.season.price}</Text>
            </Pressable>
          )}
          {offers.weekend && (
            <Pressable
              onPress={() => buy(offers.weekend)}
              disabled={busy}
              style={[styles.passOptBtn, busy && { opacity: 0.6 }]}
            >
              <Text style={styles.passOptText}>Weekend · {offers.weekend.price}</Text>
            </Pressable>
          )}
        </View>
      )}
      {/* Title, length and price for every product, spelled out in the purchase flow —
          App Review 3.1.2(c) requires all three in the app itself, not only on the buttons. */}
      <Text style={styles.fine}>
        {offers.monthly
          ? `PitchOdds Pro — ${offers.monthly.price} per month, auto-renewing. Payment is charged to your Apple ID at confirmation of purchase and renews automatically unless auto-renew is turned off at least 24 hours before the period ends; manage or cancel it any time in your Apple ID Settings.\n`
          : ''}
        {offers.season ? `Season Pass — ${offers.season.price}, one payment, the whole season (about 10 months). Does not renew.\n` : ''}
        {offers.weekend ? `Weekend Pass — ${offers.weekend.price}, one payment, 3 days of Pro. Does not renew.\n` : ''}
        All three unlock today&apos;s slips, The Banker, live win probabilities, the full
        scoreline board and kickoff alerts.
      </Text>
      <View style={{ flexDirection: 'row', gap: 14, flexWrap: 'wrap' }}>
        <Pressable onPress={restore} disabled={busy}>
          <Text style={styles.linkText}>Restore purchases</Text>
        </Pressable>
        <Pressable onPress={() => Linking.openURL('https://pitchodds.app/terms')}>
          <Text style={styles.linkText}>Terms of Use</Text>
        </Pressable>
        <Pressable onPress={() => Linking.openURL('https://pitchodds.app/privacy')}>
          <Text style={styles.linkText}>Privacy Policy</Text>
        </Pressable>
      </View>
      {note && <Text style={styles.fine}>{note}</Text>}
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
    <View style={{ gap: 12 }}>
      <View style={styles.card}>
        <Text style={styles.label}>Signed in as</Text>
        <Text style={styles.email}>{email}</Text>
        <Text style={[styles.status, { color: pro ? T.home : T.mut }]}>
          {pro === null
            ? '…'
            : pro
              ? passUntilActive(pass) && !until
                ? `Pro pass active ✓  ·  until ${fmtPassUntil(pass!.activeUntil!)}`
                : `Pro member ✓${until ? `  ·  until ${until}` : ''}`
              : 'Free tier'}
        </Text>
        {pro === false && pass !== null && pass.passes > 0 && (
          <>
            <Pressable
              onPress={usePass}
              disabled={redeeming}
              style={[styles.passBtn, redeeming && { opacity: 0.6 }]}
            >
              <Text style={styles.passBtnText}>
                {redeeming ? 'Unlocking…' : `Use a free Pro pass (${pass.passes} left)`}
              </Text>
            </Pressable>
            <Text style={styles.fine}>
              Each pass unlocks the full Pro desk — today&apos;s slips, The Banker, live
              probabilities, the whole scoreline board — for 24 hours.
            </Text>
          </>
        )}
        {/* Purchase options for free users AND pass-riders (a running pass is the trial —
            the best moment to convert; web behaves the same). Real subscribers see none. */}
        {(pro === false || (passUntilActive(pass) && !subLive(until))) && (
          <GoPro onDone={loadPro} passActive={passUntilActive(pass)} />
        )}
      </View>
      <Pressable
        style={[notif ? styles.signOut : styles.cta, notifBusy && { opacity: 0.6 }]}
        disabled={notifBusy || notif === null}
        onPress={toggleNotifications}
      >
        <Text style={notif ? styles.signOutText : styles.ctaText}>
          {notif === null
            ? '…'
            : notifBusy
              ? 'Working…'
              : notif
                ? 'Disable notifications'
                : 'Enable notifications'}
        </Text>
      </Pressable>
      {notif && (
        <Text style={styles.fine}>
          Notifications on ✓ — daily digest ping, plus kickoff alerts for teams you follow.
        </Text>
      )}
      <Pressable
        style={styles.signOut}
        onPress={async () => {
          await supabase.auth.signOut()
          Haptics.selectionAsync()
        }}
      >
        <Text style={styles.signOutText}>Sign out</Text>
      </Pressable>
      <Pressable style={styles.deleteBtn} onPress={deleteAccount}>
        <Text style={styles.deleteText}>Delete account</Text>
      </Pressable>
      <Text style={styles.fine}>
        Deleting removes your account and personal data permanently — email, membership
        record, followed teams and notification devices. Questions: contact@pitchodds.app.
        Statistics &amp; information — never betting advice. 18+.
      </Text>
      <View style={styles.legalRow}>
        <Text style={styles.legalLink} onPress={() => Linking.openURL('https://pitchodds.app/terms')}>
          Terms
        </Text>
        <Text style={styles.fine}> · </Text>
        <Text style={styles.legalLink} onPress={() => Linking.openURL('https://pitchodds.app/privacy')}>
          Privacy
        </Text>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: T.page, padding: 16 },
  h1: { color: T.ink, fontSize: 26, fontWeight: '800', marginTop: 10, marginBottom: 14 },
  card: {
    backgroundColor: T.bg,
    borderColor: T.border,
    borderWidth: 1,
    borderRadius: 16,
    padding: 16,
    gap: 10,
  },
  label: { color: T.mut, fontSize: 13 },
  input: {
    backgroundColor: T.surface,
    borderColor: T.border,
    borderWidth: 1,
    borderRadius: 12,
    color: T.ink,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 15,
  },
  codeInput: { letterSpacing: 4, fontSize: 20, textAlign: 'center', fontWeight: '800' },
  cta: { backgroundColor: T.home, borderRadius: 12, paddingVertical: 13, alignItems: 'center' },
  ctaText: { color: '#000', fontSize: 15, fontWeight: '800' },
  dimLink: { color: T.mut, fontSize: 13, textAlign: 'center', marginTop: 4 },
  backRow: { alignSelf: 'flex-start', paddingVertical: 2, paddingRight: 12 },
  backText: { color: T.home, fontSize: 14, fontWeight: '700' },
  err: { color: T.away, fontSize: 13 },
  email: { color: T.ink, fontSize: 16, fontWeight: '700' },
  status: { fontSize: 14, fontWeight: '800', marginTop: 2 },
  signOut: {
    borderColor: T.border,
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
    backgroundColor: T.surface,
  },
  signOutText: { color: T.mut, fontSize: 14, fontWeight: '700' },
  deleteBtn: {
    borderWidth: 1,
    borderColor: T.away,
    borderRadius: 12,
    paddingVertical: 10,
    alignItems: 'center',
    marginTop: 8,
  },
  deleteText: { color: T.away, fontSize: 13, fontWeight: '700' },
  fine: { color: T.mut, fontSize: 11.5, lineHeight: 17 },
  passBtn: {
    alignSelf: 'flex-start',
    backgroundColor: T.home,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
    marginTop: 8,
    marginBottom: 6,
  },
  passBtnText: { color: '#000', fontSize: 13, fontWeight: '700' },
  buyBtn: {
    backgroundColor: T.home,
    borderRadius: 12,
    paddingVertical: 11,
    alignItems: 'center',
  },
  buyBtnText: { color: '#000', fontSize: 15, fontWeight: '800' },
  passOptBtn: {
    flex: 1,
    borderWidth: 1,
    borderColor: T.border,
    backgroundColor: T.surface,
    borderRadius: 12,
    paddingVertical: 9,
    alignItems: 'center',
  },
  passOptText: { color: T.ink, fontSize: 12.5, fontWeight: '700' },
  linkText: { color: T.mut, fontSize: 12, textDecorationLine: 'underline' },
  legalRow: { flexDirection: 'row', marginTop: 4 },
  legalLink: {
    color: T.mut,
    fontSize: 11.5,
    lineHeight: 17,
    textDecorationLine: 'underline',
  },
})
