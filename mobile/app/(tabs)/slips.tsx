import { useCallback, useState } from 'react'
import { Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useFocusEffect, useRouter } from 'expo-router'
import { Pressable } from 'react-native'
import * as Clipboard from 'expo-clipboard'
import { track } from '../../lib/track'
import { Block, Button, Chip, Hairline, Label, Numeral, PullRefreshList, Rise, ScaleIn, ScreenHeader, SectionTitle, toneOf } from '../../components/ui'
import {
  getSlips,
  getSlipTeasers,
  legLabel,
  slipLabels,
  slipTitle,
  yesterdayReceipt,
  type MatchLabel,
  type Slip,
  type SlipTeaser,
} from '../../lib/slips'
import { getPassState, isProUser, redeemProPass, type PassState } from '../../lib/pro'
import { iapAvailable } from '../../lib/iap'
import { seq, stagger } from '../../lib/motion'
import { font, size, space, themed, type as typo, useTheme } from '../../lib/theme'

// Daily Slips: today's open slips (Pro — RLS returns none otherwise) + the public settled
// record, wins and losses alike. Membership is bought on the Account tab (StoreKit); this
// screen only points there, and must never imply an account is required to buy (5.1.1(v)).
export default function Slips() {
  const s = useStyles()
  const T = useTheme()
  const [pro, setPro] = useState(false)
  const [pass, setPass] = useState<PassState>({ signedIn: false, passes: 0, activeUntil: null })
  const [redeeming, setRedeeming] = useState(false)
  const [pending, setPending] = useState<Slip[]>([])
  const [settled, setSettled] = useState<Slip[] | null>(null)
  const [labels, setLabels] = useState<Map<number, MatchLabel>>(new Map())
  // What a reader without Pro sees of today's desk: each slip's shape, never its picks.
  const [teasers, setTeasers] = useState<SlipTeaser[]>([])

  // Free for everyone before kickoff; the rest of the desk stays behind Pro (migration 0039).
  const call = pending.find((s) => s.target_odds === 1) ?? null
  const rest = pending.filter((s) => s.target_odds !== 1)

  const load = useCallback(async () => {
    const [ok, ps, slips, locked] = await Promise.all([
      isProUser(),
      getPassState(),
      getSlips(),
      getSlipTeasers(),
    ])
    setPro(ok)
    setTeasers(locked.filter((t) => t.target_odds !== 1).sort(byTier))
    setPass(ps)
    setPending([...slips.pending].sort(byTier))
    setSettled(slips.settled)
    setLabels(await slipLabels([...slips.pending, ...slips.settled]))
  }, [])

  const usePass = useCallback(async () => {
    setRedeeming(true)
    const res = await redeemProPass()
    if (res.ok) await load()
    setRedeeming(false)
  }, [load])

  useFocusEffect(
    useCallback(() => {
      load()
    }, [load])
  )

  const decided = (settled ?? []).filter((s) => s.status === 'won' || s.status === 'lost')
  const won = decided.filter((s) => s.status === 'won').length
  const receipt = yesterdayReceipt(settled ?? [], new Date())

  return (
    <SafeAreaView style={s.root} edges={['top']}>
      <PullRefreshList
        data={settled ?? []}
        onRefresh={load}
        keyExtractor={(sl) => String(sl.id)}
        contentContainerStyle={s.list}
        ListHeaderComponent={
          <View style={s.head}>
            <ScreenHeader
              title={['Daily Slips']}
              sub={
                <>
                  Every morning, from the same model: the Call of the Day — our single strongest
                  call, which lands most days — then The Banker, and accumulators at 3 and 5
                  combined odds. How often a slip lands is decided by its odds, not by how clever
                  we are: short slips win often and pay little, long ones the other way round. We
                  show the trade and you pick. Members see them before kickoff; every slip settles
                  publicly below. If a match is postponed or called off, that leg is void and
                  the slip settles on the rest. No match appears in more than two of a day&apos;s
                  slips, so one result can&apos;t decide them all. Never betting advice.
                </>
              }
            />

            <SectionTitle style={s.h2}>Today</SectionTitle>
            {/* The Call of the Day is free before kickoff for everyone (migration 0039) — the
                only pending slip RLS returns to a signed-out reader, so members and guests
                render the same row here. */}
            {call && (
              <View style={s.stack}>
                <Text style={s.dim}>
                  <Text style={s.strong}>Free for everyone.</Text> Our single
                  strongest call today — one match, no accumulator. It lands about 7 days in
                  10, and every one is scored below, wins and losses alike.
                </Text>
                {/* The screen's one hero block. */}
                <ScaleIn>
                  <SlipCard slip={call} labels={labels} hero />
                </ScaleIn>
              </View>
            )}
            {pro ? (
              rest.length === 0 ? (
                call ? null : (
                  <Text style={s.dim}>
                    No open slips right now — they build each morning when the slate has both
                    predictions and bookmaker odds.
                  </Text>
                )
              ) : (
                <View style={s.stack}>
                  {rest.map((sl, i) => (
                    <Rise key={sl.id} delay={seq.block + stagger(i)}>
                      <SlipCard slip={sl} labels={labels} />
                    </Rise>
                  ))}
                </View>
              )
            ) : (
              <View style={s.stack}>
                <Rise delay={seq.block}>
                  <Block>
                    <Chip tone="pro" label="Pro" />
                    <Text style={s.body}>
                      <Text style={s.strong}>
                        {call
                          ? 'The rest of today’s desk is for members.'
                          : 'Today’s slips are for members.'}
                      </Text>{' '}
                      The next call is the mystery — the past calls are the proof, and the proof is
                      free: every slip is settled in public, wins and losses alike, and the latest are below. Members
                      get tomorrow&apos;s slips and The Banker before kickoff.
                      {/* Only where the store sells it (iOS). Elsewhere there is nothing to buy
                          in the app, so the line would be a dead end - and pointing at the
                          website to pay is not allowed on Google Play. */}
                      {iapAvailable() && ' Unlock membership from the Account tab — no account needed.'}
                    </Text>
                    {pass.signedIn && pass.passes > 0 && (
                      <Button
                        variant="hero"
                        full={false}
                        disabled={redeeming}
                        onPress={usePass}
                        label={redeeming ? 'Unlocking…' : `Use a free Pro pass (${pass.passes} left)`}
                      />
                    )}
                    {pass.signedIn && pass.passes > 0 && (
                      <Text style={s.fine}>
                        24 hours of the full Pro desk — no card, no catch.
                      </Text>
                    )}
                    {!pass.signedIn && (
                      <Text style={s.fine}>
                        {iapAvailable() ? 'Optional: new' : 'New'} accounts get 3 free Pro passes —
                        sign in from the Account tab to use yours.
                      </Text>
                    )}
                    {receipt && (
                      <Text style={s.fine}>
                        Yesterday: {receipt.won} of {receipt.total} members&apos; slip
                        {receipt.total === 1 ? '' : 's'} landed
                        {receipt.winners.length > 0 ? ` — ${receipt.winners.join(', ')}` : ''}.
                        {receipt.publishedAt
                          ? ` Members had ${receipt.total === 1 ? 'it' : 'them'} at ${new Date(
                              receipt.publishedAt
                            ).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.`
                          : ''}
                      </Text>
                    )}
                  </Block>
                </Rise>
                {teasers.map((t, i) => (
                  <Rise key={t.id} delay={seq.block + stagger(i + 1)}>
                    <LockedSlipCard slip={t} />
                  </Rise>
                ))}
              </View>
            )}

            <SectionTitle style={s.h2}>
              The record{' '}
              {decided.length > 0 && (
                <Text style={s.recordTally}>
                  · {won} of {decided.length} landed
                </Text>
              )}
            </SectionTitle>
            {settled !== null && settled.length === 0 && (
              <Text style={s.dim}>
                Nothing settled yet — the record starts with the first slip&apos;s final whistle.
              </Text>
            )}
          </View>
        }
        renderItem={({ item, index }) => (
          <Rise index={index}>
            <SlipCard slip={item} labels={labels} />
          </Rise>
        )}
      />
    </SafeAreaView>
  )
}

