import { useCallback, useEffect, useMemo, useState } from 'react'
import { Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import {
  Block,
  Button,
  CardSkeletons,
  Chip,
  Crest,
  EmptyState,
  Label,
  Numeral,
  PullRefreshList,
  Rise,
  ScaleIn,
  ScreenHeader,
  toneOf,
} from '../../components/ui'
import { lean1x2 } from '../../lib/lean'
import { dur, seq } from '../../lib/motion'
import { supabase } from '../../lib/supabaseMobile'
import { size, space, themed, tick, type as typo, useTheme } from '../../lib/theme'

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

type Item = { kind: 'day'; key: string; label: string } | { kind: 'row'; r: Row }

export default function Results() {
  const s = useStyles()
  const T = useTheme()
  const [rows, setRows] = useState<Row[] | null>(null)
  const [hitRate, setHitRate] = useState<number | null>(null)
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

  // Grouped by day: one flat list with a header row before each day's results, so every row
  // (header or card) keeps its place in the entrance stagger.
  const items = useMemo(() => {
    const out: Item[] = []
    let last = ''
    for (const r of rows ?? []) {
      const d = new Date(r.utc_date)
      const key = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}` // local day
      if (key !== last) {
        last = key
        out.push({
          kind: 'day',
          key,
          label: d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' }),
        })
      }
      out.push({ kind: 'row', r })
    }
    return out
  }, [rows])

  return (
    <SafeAreaView style={s.root} edges={['top']}>
      <PullRefreshList
        data={items}
        onRefresh={load}
        keyExtractor={(it) => (it.kind === 'day' ? `day-${it.key}` : String(it.r.match_id))}
        contentContainerStyle={s.list}
        ListHeaderComponent={
          <View style={s.head}>
            <ScreenHeader title={['Results']} sub="Every prediction scored — hits and misses alike" />
            {hitRate != null && <HitRate rate={hitRate} />}
            {(rows ?? []).length > 0 && <TickGrid rows={rows ?? []} />}
          </View>
        }
        ListEmptyComponent={
          rows === null ? (
            <CardSkeletons label="Loading the record…" />
          ) : (
            <EmptyState text="No resolved predictions yet." />
          )
        }
        renderItem={({ item, index }) => (
          <Rise index={index}>
            {item.kind === 'day' ? <Label style={s.day}>{item.label}</Label> : <ResultCard r={item.r} />}
          </Rise>
        )}
        ListFooterComponent={
          (rows ?? []).length >= limit ? (
            <Button label="Load more" variant="ghost" onPress={() => setLimit(limit + 30)} />
          ) : null
        }
      />
    </SafeAreaView>
  )
}

// The screen's one hero block: the 1X2 hit rate, counting up.
function HitRate({ rate }: { rate: number }) {
  const T = useTheme()
  const c = toneOf(T, 'hero')
  return (
    <ScaleIn>
      <Block tone="hero" r="lg">
        <Label color={c.mut}>1X2 hit rate</Label>
        <Numeral value={Math.round(rate * 100)} unit="%" size="xl" color={c.fg} unitColor={c.fg} countUp delay={seq.heroData} />
      </Block>
    </ScaleIn>
  )
}

// Tick grid of the loaded calls, newest first: hit and miss at the same size and weight.
// Fills left to right, 10 ms per tick, capped so the whole grid lands inside the data time.
function TickGrid({ rows }: { rows: Row[] }) {
  const s = useStyles()
  const T = useTheme()
  const hits = rows.filter((r) => r.hit_1x2).length
  return (
    <Rise delay={seq.block * 2}>
      <Block>
        <Label>Last {rows.length} calls</Label>
        <View
          style={s.grid}
          accessible
          accessibilityRole="image"
          accessibilityLabel={`${hits} hits and ${rows.length - hits} misses in the last ${rows.length} calls`}
        >
          {rows.map((r, i) => (
            <Rise key={r.match_id} delay={Math.min(i * seq.gridTick, dur.data)}>
              <View style={[s.gridTick, { backgroundColor: r.hit_1x2 ? T.hit : T.miss }]} />
            </Rise>
          ))}
        </View>
      </Block>
    </Rise>
  )
}

function Call({ label, ok }: { label: string; ok: boolean }) {
  return <Chip tone={ok ? 'hit' : 'miss'} label={`${label} ${ok ? '✓' : '✕'}`} />
}

function ResultCard({ r }: { r: Row }) {
  const s = useStyles()
  // The call that was shown and scored: with no clear favourite it was "too close to call",
  // which the record counts as landed when the match is drawn. Naming the bare top side here
  // made a 0-0 read as a correct call that the away team would win.
  const lean = lean1x2(r.p_home, r.p_draw, r.p_away)
  const picked = lean.side === 'home' ? r.home : lean.side === 'away' ? r.away : 'Draw'
  const total = r.home_goals + r.away_goals
  const overCalled = r.p_over_25 >= 0.5
  const overHit = overCalled ? total >= 3 : total < 3
  const btts = r.home_goals > 0 && r.away_goals > 0
  const bttsCalled = r.p_btts_yes >= 0.5
  const bttsHit = bttsCalled ? btts : !btts
  return (
    <Block>
      <View style={s.scoreRow}>
        <View style={s.teams}>
          <View style={s.teamLine}>
            <Crest uri={r.homeCrest} />
            <Text style={s.team} numberOfLines={1}>
              {r.home}
            </Text>
          </View>
          <View style={s.teamLine}>
            <Crest uri={r.awayCrest} />
            <Text style={s.team} numberOfLines={1}>
              {r.away}
            </Text>
          </View>
        </View>
        <Numeral value={`${r.home_goals}–${r.away_goals}`} size="display" label={`${r.home} ${r.home_goals}, ${r.away} ${r.away_goals}`} />
      </View>
      <Text style={s.pick} numberOfLines={1}>
        {lean.tight
          ? 'PitchOdds called it too close to call (scored as a draw)'
          : `PitchOdds called ${picked} (${Math.round(lean.p * 100)}%)`}
      </Text>
      {/* One verdict chip per market — a wrong 1X2 call must not read as "missed everything"
          when the goals calls landed (real tester feedback). */}
      <View style={s.callsRow}>
        <Call
          label={lean.tight ? 'Too close · draw' : picked === 'Draw' ? 'Draw' : `${picked} win`}
          ok={r.hit_1x2}
        />
        <Call label={overCalled ? 'Over 2.5' : 'Under 2.5'} ok={overHit} />
        <Call label={bttsCalled ? 'BTTS yes' : 'BTTS no'} ok={bttsHit} />
      </View>
    </Block>
  )
}

const useStyles = themed((T) => ({
  root: { flex: 1, backgroundColor: T.page },
  list: { padding: space[4], gap: space[3] },
  head: { gap: space[3], paddingTop: space[2] },
  day: { marginTop: space[3] },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: tick.gap },
  gridTick: { width: tick.w * 2, height: tick.md },
  scoreRow: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
  teams: { flex: 1, gap: space[2] },
  teamLine: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
  team: { ...typo.team, color: T.ink, flexShrink: 1 },
  pick: { ...typo.bodySm, color: T.mut },
  callsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2], minHeight: size.chip },
}))
