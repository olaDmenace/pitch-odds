import { useCallback, useEffect, useMemo, useState } from 'react'
import { FlatList, RefreshControl, ScrollView, Text, TextInput, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useRouter } from 'expo-router'
import * as Haptics from 'expo-haptics'
import FixtureCard from '../../components/FixtureCard'
import {
  Block,
  Button,
  CardSkeletons,
  Chip,
  EmptyState,
  ErrorState,
  Label,
  LiveDot,
  Numeral,
  PressScale,
  Rise,
  ScaleIn,
  ScreenHeader,
  TickBar,
  toneOf,
} from '../../components/ui'
import { getFixturesFeed, type Fixture, type NextFixture } from '../../lib/api'
import { lean1x2 } from '../../lib/lean'
import { liveNow, type LiveNowItem } from '../../lib/live'
import { seq, stagger } from '../../lib/motion'
import { radius, size, space, themed, tick, type as typo, useTheme } from '../../lib/theme'

// Native fixtures: league chips filter, staggered entrances, pull-to-refresh, tap -> detail.
export default function Fixtures() {
  const s = useStyles()
  const T = useTheme()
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

  // The screen's one hero block: the fixture the model is most confident about. Presentation
  // of data already on screen; hidden while a filter or search narrows the list.
  const hero = useMemo(() => {
    if (league !== 'all' || query.trim() || !fixtures?.length) return null
    const top = (f: Fixture) => Math.max(f.probabilities.home, f.probabilities.draw, f.probabilities.away)
    return fixtures.reduce((a, b) => (top(b) > top(a) ? b : a), fixtures[0])
  }, [fixtures, league, query])

  const today = new Date().toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })

  return (
    <SafeAreaView style={s.root} edges={['top']}>
      <FlatList
        data={shown}
        // The league is part of the row key, so a filter change remounts the rows and the new
        // grid plays its entrance (the header, search and chip scroller stay put).
        keyExtractor={(f) => `${league}-${f.matchId}`}
        contentContainerStyle={s.list}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            tintColor={T.signal}
            colors={[T.signal]}
            progressBackgroundColor={T.surface}
            onRefresh={async () => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)
              setRefreshing(true)
              await load()
              setRefreshing(false)
            }}
          />
        }
        ListHeaderComponent={
          <View style={s.head}>
            <ScreenHeader
              eyebrow={fixtures?.length ? `${today} - ${fixtures.length} matches` : today}
              title={[[{ text: 'Pitch' }, { text: 'Odds', color: T.signal }]]}
              sub="Calibrated probabilities · never betting advice"
            />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Search teams or leagues…"
              placeholderTextColor={T.mut}
              style={s.search}
              autoCorrect={false}
            />
            {live.length > 0 && (
              <Rise delay={seq.block} style={s.bleed}>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips}>
                  {live.map((l) => (
                    <PressScale key={l.match_id} style={s.liveChip} onPress={() => router.push(`/match/${l.match_id}`)}>
                      <LiveDot />
                      <View>
                        <Text style={s.liveScore} numberOfLines={1}>
                          {l.home} {l.home_goals}–{l.away_goals} {l.away}
                        </Text>
                        <Label color={T.invMut}>
                          {l.status === 'PAUSED' ? 'HT' : l.minute_est != null ? `~${l.minute_est}′` : 'LIVE'}
                        </Label>
                      </View>
                    </PressScale>
                  ))}
                </ScrollView>
              </Rise>
            )}
            <View style={s.bleed}>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips}>
                <Chip label="All" tone={league === 'all' ? 'solid' : 'outline'} onPress={() => setLeague('all')} />
                {leagues.map(([id, name]) => (
                  <Chip
                    key={id}
                    label={name}
                    maxWidth={s.chipMax.maxWidth}
                    tone={league === id ? 'solid' : 'outline'}
                    onPress={() => setLeague(id)}
                  />
                ))}
              </ScrollView>
            </View>
            {hero && <HeroCall f={hero} onOpen={() => router.push(`/match/${hero.matchId}`)} />}
          </View>
        }
        ListEmptyComponent={
          loadFailed && fixtures === null ? (
            <ErrorState text="Couldn't reach PitchOdds — check your connection." retryLabel="Retry" onRetry={load} />
          ) : fixtures === null ? (
            <CardSkeletons label="Loading fixtures…" />
          ) : (
            <EmptyState
              text={
                nextUp
                  ? `Season break — next fixtures ${new Date(nextUp.utcDate).toLocaleDateString(
                      'en-GB',
                      { weekday: 'long', day: 'numeric', month: 'long' }
                    )}${nextUp.competition ? ` (${nextUp.competition})` : ''}. The record stays open meanwhile.`
                  : 'No upcoming fixtures right now.'
              }
            />
          )
        }
        renderItem={({ item, index }) => (
          <Rise index={index}>
            <PressScale onPress={() => router.push(`/match/${item.matchId}`)}>
              <FixtureCard f={item} delay={index < 8 ? stagger(index) : 0} />
            </PressScale>
          </Rise>
        )}
      />
    </SafeAreaView>
  )
}

// Hero call: hero-yellow block, radius 24. Label, teams, the big numeral counting up, a
// large tick bar filling with it, and one full-width action.
function HeroCall({ f, onOpen }: { f: Fixture; onOpen: () => void }) {
  const s = useStyles()
  const T = useTheme()
  const c = toneOf(T, 'hero')
  const p = f.probabilities
  const lean = lean1x2(p.home, p.draw, p.away)
  const call = lean.side === 'home' ? `${f.home ?? 'Home'} win` : lean.side === 'away' ? `${f.away ?? 'Away'} win` : 'Draw'
  return (
    <ScaleIn>
      <Block tone="hero" r="lg">
        <Label color={c.mut}>Most confident call</Label>
        <Text style={[s.heroTeams, { color: c.fg }]} numberOfLines={2}>
          {f.home} vs {f.away}
        </Text>
        <View>
          <Numeral
            value={Math.round(lean.p * 100)}
            unit="%"
            size="xl"
            color={c.fg}
            unitColor={c.fg}
            countUp
            delay={seq.heroData}
          />
          <Label color={c.mut} numberOfLines={1}>
            {call}
          </Label>
        </View>
        <TickBar value={lean.p} color={c.fg} track={c.track} height={tick.lg} delay={seq.heroData} label={`${call} ${Math.round(lean.p * 100)} percent`} />
        <Button label="Open match" variant="solidOnFill" arrow onPress={onOpen} />
      </Block>
    </ScaleIn>
  )
}

const useStyles = themed((T) => ({
  root: { flex: 1, backgroundColor: T.page },
  list: { padding: space[4], gap: space[3] },
  head: { gap: space[3], paddingTop: space[2] },
  search: {
    ...typo.body,
    lineHeight: undefined,
    height: size.button,
    backgroundColor: T.surface,
    borderColor: T.bd,
    borderWidth: size.hairline,
    borderRadius: radius.sm,
    color: T.ink,
    paddingHorizontal: space[4],
  },
  // Horizontal scrollers run edge to edge, past the list's 16px margin.
  bleed: { marginHorizontal: -space[4] },
  chips: { gap: space[2], paddingHorizontal: space[4], paddingVertical: space[2], alignItems: 'center' },
  chipMax: { maxWidth: 190 },
  liveChip: {
    height: size.row,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[3],
    backgroundColor: T.inv,
    borderRadius: radius.sm + 2,
    paddingHorizontal: space[4],
  },
  liveScore: { ...typo.numMd, fontSize: 22, lineHeight: 24, color: T.onInv },
  heroTeams: { ...typo.displaySm },
}))
