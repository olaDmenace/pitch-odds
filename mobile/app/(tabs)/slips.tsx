import { useCallback, useState } from 'react'
import { FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useFocusEffect, useRouter } from 'expo-router'
import { Pressable } from 'react-native'
import Animated, { FadeInDown } from 'react-native-reanimated'
import * as Clipboard from 'expo-clipboard'
import { getSlips, legLabel, slipLabels, type MatchLabel, type Slip } from '../../lib/slips'
import { getPassState, isProUser, redeemProPass, type PassState } from '../../lib/pro'
import { T } from '../../lib/theme'

// Daily Slips: today's open slips (Pro — RLS returns none otherwise) + the public settled
// record, wins and losses alike. No purchase surface (Netflix model).
export default function Slips() {
  const [pro, setPro] = useState(false)
  const [pass, setPass] = useState<PassState>({ signedIn: false, passes: 0, activeUntil: null })
  const [redeeming, setRedeeming] = useState(false)
  const [pending, setPending] = useState<Slip[]>([])
  const [settled, setSettled] = useState<Slip[] | null>(null)
  const [labels, setLabels] = useState<Map<number, MatchLabel>>(new Map())
  const [refreshing, setRefreshing] = useState(false)

  // Free for everyone before kickoff; the rest of the desk stays behind Pro (migration 0039).
  const call = pending.find((s) => s.target_odds === 1) ?? null
  const rest = pending.filter((s) => s.target_odds !== 1)

  const load = useCallback(async () => {
    const [ok, ps, slips] = await Promise.all([isProUser(), getPassState(), getSlips()])
    setPro(ok)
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

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <FlatList
        data={settled ?? []}
        keyExtractor={(s) => String(s.id)}
        contentContainerStyle={{ padding: 16, paddingBottom: 40, gap: 10 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            tintColor={T.home}
            onRefresh={async () => {
              setRefreshing(true)
              await load()
              setRefreshing(false)
            }}
          />
        }
        ListHeaderComponent={
          <View style={{ gap: 10 }}>
            <Text style={styles.h1}>Daily Slips</Text>
            <Text style={styles.sub}>
              Every morning, from the same model: the Call of the Day — our single strongest
              call, which lands most days — then The Banker, and accumulators at 3 and 5
              combined odds. How often a slip lands is decided by its odds, not by how clever
              we are: short slips win often and pay little, long ones the other way round. We
              show the trade and you pick. Members see them before kickoff; every slip settles
              publicly below. Never betting advice.
            </Text>

            <Text style={styles.h2}>Today</Text>
            {/* The Call of the Day is free before kickoff for everyone (migration 0039) — the
                only pending slip RLS returns to a signed-out reader, so members and guests
                render the same row here. */}
            {call && (
              <View style={{ gap: 8 }}>
                <Text style={styles.dim}>
                  <Text style={{ fontWeight: '800' }}>Free for everyone.</Text> Our single
                  strongest call today — one match, no accumulator. It lands about 7 days in
                  10, and every one is scored below, wins and losses alike.
                </Text>
                <SlipCard slip={call} labels={labels} />
              </View>
            )}
            {pro ? (
              rest.length === 0 ? (
                call ? null : (
                  <Text style={styles.dim}>
                    No open slips right now — they build each morning when the slate has both
                    predictions and bookmaker odds.
                  </Text>
                )
              ) : (
                <View style={{ gap: 10 }}>
                  {rest.map((s) => (
                    <SlipCard key={s.id} slip={s} labels={labels} />
                  ))}
                </View>
              )
            ) : (
              <View style={styles.teaser}>
                <Text style={styles.body}>
                  <Text style={{ fontWeight: '800' }}>
                    {call
                      ? 'The rest of today’s desk is for members.'
                      : 'Today’s slips are for members.'}
                  </Text>{' '}
                  The next call is the mystery — the past calls are the proof, and the proof is
                  free: every slip ever published settles below, wins and losses alike. Members
                  get tomorrow&apos;s slips and The Banker before kickoff. Unlock membership
                  from the Account tab.
                </Text>
                {pass.signedIn && pass.passes > 0 && (
                  <Pressable onPress={usePass} disabled={redeeming} style={styles.passBtn}>
                    <Text style={styles.passBtnText}>
                      {redeeming ? 'Unlocking…' : `Use a free Pro pass (${pass.passes} left)`}
                    </Text>
                  </Pressable>
                )}
                {pass.signedIn && pass.passes > 0 && (
                  <Text style={styles.passHint}>
                    24 hours of the full Pro desk — no card, no catch.
                  </Text>
                )}
                {!pass.signedIn && (
                  <Text style={styles.passHint}>
                    New accounts get 3 free Pro passes — sign in from the Account tab to use
                    yours.
                  </Text>
                )}
              </View>
            )}

            <Text style={styles.h2}>
              The record{' '}
              {decided.length > 0 && (
                <Text style={styles.recordTally}>
                  · {won} of {decided.length} landed
                </Text>
              )}
            </Text>
            {settled !== null && settled.length === 0 && (
              <Text style={styles.dim}>
                Nothing settled yet — the record starts with the first slip&apos;s final whistle.
              </Text>
            )}
          </View>
        }
        renderItem={({ item, index }) => (
          <Animated.View entering={FadeInDown.delay(Math.min(index, 10) * 40).springify()}>
            <SlipCard slip={item} labels={labels} />
          </Animated.View>
        )}
      />
    </SafeAreaView>
  )
}

// Ordered by how often each tier lands, most-frequent first — the Call of the Day and The
// Banker are the tiers built to win most days, then the accumulators for people who want the
// bigger return. Nothing is retired: the trade is shown, not made for the reader.
const TIER_ORDER: Record<number, number> = { 1: 0, 2: 1, 3: 2, 5: 3, 10: 4, 20: 5, 0: 6 }

function byTier(a: Slip, b: Slip): number {
  return (TIER_ORDER[a.target_odds] ?? 9) - (TIER_ORDER[b.target_odds] ?? 9)
}

function slipTitle(target: number): string {
  if (target === 1) return 'Call of the Day'
  if (target === 2) return 'The Banker'
  return target ? `${target}-odds slip` : 'Best of the day'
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

function SlipCard({ slip, labels }: { slip: Slip; labels: Map<number, MatchLabel> }) {
  const router = useRouter()
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    await Clipboard.setStringAsync(slipCopyText(slip, labels))
    setCopied(true)
    setTimeout(() => setCopied(false), 1600)
  }
  const badge =
    slip.status === 'won'
      ? { text: 'WON', color: T.home }
      : slip.status === 'lost'
        ? { text: 'LOST', color: T.away }
        : { text: 'OPEN', color: T.mut }
  return (
    <View style={styles.card}>
      <View style={styles.cardHead}>
        <Text style={styles.cardTitle}>
          {slipTitle(slip.target_odds)}
          {slip.variant === 2 ? ' · B' : ''}
        </Text>
        <Text style={styles.cardMeta}>
          {slip.combined_odds.toFixed(2)}x · {slip.slip_date}
        </Text>
        <Pressable onPress={copy} style={styles.copyBtn}>
          <Text style={styles.copyText}>{copied ? 'Copied ✓' : 'Copy'}</Text>
        </Pressable>
        <Text style={[styles.badge, { color: badge.color, borderColor: badge.color }]}>
          {badge.text}
        </Text>
      </View>
      {slip.legs.map((leg, i) => {
        const lb = labels.get(leg.match_id)
        const mark = leg.result === 'won' ? '✓' : leg.result === 'lost' ? '✗' : '·'
        const markColor = leg.result === 'won' ? T.home : leg.result === 'lost' ? T.away : T.mut
        return (
          <Pressable
            key={i}
            style={styles.leg}
            onPress={() => router.push(`/match/${leg.match_id}`)}
          >
            <Text style={styles.legText} numberOfLines={1}>
              <Text style={{ color: markColor, fontWeight: '800' }}>{mark} </Text>
              {lb ? `${lb.home} v ${lb.away}` : `Match #${leg.match_id}`}
              <Text style={{ color: T.mut }}> — {legLabel(leg, lb)}</Text>
            </Text>
            <Text style={styles.legOdds}>
              @{leg.book_odds.toFixed(2)} · {Math.round(leg.model_p * 100)}%
            </Text>
          </Pressable>
        )
      })}
      <Text style={styles.fine}>
        Model probability this slip lands: {Math.round(slip.model_prob * 100)}% · that it
        doesn&apos;t: {Math.round((1 - slip.model_prob) * 100)}% · a slip like this{' '}
        {landsText(slip.model_prob)}
      </Text>
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: T.page },
  h1: { color: T.ink, fontSize: 26, fontWeight: '800' },
  sub: { color: T.mut, fontSize: 13, lineHeight: 19 },
  h2: { color: T.ink, fontSize: 16, fontWeight: '800', marginTop: 10 },
  recordTally: { color: T.mut, fontSize: 13, fontWeight: '400' },
  dim: { color: T.mut, fontSize: 13, lineHeight: 19 },
  body: { color: T.ink, fontSize: 13.5, lineHeight: 20 },
  teaser: {
    backgroundColor: T.bg,
    borderColor: T.border,
    borderWidth: 1,
    borderRadius: 14,
    padding: 14,
    gap: 10,
  },
  passBtn: {
    alignSelf: 'flex-start',
    backgroundColor: T.home,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  passBtnText: { color: '#000', fontSize: 13, fontWeight: '700' },
  passHint: { color: T.mut, fontSize: 11.5, lineHeight: 16 },
  card: {
    backgroundColor: T.bg,
    borderColor: T.border,
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
    gap: 6,
  },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardTitle: { color: T.ink, fontSize: 15, fontWeight: '800' },
  cardMeta: { color: T.mut, fontSize: 11.5, flex: 1 },
  copyBtn: {
    borderWidth: 1,
    borderColor: T.border,
    backgroundColor: T.surface,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  copyText: { color: T.mut, fontSize: 10.5, fontWeight: '700' },
  badge: {
    fontSize: 10,
    fontWeight: '800',
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
    overflow: 'hidden',
  },
  leg: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 8,
    borderTopWidth: 1,
    borderTopColor: T.border,
    paddingVertical: 6,
  },
  legText: { color: T.ink, fontSize: 13, flex: 1 },
  legOdds: { color: T.mut, fontSize: 11.5, fontVariant: ['tabular-nums'] },
  fine: { color: T.mut, fontSize: 10.5, borderTopWidth: 1, borderTopColor: T.border, paddingTop: 6 },
})
