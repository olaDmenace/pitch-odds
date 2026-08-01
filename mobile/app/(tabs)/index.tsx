import { useCallback, useEffect, useMemo, useState } from 'react'
import { FlatList, Image, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import Animated, { FadeInDown } from 'react-native-reanimated'
import { useRouter } from 'expo-router'
import * as Haptics from 'expo-haptics'
import { getFixturesFeed, type Fixture, type NextFixture } from '../../lib/api'
import { liveNow, type LiveNowItem } from '../../lib/live'
import { T } from '../../lib/theme'

// Native fixtures: league chips filter, staggered entrances, pull-to-refresh, tap -> detail.
export default function Fixtures() {
  const [fixtures, setFixtures] = useState<Fixture[] | null>(null)
  const [nextUp, setNextUp] = useState<NextFixture | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [league, setLeague] = useState<number | 'all'>('all')
  const [query, setQuery] = useState('')
  const [refreshing, setRefreshing] = useState(false)
  const router = useRouter()

  const load = useCallback(async () => {
    try {
      const feed = await getFixturesFeed()
      setFixtures(feed.fixtures)
      setNextUp(feed.next)
      setLoadFailed(false)
    } catch {
      // Keep whatever we already have; an unreachable server is NOT an empty slate.
      setLoadFailed(true)
    }
  }, [])
  useEffect(() => {
    load()
  }, [load])

  const [live, setLive] = useState<LiveNowItem[]>([])
  useEffect(() => {
    let stop = false
    const tick = () => liveNow().then((l) => !stop && setLive(l)).catch(() => {})
    tick()
    const t = setInterval(tick, 60_000)
    return () => {
      stop = true
      clearInterval(t)
    }
  }, [])

  const leagues = useMemo(() => {
    const seen = new Map<number, string>()
    for (const f of fixtures ?? []) if (f.competition) seen.set(f.competitionId, f.competition)
    return [...seen.entries()]
  }, [fixtures])
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    return (fixtures ?? []).filter(
      (f) =>
        (league === 'all' || f.competitionId === league) &&
        (!q ||
          f.home?.toLowerCase().includes(q) ||
          f.away?.toLowerCase().includes(q) ||
          f.competition?.toLowerCase().includes(q))
    )
  }, [fixtures, league, query])

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <Text style={styles.h1}>
        Pitch<Text style={{ color: T.home }}>Odds</Text>
      </Text>
      <Text style={styles.sub}>Calibrated probabilities · never betting advice</Text>
      <TextInput
        value={query}
        onChangeText={setQuery}
        placeholder="Search teams or leagues…"
        placeholderTextColor={T.mut}
        style={styles.search}
        autoCorrect={false}
      />
      {live.length > 0 && (
        <View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
            {live.map((l) => (
              <Pressable key={l.match_id} style={styles.liveChip} onPress={() => router.push(`/match/${l.match_id}`)}>
                <Text style={styles.liveChipText}>
                  <Text style={{ color: T.home }}>● </Text>
                  {l.home} {l.home_goals}–{l.away_goals} {l.away}
                  <Text style={{ color: T.mut }}>
                    {'  '}
                    {l.status === 'PAUSED' ? 'HT' : l.minute_est != null ? `~${l.minute_est}′` : 'LIVE'}
                  </Text>
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      )}
      <View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          <Chip label="All" active={league === 'all'} onPress={() => setLeague('all')} />
          {leagues.map(([id, name]) => (
            <Chip key={id} label={name} active={league === id} onPress={() => setLeague(id)} />
          ))}
        </ScrollView>
      </View>
      <FlatList
        data={shown}
        keyExtractor={(f) => String(f.matchId)}
        contentContainerStyle={{ padding: 16, gap: 10 }}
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
        ListEmptyComponent={
          loadFailed && fixtures === null ? (
            <View style={{ alignItems: 'center', gap: 10 }}>
              <Text style={styles.empty}>
                Couldn&apos;t reach PitchOdds — check your connection.
              </Text>
              <Pressable
                onPress={load}
                style={{
                  borderColor: T.home,
                  borderWidth: 1,
                  borderRadius: 999,
                  paddingHorizontal: 16,
                  paddingVertical: 8,
                }}
              >
                <Text style={{ color: T.home, fontWeight: '700', fontSize: 13 }}>Retry</Text>
              </Pressable>
            </View>
          ) : (
            <Text style={styles.empty}>
              {fixtures === null
                ? 'Loading fixtures…'
                : nextUp
                  ? `Season break — next fixtures ${new Date(nextUp.utcDate).toLocaleDateString(
                      'en-GB',
                      { weekday: 'long', day: 'numeric', month: 'long' }
                    )}${nextUp.competition ? ` (${nextUp.competition})` : ''}. The record stays open meanwhile.`
                  : 'No upcoming fixtures right now.'}
            </Text>
          )
        }
        renderItem={({ item, index }) => (
          <Animated.View entering={FadeInDown.delay(Math.min(index, 12) * 40).springify()}>
            <Pressable
              onPress={() => {
                Haptics.selectionAsync()
                router.push(`/match/${item.matchId}`)
              }}
            >
              <FixtureCard f={item} />
            </Pressable>
          </Animated.View>
        )}
      />
    </SafeAreaView>
  )
}

function Chip({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={() => {
        Haptics.selectionAsync()
        onPress()
      }}
      style={[styles.chip, active && styles.chipActive]}
    >
      <Text style={[styles.chipText, active && styles.chipTextActive]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  )
}

function FixtureCard({ f }: { f: Fixture }) {
  const p = f.probabilities
  const when = new Date(f.utcDate)
  return (
    <View style={styles.card}>
      <View style={styles.cardTop}>
        <Text style={styles.comp} numberOfLines={1}>{f.competition ?? ''}</Text>
        <Text style={styles.when}>
          {when.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}
          {'  '}
          {when.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
        </Text>
      </View>
      <View style={styles.teamRow}>
        <View style={styles.side}>
          {f.homeCrest ? <Image source={{ uri: f.homeCrest }} style={styles.crest} /> : null}
          <Text style={styles.teams} numberOfLines={1}>{f.home}</Text>
        </View>
        <Text style={styles.vs}>vs</Text>
        <View style={[styles.side, styles.sideRight]}>
          <Text style={[styles.teams, styles.teamRight]} numberOfLines={1}>{f.away}</Text>
          {f.awayCrest ? <Image source={{ uri: f.awayCrest }} style={styles.crest} /> : null}
        </View>
      </View>
      <View style={styles.bar}>
        <View style={{ flex: p.home, backgroundColor: T.home }} />
        <View style={{ flex: p.draw, backgroundColor: T.draw }} />
        <View style={{ flex: p.away, backgroundColor: T.away }} />
      </View>
      <View style={styles.pcts}>
        <Text style={[styles.pct, { color: T.home }]}>{Math.round(p.home * 100)}%</Text>
        <Text style={[styles.pct, { color: T.draw }]}>{Math.round(p.draw * 100)}%</Text>
        <Text style={[styles.pct, { color: T.away }]}>{Math.round(p.away * 100)}%</Text>
      </View>
      <Text style={styles.mkts}>
        O2.5 {Math.round(f.markets.over2_5 * 100)}% · BTTS {Math.round(f.markets.btts * 100)}%
      </Text>
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: T.page },
  h1: { color: T.ink, fontSize: 26, fontWeight: '800', paddingHorizontal: 16, paddingTop: 10 },
  sub: { color: T.mut, fontSize: 12, paddingHorizontal: 16, marginTop: 2 },
  search: { marginHorizontal: 16, marginTop: 12, backgroundColor: T.surface, borderColor: T.border, borderWidth: 1, borderRadius: 12, color: T.ink, paddingHorizontal: 14, paddingVertical: 9, fontSize: 14 },
  chips: { gap: 8, paddingHorizontal: 16, paddingTop: 10, paddingBottom: 2 },
  liveChip: {
    borderWidth: 1,
    borderColor: T.home,
    backgroundColor: T.bg,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  liveChipText: { color: T.ink, fontSize: 13, fontWeight: '700' },
  chip: { borderWidth: 1, borderColor: T.border, backgroundColor: T.surface, borderRadius: 999, paddingHorizontal: 13, paddingVertical: 7, maxWidth: 190 },
  chipActive: { backgroundColor: T.home, borderColor: T.home },
  chipText: { color: T.mut, fontSize: 13, fontWeight: '700' },
  chipTextActive: { color: '#000' },
  card: { backgroundColor: T.bg, borderColor: T.border, borderWidth: 1, borderRadius: 16, padding: 14, gap: 9 },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  comp: { color: T.mut, fontSize: 11, textTransform: 'uppercase', letterSpacing: 1, flex: 1 },
  when: { color: T.mut, fontSize: 11 },
  teamRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  side: { flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 },
  sideRight: { justifyContent: 'flex-end' },
  teamRight: { textAlign: 'right', flexShrink: 1, flex: 0 },
  vs: { color: T.mut, fontSize: 12 },
  crest: { width: 18, height: 18, borderRadius: 3 },
  teams: { color: T.ink, fontSize: 15, fontWeight: '700', flex: 1 },
  mkts: { color: T.mut, fontSize: 11.5 },
  bar: { flexDirection: 'row', height: 8, borderRadius: 4, overflow: 'hidden', backgroundColor: T.surface },
  pcts: { flexDirection: 'row', justifyContent: 'space-between' },
  pct: { fontSize: 12, fontWeight: '800' },
  empty: { color: T.mut, textAlign: 'center', marginTop: 60 },
})
