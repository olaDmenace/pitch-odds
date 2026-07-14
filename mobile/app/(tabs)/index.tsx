import { useCallback, useEffect, useState } from 'react'
import { FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import Animated, { FadeInDown } from 'react-native-reanimated'
import { T } from '../../lib/theme'

// Native fixtures list v1: our public API, staggered entrance, pull-to-refresh.
// League filter chips + match detail navigation land in the next phase.
const SITE = 'https://pitch-odds.vercel.app'

type Fixture = {
  matchId: number
  competition: string | null
  utcDate: string
  home: string | null
  away: string | null
  probabilities: { home: number; draw: number; away: number }
}

export default function Fixtures() {
  const [fixtures, setFixtures] = useState<Fixture[] | null>(null)
  const [refreshing, setRefreshing] = useState(false)

  const load = useCallback(async () => {
    try {
      const res = await fetch(`${SITE}/api/v1/fixtures`)
      const body = await res.json()
      setFixtures(body.fixtures ?? [])
    } catch {
      setFixtures([])
    }
  }, [])
  useEffect(() => {
    load()
  }, [load])

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <Text style={styles.h1}>
        Pitch<Text style={{ color: T.home }}>Odds</Text>
      </Text>
      <Text style={styles.sub}>Calibrated probabilities · never betting advice</Text>
      <FlatList
        data={fixtures ?? []}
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
          <Text style={styles.empty}>
            {fixtures === null ? 'Loading fixtures…' : 'No upcoming fixtures right now.'}
          </Text>
        }
        renderItem={({ item, index }) => (
          <Animated.View entering={FadeInDown.delay(Math.min(index, 12) * 40).springify()}>
            <FixtureCard f={item} />
          </Animated.View>
        )}
      />
    </SafeAreaView>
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
        </Text>
      </View>
      <Text style={styles.teams} numberOfLines={1}>
        {f.home} <Text style={{ color: T.mut }}>vs</Text> {f.away}
      </Text>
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
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: T.page },
  h1: { color: T.ink, fontSize: 26, fontWeight: '800', paddingHorizontal: 16, paddingTop: 10 },
  sub: { color: T.mut, fontSize: 12, paddingHorizontal: 16, marginTop: 2 },
  card: { backgroundColor: T.bg, borderColor: T.border, borderWidth: 1, borderRadius: 16, padding: 14, gap: 9 },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  comp: { color: T.mut, fontSize: 11, textTransform: 'uppercase', letterSpacing: 1, flex: 1 },
  when: { color: T.mut, fontSize: 11 },
  teams: { color: T.ink, fontSize: 15, fontWeight: '700' },
  bar: { flexDirection: 'row', height: 8, borderRadius: 4, overflow: 'hidden', backgroundColor: T.surface },
  pcts: { flexDirection: 'row', justifyContent: 'space-between' },
  pct: { fontSize: 12, fontWeight: '800' },
  empty: { color: T.mut, textAlign: 'center', marginTop: 60 },
})