// Ordered by how often each tier lands, most-frequent first — the Call of the Day and The
// Banker are the tiers built to win most days, then the accumulators for people who want the
// bigger return. Nothing is retired: the trade is shown, not made for the reader.
const TIER_ORDER: Record<number, number> = { 1: 0, 2: 1, 3: 2, 5: 3, 10: 4, 20: 5, 0: 6 }

function byTier(a: { target_odds: number }, b: { target_odds: number }): number {
  return (TIER_ORDER[a.target_odds] ?? 9) - (TIER_ORDER[b.target_odds] ?? 9)
}

// People feel frequencies, not percentages.
function landsText(p: number): string {
  if (p >= 0.55) return `lands about ${Math.round(p * 7)} days a week`
  if (p >= 0.45) return 'lands about every other day'
  if (p > 0) return `lands about 1 day in ${Math.max(2, Math.round(1 / p))}`
  return 'practically never lands'
}

function slipCopyText(slip: Slip, labels: Map<number, MatchLabel>): string {
  const title = slipTitle(slip.target_odds)
  const legs = slip.legs.map((leg) => {
    const lb = labels.get(leg.match_id)
    return `• ${lb ? `${lb.home} v ${lb.away}` : `Match #${leg.match_id}`} — ${legLabel(leg, lb)} @${leg.book_odds.toFixed(2)} (model ${Math.round(leg.model_p * 100)}%)`
  })
  return [
    `PitchOdds — ${title} · ${slip.combined_odds.toFixed(2)}x combined`,
    ...legs,
    `Model says ${Math.round(slip.model_prob * 100)}% it lands (${Math.round((1 - slip.model_prob) * 100)}% it doesn't).`,
    'https://pitchodds.app/slips — never betting advice',
  ].join('\n')
}

