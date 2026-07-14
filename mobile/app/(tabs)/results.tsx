import { useCallback, useEffect, useState } from 'react'
import { FlatList, Image, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import Animated, { FadeInDown } from 'react-native-reanimated'
import { supabase } from '../../lib/supabaseMobile'
import { T } from '../../lib/theme'

// Live track record, natively: recent scored predictions with hit/miss — the honesty page.
// Reads the same anon-visible tables as the website (prediction_scores + matches + teams).
type Row = {
  match_id: number
  p_home: number
  p_draw: number
  p_away: number
  home_goals: number
  away_goals: number
  hit_1x2: boolean
  p_over_25: number
  p_btts_yes: number
  utc_date: string
  home: string
  away: string
  homeCrest: string | null
  awayCrest: string | null
}

export default function Results() {
  const [rows, setRows] = useState<Row[] | null>(null)
  const [hitRate, setHitRate] = useState<number | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [limit, setLimit] = useState(30)

  const load = useCallback(async () => {
    try {
      const { data: scores } = await supabase
        .from('prediction_scores')
        .select('match_id, p_home, p_draw, p_away, p_over_25, p_btts_yes, home_goals, away_goals, hit_1x2, utc_date')
        .order('utc_date', { ascending: false })
        .limit(limit)
      const all = scores ?? []
      const { count: total } = await supabase
        .from('prediction_scores')
        .select('id', { count: 'exact', head: true })
      const { count: hits } = await supabase
        .from('prediction_scores')
        .select('id', { count: 'exact', head: true })
        .eq('hit_1x2', true)
      if (total && hits != null) setHitRate(hits / total)

      const ids = all.map((s) => s.match_id)
      const { data: matches } = await supabase
        .from('matches')
        .select('id, home_team_id, away_team_id')
        .in('id', ids)
      const teamIds = [
        ...new Set((matches ?? []).flatMap((m) => [m.home_team_id, m.away_team_id])),
      ].filter(Boolean)
      const { data: teams } = await supabase
        .from('teams')
        .select('id, name, short_name, crest_url')
        .in('id', teamIds)
      const nameOf = new Map((teams ?? []).map((t) => [t.id, t.short_name ?? t.name]))
      const crestOf = new Map((teams ?? []).map((t) => [t.id, t.crest_url ?? null]))
      const byMatch = new Map((matches ?? []).map((m) => [m.id, m]))
      setRows(
        all.map((s) => {
          const m = byMatch.get(s.match_id)
          return {
            ...s,
            home: nameOf.get(m?.home_team_id) ?? '?',
            away: nameOf.get(m?.away_team_id) ?? '?',
            homeCrest: crestOf.get(m?.home_team_id) ?? null,
            awayCrest: crestOf.get(m?.away_team_id) ?? null,
          }
        })
      )
    } catch {
      setRows([])
    }
  }, [limit])
  useEffect(() => {
    load()
  }, [load])

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <Text style={styles.h1}>Results</Text>
      <Text style={styles.sub}>
        Every prediction scored — hits and misses alike
        {hitRate != null ? ` · 1X2 hit rate ${Math.round(hitRate * 100)}%` : ''}
      </Text>
      <FlatList
        data={rows ?? []}
        keyExtractor={(r) => String(r.match_id)}
        contentContainerStyle={{ padding: 16, gap: 8 }}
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
            {rows === null ? 'Loading the record…' : 'No resolved predictions yet.'}
          </Text>
        }
        renderItem={({ item, index }) => (
          <Animated.View entering={FadeInDown.delay(Math.min(index, 10) * 35).springify()}>
            <ResultCard r={item} />
          </Animated.View>
        )}
        ListFooterComponent={
          (rows ?? []).length >= limit ? (
            <Pressable onPress={() => setLimit(limit + 30)} style={styles.more}>
              <Text style={styles.moreText}>Load more</Text>
            </Pressable>
          ) : null
        }
      />
    </SafeAreaView>
  )
}

function Call({ label, ok }: { label: string; ok: boolean }) {
  return (
    <Text style={[styles.call, { color: ok ? T.home : T.away, borderColor: ok ? T.home : T.away }]}>
      {label} {ok ? '\u2713' : '\u2715'}
    </Text>
  )
}

function ResultCard({ r }: { r: Row }) {
  const picked =
    r.p_home >= r.p_draw && r.p_home >= r.p_away ? r.home : r.p_away >= r.p_draw ? r.away : 'Draw'
  const total = r.home_goals + r.away_goals
  const overCalled = r.p_over_25 >= 0.5
  const overHit = overCalled ? total >= 3 : total < 3
  const btts = r.home_goals > 0 && r.away_goals > 0
  const bttsCalled = r.p_btts_yes >= 0.5
  const bttsHit = bttsCalled ? btts : !btts
  return (
    <View style={styles.card}>
      <View style={{ flex: 1, gap: 3 }}>
        <Text style={styles.score} numberOfLines={1}>
          {r.home}{' '}
          <Text style={styles.goals}>
            {r.home_goals}–{r.away_goals}
          </Text>{' '}
          {r.away}
        </Text>
        <Text style={styles.pick} numberOfLines={1}>
          Model leaned {picked} ({Math.round(Math.max(r.p_home, r.p_draw, r.p_away) * 100)}%)
        </Text>
        <View style={styles.callsRow}>
          <Call label={overCalled ? 'Over 2.5' : 'Under 2.5'} ok={overHit} />
          <Call label={bttsCalled ? 'BTTS yes' : 'BTTS no'} ok={bttsHit} />
        </View>
      </View>
      <View
        style={[
          styles.badge,
          {
            backgroundColor: r.hit_1x2 ? T.home : 'transparent',
            borderColor: r.hit_1x2 ? T.home : T.away,
          },
        ]}
      >
        <Text style={{ color: r.hit_1x2 ? '#000' : T.away, fontWeight: '900', fontSize: 13 }}>
          {r.hit_1x2 ? '✓' : '✕'}
        </Text>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: T.page },
  h1: { color: T.ink, fontSize: 26, fontWeight: '800', paddingHorizontal: 16, paddingTop: 10 },
  sub: { color: T.mut, fontSize: 12, paddingHorizontal: 16, marginTop: 2 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: T.bg,
    borderColor: T.border,
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
  },
  score: { color: T.ink, fontSize: 14, fontWeight: '700' },
  goals: { color: T.home, fontWeight: '900' },
  pick: { color: T.mut, fontSize: 12 },
  badge: {
    width: 30,
    height: 30,
    borderRadius: 8,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  callsRow: { flexDirection: 'row', gap: 6, marginTop: 2 },
  call: { fontSize: 10.5, fontWeight: '800', borderWidth: 1, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2, overflow: 'hidden' },
  more: { marginTop: 8, alignItems: 'center', paddingVertical: 10, borderWidth: 1, borderColor: T.border, borderRadius: 12, backgroundColor: T.surface },
  moreText: { color: T.mut, fontWeight: '700', fontSize: 13 },
  empty: { color: T.mut, textAlign: 'center', marginTop: 60 },
})
