import { useCallback, useEffect, useState } from 'react'
import { FlatList, Share, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import * as Haptics from 'expo-haptics'
import { useFocusEffect, useRouter } from 'expo-router'
import { FixtureRow } from '../../components/FixtureCard'
import { Button, CardSkeletons, EmptyState, ErrorState, ScreenHeader, Segmented } from '../../components/ui'
import { getFixtures, SITE, type Fixture } from '../../lib/api'
import { iapAvailable } from '../../lib/iap'
import { isProUser } from '../../lib/pro'
import type { Pick } from '../../lib/lean'
import { size, space, themed, type as typo } from '../../lib/theme'
import { track } from '../../lib/track'

// The Mix, natively: a random handful of upcoming fixtures with our calibrated read.
// Reshuffle with haptics; share via the native sheet. Not tips, never betting advice.
const SIZES = [3, 5, 7] as const
// Without Pro the Mix is a set of two (owner decision 2026-12-09); the larger sets are a Pro
// feature and show as locked options that lead to the Account tab.
const FREE_SIZE = 2
const PRO_DEFAULT = 5

function pick(pool: Fixture[], n: number): Fixture[] {
  const copy = [...pool]
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy.slice(0, n)
}

// The Mix's own read of a fixture: the single most likely outcome. Short of a majority it is
// worded as a narrow pick, so a 40 percent side never reads like a favourite.
function mixPick(f: Fixture): Pick {
  const p = f.probabilities
  const word = (x: number) => (x >= 0.5 ? 'Pick: ' : 'Narrow pick: ')
  if (p.home >= p.draw && p.home >= p.away) return { side: 'home', p: p.home, label: word(p.home) + (f.home ?? '') }
  if (p.away >= p.draw) return { side: 'away', p: p.away, label: word(p.away) + (f.away ?? '') }
  return { side: 'draw', p: p.draw, label: 'Narrow pick: Draw' }
}

export default function Mix() {
  const s = useStyles()
  // null = still loading — never show "no fixtures" while the request is in flight.
  const [pool, setPool] = useState<Fixture[] | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [pro, setPro] = useState(false)
  const [size, setSize] = useState<number>(FREE_SIZE)
  const [shown, setShown] = useState<Fixture[]>([])
  const router = useRouter()

  const reshuffle = useCallback(
    (p: Fixture[], n: number) => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)
      setShown(pick(p, n))
      track('mix_shuffle', { size: n })
    },
    []
  )

  useEffect(() => {
    // Entitlement first, so a member never sees the two-match set flash before their own.
    Promise.all([getFixtures(), isProUser()])
      .then(([f, ok]) => {
        const n = ok ? PRO_DEFAULT : FREE_SIZE
        setPro(ok)
        setSize(n)
        setPool(f)
        setShown(pick(f, n))
        setLoadFailed(false)
      })
      .catch(() => setLoadFailed(true))
  }, [])

  // Membership can change while the tab is alive (a purchase or a pass on another tab).
  useFocusEffect(
    useCallback(() => {
      let stop = false
      isProUser().then((ok) => {
        if (stop || ok === pro) return
        const n = ok ? PRO_DEFAULT : FREE_SIZE
        setPro(ok)
        setSize(n)
        if (pool) setShown(pick(pool, n))
      })
      return () => {
        stop = true
      }
    }, [pro, pool])
  )

  const options = pro
    ? SIZES.map((n) => ({ key: n as number, label: String(n) }))
    : [
        { key: FREE_SIZE as number, label: String(FREE_SIZE) },
        ...SIZES.map((n) => ({ key: n as number, label: `${n} · Pro` })),
      ]

  const share = async () => {
    const lines = shown.map((f) => {
      const p = f.probabilities
      const lean =
        p.home >= p.draw && p.home >= p.away
          ? `${f.home} ${Math.round(p.home * 100)}%`
          : p.away >= p.draw
            ? `${f.away} ${Math.round(p.away * 100)}%`
            : `Draw ${Math.round(p.draw * 100)}%`
      return `⚽ ${f.home} vs ${f.away} — ${lean}`
    })
    await Share.share({
      message: `My PitchOdds Mix:\n${lines.join('\n')}\n\nCalibrated probabilities, not tips → ${SITE}/mix`,
    })
  }

  return (
    <SafeAreaView style={s.root} edges={['top']}>
      <FlatList
        data={shown}
        keyExtractor={(f) => String(f.matchId)}
        contentContainerStyle={s.list}
        ListHeaderComponent={
          <View style={s.head}>
            <ScreenHeader title={['The Mix']} sub="A random slip of fixtures, with our pick and its probability on each" />
            <View style={s.controls}>
              <Segmented
                style={s.seg}
                options={options}
                value={size}
                onChange={(n) => {
                  // A locked size is not selected: it opens the Account tab instead.
                  if (!pro && n !== FREE_SIZE) {
                    track('gate', { what: 'mix_size', size: n })
                    router.push('/account')
                    return
                  }
                  setSize(n)
                  reshuffle(pool ?? [], n)
                }}
              />
              <Button
                label="⤮ Surprise me"
                variant="ghost"
                full={false}
                haptic={false}
                onPress={() => reshuffle(pool ?? [], size)}
                style={s.shuffle}
              />
            </View>
            {!pro && pool !== null && (
              <Text style={s.fine} accessibilityRole="link" onPress={() => router.push('/account')}>
                Sets of {SIZES.join(', ')} are a Pro feature.{' '}
                {iapAvailable()
                  ? 'See membership on the Account tab — no account needed.'
                  : 'New accounts get 3 free Pro passes — sign in on the Account tab.'}
              </Text>
            )}
          </View>
        }
        ListEmptyComponent={
          pool === null ? (
            loadFailed ? (
              <ErrorState text="Couldn’t reach PitchOdds — check your connection and reopen this tab." />
            ) : (
              <CardSkeletons count={3} label="Loading fixtures…" />
            )
          ) : (
            <EmptyState text="No upcoming fixtures right now." />
          )
        }
        renderItem={({ item, index }) => <FixtureRow f={item} index={index} pick={mixPick(item)} />}
      />
      {shown.length > 0 && (
        <View style={s.shareBar}>
          <Button label="Share this Mix" variant="signal" onPress={share} />
        </View>
      )}
    </SafeAreaView>
  )
}

const useStyles = themed((T) => ({
  root: { flex: 1, backgroundColor: T.page },
  list: { padding: space[4], gap: space[3], paddingBottom: size.button + space[8] },
  head: { gap: space[3], paddingTop: space[2] },
  controls: { flexDirection: 'row', gap: space[2], alignItems: 'center' },
  seg: { flex: 1 },
  shuffle: { flexShrink: 0 },
  fine: { ...typo.bodySm, color: T.mut },
  shareBar: { position: 'absolute', bottom: space[4], left: space[4], right: space[4] },
}))