// Slip card: title, status chip, combined odds as the numeral, legs with their result marks,
// and the "lands about N days a week" footer. `hero` renders it as the hero-yellow block.
function SlipCard({ slip, labels, hero = false }: { slip: Slip; labels: Map<number, MatchLabel>; hero?: boolean }) {
  const s = useStyles()
  const T = useTheme()
  const c = toneOf(T, hero ? 'hero' : 'card')
  const router = useRouter()
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    await Clipboard.setStringAsync(slipCopyText(slip, labels))
    track('copy', { what: 'slip' })
    setCopied(true)
    setTimeout(() => setCopied(false), seq.confirm)
  }
  // Won and lost carry the same weight; an open slip is outlined.
  const badge =
    slip.status === 'won'
      ? ({ text: 'WON', tone: 'hit' } as const)
      : slip.status === 'lost'
        ? ({ text: 'LOST', tone: 'miss' } as const)
        : slip.status === 'void'
          ? ({ text: 'VOID', tone: 'pending' } as const)
          : ({ text: 'OPEN', tone: hero ? 'onFill' : 'pending' } as const)
  // A leg whose match was not played is void: the slip settles on the legs that were played.
  const voidLegs = slip.legs.filter((l) => l.result === 'void').length
  return (
    <Block tone={hero ? 'hero' : 'card'} r={hero ? 'lg' : 'md'}>
      <View style={s.cardHead}>
        <View style={s.cardTitleCol}>
          <Label color={c.mut}>{slip.slip_date}</Label>
          <Text style={[s.cardTitle, { color: c.fg }]}>
            {slipTitle(slip.target_odds)}
            {slip.variant === 2 ? ' · B' : ''}
          </Text>
        </View>
        <Chip tone={badge.tone} label={badge.text} />
      </View>
      <View style={s.oddsRow}>
        <Numeral
          value={slip.combined_odds.toFixed(2)}
          unit="x"
          size="lg"
          color={c.fg}
          unitColor={hero ? c.fg : T.faint}
          label={`${slip.combined_odds.toFixed(2)}x`}
        />
        <Button small variant={hero ? 'ghostOnFill' : 'ghost'} full={false} label={copied ? 'Copied ✓' : 'Copy'} onPress={copy} />
      </View>
      <View>
        {slip.legs.map((leg, i) => {
          const lb = labels.get(leg.match_id)
          const mark = leg.result === 'won' ? '✓' : leg.result === 'lost' ? '✗' : leg.result === 'void' ? '–' : '·'
          const markColor = hero ? c.fg : leg.result === 'won' ? T.hit : leg.result === 'lost' ? T.miss : T.mut
          return (
            <Pressable
              key={i}
              style={[s.leg, { borderTopColor: c.bd }]}
              onPress={() => router.push(`/match/${leg.match_id}`)}
            >
              <Text style={[s.legText, { color: c.fg }]} numberOfLines={1}>
                <Text style={[s.mark, { color: markColor }]}>{mark} </Text>
                {lb ? `${lb.home} v ${lb.away}` : `Match #${leg.match_id}`}
                <Text style={{ color: c.mut }}>
                  {' '}
                  — {legLabel(leg, lb)}
                  {leg.result === 'void' ? ' (void)' : ''}
                </Text>
              </Text>
              <Text style={[s.legOdds, { color: c.mut }]}>
                @{leg.book_odds.toFixed(2)} · {Math.round(leg.model_p * 100)}%
              </Text>
            </Pressable>
          )
        })}
      </View>
      <Hairline color={c.bd} />
      {voidLegs > 0 && (
        <Text style={[s.fine, { color: c.mut }]}>
          {voidLegs === 1 ? 'One match was' : `${voidLegs} matches were`} not played, so{' '}
          {voidLegs === 1 ? 'that leg is' : 'those legs are'} void and the slip settles on the
          rest, at their odds.
        </Text>
      )}
      <Text style={[s.fine, { color: c.mut }]}>
        Model probability this slip lands: {Math.round(slip.model_prob * 100)}% · that it
        doesn&apos;t: {Math.round((1 - slip.model_prob) * 100)}% · a slip like this{' '}
        {landsText(slip.model_prob)}
      </Text>
    </Block>
  )
}

