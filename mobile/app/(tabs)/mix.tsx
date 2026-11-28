import { useCallback, useEffect, useState } from 'react'
import { FlatList, Share, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import * as Haptics from 'expo-haptics'
import { FixtureRow } from '../../components/FixtureCard'
import { Button, CardSkeletons, EmptyState, ErrorState, ScreenHeader, Segmented } from '../../components/ui'
import { getFixtures, SITE, type Fixture } from '../../lib/api'
import type { Pick } from '../../lib/lean'
import { size, space, themed } from '../../lib/theme'

// The Mix, natively: a random handful of upcoming fixtures with our calibrated read.
// Reshuffle with haptics; share via the native sheet. Not tips, never betting advice.
const SIZES = [3, 5, 7] as const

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
  const [size, setSize] = useState<number>(5)
  const [shown, setShown] = useState<Fixture[]>([])

  const reshuffle = useCallback(
    (p: Fixture[], n: number) => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)
      setShown(pick(p, n))
    },
    []
  )

  useEffect(() => {
    getFixtures()
      .then((f) => {
        setPool(f)
        setShown(pick(f, 5))
        setLoadFailed(false)
      })
      .catch(() => setLoadFailed(true))
  }, [])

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
                options={SIZES.map((n) => ({ key: n as number, label: String(n) }))}
                value={size}
                onChange={(n) => {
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
  shareBar: { position: 'absolute', bottom: space[4], left: space[4], right: space[4] },
}))
