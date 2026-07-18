import { useCallback, useEffect, useState } from 'react'
import { FlatList, Image, Pressable, Share, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import Animated, { FadeInDown } from 'react-native-reanimated'
import { useRouter } from 'expo-router'
import * as Haptics from 'expo-haptics'
import { getFixtures, SITE, type Fixture } from '../../lib/api'
import { T } from '../../lib/theme'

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

export default function Mix() {
  // null = still loading — never show "no fixtures" while the request is in flight.
  const [pool, setPool] = useState<Fixture[] | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [size, setSize] = useState<number>(5)
  const [shown, setShown] = useState<Fixture[]>([])
  const router = useRouter()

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
    <SafeAreaView style={styles.root} edges={['top']}>
      <Text style={styles.h1}>The Mix</Text>
      <Text style={styles.sub}>A random slip of fixtures with our calibrated read — never tips</Text>
      <View style={styles.controls}>
        {SIZES.map((n) => (
          <Pressable
            key={n}
            onPress={() => {
              setSize(n)
              reshuffle(pool ?? [], n)
            }}
            style={[styles.sizeBtn, size === n && styles.sizeBtnActive]}
          >
            <Text style={[styles.sizeText, size === n && styles.sizeTextActive]}>{n}</Text>
          </Pressable>
        ))}
        <Pressable onPress={() => reshuffle(pool ?? [], size)} style={styles.shuffle}>
          <Text style={styles.shuffleText}>⤮ Surprise me</Text>
        </Pressable>
      </View>
      <FlatList
        data={shown}
        keyExtractor={(f) => String(f.matchId)}
        contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: 90 }}
        ListEmptyComponent={
          <Text style={styles.empty}>
            {pool === null
              ? loadFailed
                ? 'Couldn’t reach PitchOdds — check your connection and reopen this tab.'
                : 'Loading fixtures…'
              : 'No upcoming fixtures right now.'}
          </Text>
        }
        renderItem={({ item, index }) => {
          const p = item.probabilities
          return (
            <Animated.View entering={FadeInDown.delay(index * 60).springify()}>
              <Pressable
                onPress={() => {
                  Haptics.selectionAsync()
                  router.push(`/match/${item.matchId}`)
                }}
                style={styles.card}
              >
                <Text style={styles.comp} numberOfLines={1}>
                  {item.competition ?? ''}
                </Text>
                <View style={styles.teamRow}>
                  <View style={styles.side}>
                    {item.homeCrest ? <Image source={{ uri: item.homeCrest }} style={styles.crest} /> : null}
                    <Text style={styles.teams} numberOfLines={1}>{item.home}</Text>
                  </View>
                  <Text style={styles.vs}>vs</Text>
                  <View style={[styles.side, styles.sideRight]}>
                    <Text style={[styles.teams, styles.teamRight]} numberOfLines={1}>{item.away}</Text>
                    {item.awayCrest ? <Image source={{ uri: item.awayCrest }} style={styles.crest} /> : null}
                  </View>
                </View>
                <View style={styles.bar}>
                  <View style={{ flex: p.home, backgroundColor: T.home }} />
                  <View style={{ flex: p.draw, backgroundColor: T.draw }} />
                  <View style={{ flex: p.away, backgroundColor: T.away }} />
                </View>
                <View style={styles.leanRow}>
                  <Text style={styles.lean} numberOfLines={1}>
                    {p.home >= p.draw && p.home >= p.away
                      ? (p.home >= 0.5 ? '' : 'Lean: ') + (item.home ?? '') + ' ' + Math.round(p.home * 100) + '%'
                      : p.away >= p.draw
                        ? (p.away >= 0.5 ? '' : 'Lean: ') + (item.away ?? '') + ' ' + Math.round(p.away * 100) + '%'
                        : 'Draw leaning ' + Math.round(p.draw * 100) + '%'}
                  </Text>
                  <Text style={styles.mkts}>
                    O2.5 {Math.round(item.markets.over2_5 * 100)}% · BTTS {Math.round(item.markets.btts * 100)}%
                  </Text>
                </View>
              </Pressable>
            </Animated.View>
          )
        }}
      />
      {shown.length > 0 && (
        <Pressable onPress={share} style={styles.shareBtn}>
          <Text style={styles.shareText}>Share this Mix</Text>
        </Pressable>
      )}
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: T.page },
  h1: { color: T.ink, fontSize: 26, fontWeight: '800', paddingHorizontal: 16, paddingTop: 10 },
  sub: { color: T.mut, fontSize: 12, paddingHorizontal: 16, marginTop: 2 },
  controls: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingTop: 12, alignItems: 'center' },
  sizeBtn: { borderWidth: 1, borderColor: T.border, backgroundColor: T.surface, borderRadius: 999, width: 38, height: 34, alignItems: 'center', justifyContent: 'center' },
  sizeBtnActive: { backgroundColor: T.home, borderColor: T.home },
  sizeText: { color: T.mut, fontWeight: '800', fontSize: 14 },
  sizeTextActive: { color: '#000' },
  shuffle: { borderWidth: 1, borderColor: T.border, backgroundColor: T.surface, borderRadius: 999, paddingHorizontal: 14, height: 34, justifyContent: 'center' },
  shuffleText: { color: T.ink, fontWeight: '700', fontSize: 13 },
  card: { backgroundColor: T.bg, borderColor: T.border, borderWidth: 1, borderRadius: 16, padding: 14, gap: 8 },
  comp: { color: T.mut, fontSize: 10.5, textTransform: 'uppercase', letterSpacing: 1 },
  teamRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  side: { flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 },
  sideRight: { justifyContent: 'flex-end' },
  teamRight: { textAlign: 'right', flexShrink: 1, flex: 0 },
  vs: { color: T.mut, fontSize: 12 },
  crest: { width: 17, height: 17, borderRadius: 3 },
  teams: { color: T.ink, fontSize: 15, fontWeight: '700', flex: 1 },
  leanRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  lean: { color: T.ink, fontSize: 12, fontWeight: '700', flexShrink: 1 },
  mkts: { color: T.mut, fontSize: 11.5 },
  bar: { flexDirection: 'row', height: 8, borderRadius: 4, overflow: 'hidden', backgroundColor: T.surface },
  empty: { color: T.mut, textAlign: 'center', marginTop: 60 },
  shareBtn: { position: 'absolute', bottom: 16, left: 16, right: 16, backgroundColor: T.home, borderRadius: 14, paddingVertical: 14, alignItems: 'center' },
  shareText: { color: '#000', fontSize: 15, fontWeight: '800' },
})