// A pending members' slip as a reader without Pro sees it: the tier, the number of legs, the
// real combined odds and the real chance of landing. The picks are not on the device at all
// (the server never sends them), so each leg is a plain locked row: nothing blurred, nothing
// made up. The one action lives in the members block above.
function LockedSlipCard({ slip }: { slip: SlipTeaser }) {
  const s = useStyles()
  const T = useTheme()
  const c = toneOf(T, 'card')
  const title = `${slipTitle(slip.target_odds)}${slip.variant === 2 ? ' · B' : ''}`
  const legs = Math.max(0, slip.legs_count)
  return (
    <Block>
      <View
        accessible
        accessibilityLabel={`${title}, ${legs} leg${legs === 1 ? '' : 's'}, ${slip.combined_odds.toFixed(
          2
        )} combined odds, picks for members`}
        style={s.stack}
      >
        <View style={s.cardHead}>
          <View style={s.cardTitleCol}>
            <Label color={c.mut}>
              {slip.slip_date} · {legs} leg{legs === 1 ? '' : 's'}
            </Label>
            <Text style={[s.cardTitle, { color: c.fg }]}>{title}</Text>
          </View>
          <Chip tone="pro" label="Pro" />
        </View>
        <Numeral
          value={slip.combined_odds.toFixed(2)}
          unit="x"
          size="lg"
          color={c.fg}
          unitColor={T.faint}
          label={`${slip.combined_odds.toFixed(2)}x`}
        />
        <View>
          {Array.from({ length: legs }).map((_, i) => (
            <View key={i} style={[s.leg, { borderTopColor: c.bd }]}>
              <Text style={[s.legText, { color: c.mut }]} numberOfLines={1}>
                Leg {i + 1}
              </Text>
              <Text style={[s.legOdds, { color: c.mut }]}>Members</Text>
            </View>
          ))}
        </View>
        <Hairline color={c.bd} />
        <Text style={[s.fine, { color: c.mut }]}>
          Model probability this slip lands: {Math.round(slip.model_prob * 100)}% · that it
          doesn&apos;t: {Math.round((1 - slip.model_prob) * 100)}% · a slip like this{' '}
          {landsText(slip.model_prob)}
        </Text>
      </View>
    </Block>
  )
}

const useStyles = themed((T) => ({
  root: { flex: 1, backgroundColor: T.page },
  list: { padding: space[4], paddingBottom: space[10], gap: space[3] },
  head: { gap: space[3], paddingTop: space[2] },
  stack: { gap: space[3] },
  h2: { marginTop: space[4] },
  recordTally: { ...typo.bodySm, textTransform: 'none', color: T.mut },
  dim: { ...typo.body, color: T.mut },
  strong: { fontFamily: font.sansBold },
  body: { ...typo.body, color: T.ink },
  fine: { ...typo.bodySm, color: T.mut },
  cardHead: { flexDirection: 'row', alignItems: 'flex-start', gap: space[2] },
  cardTitleCol: { flex: 1, gap: space[1] },
  cardTitle: { ...typo.displaySm },
  oddsRow: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: space[2] },
  leg: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[2],
    borderTopWidth: size.hairline,
    minHeight: size.hit,
  },
  legText: { ...typo.body, flex: 1 },
  mark: { fontFamily: font.sansBold },
  legOdds: { ...typo.bodySm, fontVariant: ['tabular-nums'] },
}))
