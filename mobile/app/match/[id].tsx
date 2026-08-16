import { useEffect, useState } from 'react'
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useLocalSearchParams, useRouter } from 'expo-router'
import Animated, {
  FadeInDown,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated'
import { Ionicons } from '@expo/vector-icons'
import { getMatch, type MatchDetail } from '../../lib/api'
import { followedTeams, toggleFollow } from '../../lib/push'
import { getMatchOdds, getTopScores, isProUser, marketView, type BookOdds, type Scoreline } from '../../lib/pro'
import { liveForMatch, type LiveProbs, type LiveState } from '../../lib/live'
import { T } from '../../lib/theme'

// Native match detail: animated probability bars, goals markets, most-likely scores, the
// model's own explanation, and bookmaker odds as context. No purchase surface (Netflix model).
export default function Match() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const [m, setM] = useState<MatchDetail | null | undefined>(undefined)
  const router = useRouter()

  useEffect(() => {
    getMatch(Number(id)).then(setM)
  }, [id])

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40, gap: 14 }}>
        <Pressable onPress={() => router.back()} style={styles.back}>
          <Ionicons name="chevron-back" size={18} color={T.mut} />
          <Text style={styles.backText}>Fixtures</Text>
        </Pressable>
        {m === undefined && <Text style={styles.dim}>Loading…</Text>}
        {m === null && <Text style={styles.dim}>Match unavailable.</Text>}
        {m && <Detail m={m} />}
      </ScrollView>
    </SafeAreaView>
  )
}

function Detail({ m }: { m: MatchDetail }) {
  const p = m.probabilities
  const when = new Date(m.utcDate)
  const [follows, setFollows] = useState<Set<number>>(new Set())
  const [pro, setPro] = useState(false)
  const [odds, setOdds] = useState<BookOdds[]>([])
  const [fullScores, setFullScores] = useState<Scoreline[] | null>(null)
  const [live, setLive] = useState<LiveState | null>(null)
  const [liveProbs, setLiveProbs] = useState<LiveProbs | null>(null)
  useEffect(() => {
    followedTeams().then(setFollows)
    isProUser().then((ok) => {
      setPro(ok)
      if (ok) {
        getMatchOdds(m.matchId).then(setOdds)
        getTopScores(m.matchId).then(setFullScores)
      }
    })
  }, [m.matchId])
  useEffect(() => {
    let stop = false
    const tick = () =>
      liveForMatch(m.matchId).then(({ state, probs }) => {
        if (!stop) {
          setLive(state)
          setLiveProbs(probs)
        }
      })
    tick()
    const t = setInterval(tick, 60_000)
    return () => {
      stop = true
      clearInterval(t)
    }
  }, [m.matchId])
  const isLive = live != null && (live.status === 'IN_PLAY' || live.status === 'PAUSED')
  const scores = (pro && fullScores?.length ? fullScores : m.topScorelines) ?? []
  const market = marketView(odds)
  const follow = async (teamId: number | null) => {
    if (teamId == null) return
    const res = await toggleFollow(teamId)
    if (res === 'auth') return // sign in on the Account tab first
    followedTeams().then(setFollows)
  }
  return (
    <>
      <Animated.View entering={FadeInDown.springify()}>
        <Text style={styles.comp}>{m.competition ?? ''}</Text>
        <Text style={styles.teams}>
          {m.home}
          {'\n'}
          <Text style={{ color: T.mut, fontSize: 18 }}>vs </Text>
          <Text style={{ color: T.away }}>{m.away}</Text>
        </Text>
        <Text style={styles.when}>
          {when.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}
          {' · '}
          {when.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
        </Text>
        <View style={styles.followRow}>
          <FollowPill
            label={m.home ?? 'Home'}
            active={m.homeId != null && follows.has(m.homeId)}
            onPress={() => follow(m.homeId)}
          />
          <FollowPill
            label={m.away ?? 'Away'}
            active={m.awayId != null && follows.has(m.awayId)}
            onPress={() => follow(m.awayId)}
          />
        </View>
      </Animated.View>

      {m.status === 'FINISHED' && m.score && (
        <Animated.View entering={FadeInDown.springify()} style={styles.section}>
          <FullTimeVerdict m={m} score={m.score} />
        </Animated.View>
      )}

      {isLive && live && (
        <Animated.View entering={FadeInDown.springify()} style={[styles.section, { borderColor: T.home }]}>
          <Text style={styles.liveTag}>
            ● LIVE{' '}
            {live.status === 'PAUSED'
              ? '· half-time'
              : live.minute_est != null
                ? `· ~${live.minute_est}′`
                : ''}
          </Text>
          <Text style={styles.liveScore}>
            {m.home} {live.home_goals}–{live.away_goals} {m.away}
          </Text>
          {liveProbs ? (
            <>
              <ProbRow label={m.home ?? 'Home'} value={liveProbs.p_home} color={T.home} delay={80} />
              <ProbRow label="Draw" value={liveProbs.p_draw} color={T.draw} delay={160} />
              <ProbRow label={m.away ?? 'Away'} value={liveProbs.p_away} color={T.away} delay={240} />
              <Text style={styles.fine}>
                In-play probabilities — the pre-match model conditioned on the current score and
                an estimated minute. Beta. Not betting advice.
              </Text>
            </>
          ) : !pro ? (
            <Text style={styles.fine}>
              Win probabilities re-adjust live as the score changes — a Pro feature. Membership
              is managed on the website.
            </Text>
          ) : null}
        </Animated.View>
      )}

      <View style={styles.section}>
        <ProbRow label={m.home ?? 'Home'} value={p.home} color={T.home} delay={100} />
        <ProbRow label="Draw" value={p.draw} color={T.draw} delay={220} />
        <ProbRow label={m.away ?? 'Away'} value={p.away} color={T.away} delay={340} />
      </View>

      <Animated.View entering={FadeInDown.delay(300).springify()} style={styles.grid}>
        <Stat label="Over 2.5" value={`${Math.round(m.markets.over2_5 * 100)}%`} />
        <Stat label="Under 2.5" value={`${Math.round(m.markets.under2_5 * 100)}%`} />
        <Stat label="BTTS yes" value={`${Math.round(m.markets.btts * 100)}%`} />
        <Stat
          label="xG"
          value={`${m.expectedGoals.home.toFixed(1)} · ${m.expectedGoals.away.toFixed(1)}`}
        />
      </Animated.View>
      {/* First rounds of a league season: last season's strengths carry while transfers and
          promotions aren't priced — the model's widest-miss window. Say so. */}
      {m.matchday != null && m.matchday <= 3 && (
        <Text style={styles.fine}>
          Early season — only a round or two of results exist, so last season&apos;s form
          still carries these numbers. This is the model&apos;s widest-miss window;
          calibration tightens as new results feed the daily refit. Statistics, never
          betting advice.
        </Text>
      )}
      {/* Winner + BTTS + Under 2.5 can't all land at once (a winning both-score line is 2-1
          minimum = 3 goals) — say so when the trio collides, or the screen contradicts itself. */}
      {Math.max(p.home, p.away) > p.draw && m.markets.over2_5 < 0.5 && m.markets.btts >= 0.5 && (
        <Text style={styles.fine}>
          Reading these together: each call is the likelier side of its own market — not one
          combined prediction. A winner, both teams scoring and under 2.5 can&apos;t all happen
          in the same game; the scorelines below are the single most likely outcomes.
        </Text>
      )}

      {scores.length > 0 && (
        <Animated.View entering={FadeInDown.delay(400).springify()} style={styles.section}>
          <Text style={styles.h2}>Most likely scores{pro ? ' · Pro board' : ''}</Text>
          <View style={styles.scoreWrap}>
            {scores.slice(0, pro ? 8 : 2).map((s) => (
              <View key={`${s.home}-${s.away}`} style={styles.score}>
                <Text style={styles.scoreText}>
                  {s.home}–{s.away}
                </Text>
                <Text style={styles.scorePct}>{Math.round(s.prob * 100)}%</Text>
              </View>
            ))}
          </View>
          {!pro && (
            <Text style={styles.fine}>
              The full scoreline board — the model&apos;s top eight scores — is a Pro feature.
              Membership is managed on the website.
            </Text>
          )}
        </Animated.View>
      )}

      {m.reasoning && (
        <Animated.View entering={FadeInDown.delay(500).springify()} style={styles.section}>
          <Text style={styles.h2}>The model&apos;s read</Text>
          <Text style={styles.body}>{m.reasoning}</Text>
        </Animated.View>
      )}

      {pro && market && (
        <Animated.View entering={FadeInDown.delay(550).springify()} style={styles.section}>
          <Text style={styles.h2}>Model vs Market · Pro</Text>
          {(
            [
              [m.home ?? 'Home', p.home, market.home],
              ['Draw', p.draw, market.draw],
              [m.away ?? 'Away', p.away, market.away],
            ] as [string, number, number][]
          ).map(([label, ours, mkt]) => (
            <View key={label} style={styles.oddsRow}>
              <Text style={styles.oddsBook} numberOfLines={1}>{label}</Text>
              <Text style={styles.oddsVals}>
                us {Math.round(ours * 100)}% · market {Math.round(mkt * 100)}% · {(ours - mkt) * 100 >= 0 ? '+' : ''}{((ours - mkt) * 100).toFixed(1)}pp
              </Text>
            </View>
          ))}
          <Text style={styles.fine}>
            Market = de-vigged average. Our record shows the market is usually right when we
            disagree — context, never value signals.
          </Text>
        </Animated.View>
      )}

      {pro && odds.length > 0 && (
        <Animated.View entering={FadeInDown.delay(650).springify()} style={styles.section}>
          <Text style={styles.h2}>What the books are paying</Text>
          {odds.map((b) => (
            <View key={b.bookmaker} style={styles.oddsRow}>
              <Text style={styles.oddsBook}>{b.bookmaker}</Text>
              <Text style={styles.oddsVals}>
                {b.x1x2
                  ? `${b.x1x2.home.toFixed(2)}  ${b.x1x2.draw.toFixed(2)}  ${b.x1x2.away.toFixed(2)}`
                  : '—'}
              </Text>
            </View>
          ))}
          <Text style={styles.fine}>Snapshots, not live prices. Never betting advice.</Text>
        </Animated.View>
      )}

      {!pro && (
        <Animated.View entering={FadeInDown.delay(550).springify()} style={styles.section}>
          <Text style={styles.h2}>Model vs Market · Pro</Text>
          <Text style={styles.fine}>
            Members see the de-vigged market read beside our numbers, bookmaker snapshots, and
            kickoff alerts for followed teams. Membership is managed on the website.
          </Text>
        </Animated.View>
      )}

    </>
  )
}

function FollowPill({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={[styles.follow, active && styles.followActive]}>
      <Text style={[styles.followText, active && styles.followTextActive]} numberOfLines={1}>
        {active ? '★ ' : '☆ '}{label}
      </Text>
    </Pressable>
  )
}

function ProbRow({
  label,
  value,
  color,
  delay,
}: {
  label: string
  value: number
  color: string
  delay: number
}) {
  const w = useSharedValue(0)
  useEffect(() => {
    w.value = withDelay(delay, withTiming(value, { duration: 700 }))
  }, [w, value, delay])
  const style = useAnimatedStyle(() => ({ width: `${w.value * 100}%` }))
  return (
    <View style={styles.probRow}>
      <View style={styles.probMeta}>
        <Text style={styles.probLabel} numberOfLines={1}>
          {label}
        </Text>
        <Text style={[styles.probPct, { color }]}>{Math.round(value * 100)}%</Text>
      </View>
      <View style={styles.probTrack}>
        <Animated.View style={[styles.probFill, { backgroundColor: color }, style]} />
      </View>
    </View>
  )
}

// Post-match accountability, in place: the final score beside every call we published,
// each marked with the probability we gave. Mirrors the web match page.
function FullTimeVerdict({ m, score }: { m: MatchDetail; score: { home: number; away: number } }) {
  const p = m.probabilities
  const hg = score.home
  const ag = score.away
  const pctf = (x: number) => `${Math.round(x * 100)}%`
  const actual = hg > ag ? 'home' : hg < ag ? 'away' : 'draw'
  const called = p.home >= p.draw && p.home >= p.away ? 'home' : p.away >= p.draw ? 'away' : 'draw'
  const label = (o: 'home' | 'draw' | 'away') =>
    o === 'home' ? `${m.home} win` : o === 'away' ? `${m.away} win` : 'Draw'
  const probOf = { home: p.home, draw: p.draw, away: p.away }
  const total = hg + ag
  const both = hg > 0 && ag > 0
  const over = m.markets.over2_5 >= 0.5
  const btts = m.markets.btts >= 0.5
  const top = m.topScorelines?.[0] ?? null
  const rows = [
    {
      k: 'Match result',
      call: `${label(called)} (${pctf(probOf[called])})`,
      res: label(actual),
      hit: called === actual,
    },
    {
      k: 'Over/Under 2.5',
      call: over ? `Over (${pctf(m.markets.over2_5)})` : `Under (${pctf(m.markets.under2_5)})`,
      res: `${total} goal${total === 1 ? '' : 's'}`,
      hit: over ? total > 2.5 : total < 2.5,
    },
    {
      k: 'BTTS',
      call: btts ? `Yes (${pctf(m.markets.btts)})` : `No (${pctf(m.markets.bttsNo)})`,
      res: both ? 'both scored' : 'not both',
      hit: btts ? both : !both,
    },
    ...(top
      ? [
          {
            k: 'Top scoreline',
            call: `${top.home}–${top.away} (${pctf(top.prob)})`,
            res: `${hg}–${ag}`,
            hit: top.home === hg && top.away === ag,
          },
        ]
      : []),
  ]
  const landed = rows.filter((r) => r.hit).length
  return (
    <>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <Text style={styles.ftTag}>FULL TIME</Text>
        <Text style={styles.fine}>
          PitchOdds called {landed} of {rows.length}
        </Text>
      </View>
      <Text style={styles.ftScore}>
        {m.home} <Text style={{ color: T.home }}>{hg}–{ag}</Text> {m.away}
      </Text>
      {rows.map((r) => (
        <View key={r.k} style={styles.ftRow}>
          <Text style={styles.ftRowText} numberOfLines={2}>
            <Text style={{ color: r.hit ? T.home : T.away, fontWeight: '800' }}>
              {r.hit ? '✓ ' : '✗ '}
            </Text>
            <Text style={{ color: T.mut }}>{r.k}: </Text>
            we called {r.call}
            <Text style={{ color: T.mut }}> · result: {r.res}</Text>
          </Text>
        </View>
      ))}
      <Text style={styles.fine}>
        Pre-match numbers judged against the final score — misses included.
      </Text>
    </>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: T.page },
  back: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  backText: { color: T.mut, fontSize: 14 },
  dim: { color: T.mut, marginTop: 30, textAlign: 'center' },
  comp: { color: T.mut, fontSize: 11, textTransform: 'uppercase', letterSpacing: 1.5 },
  teamLine: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 6 },
  crestLg: { width: 30, height: 30, borderRadius: 5 },
  teams: { color: T.ink, fontSize: 28, fontWeight: '800', lineHeight: 34, flexShrink: 1 },
  when: { color: T.mut, fontSize: 13, marginTop: 6 },
  section: {
    backgroundColor: T.bg,
    borderColor: T.border,
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
    gap: 10,
  },
  h2: { color: T.ink, fontSize: 15, fontWeight: '800' },
  body: { color: T.ink, fontSize: 14, lineHeight: 22, opacity: 0.92 },
  followRow: { flexDirection: 'row', gap: 8, marginTop: 12 },
  follow: { borderWidth: 1, borderColor: T.border, backgroundColor: T.surface, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6, maxWidth: 170 },
  followActive: { borderColor: T.home, backgroundColor: T.home },
  followText: { color: T.mut, fontSize: 12.5, fontWeight: '700' },
  followTextActive: { color: '#000' },
  probRow: { gap: 6 },
  probMeta: { flexDirection: 'row', justifyContent: 'space-between' },
  probLabel: { color: T.ink, fontSize: 13, fontWeight: '700', flex: 1 },
  probPct: { fontSize: 13, fontWeight: '800' },
  probTrack: { height: 10, borderRadius: 5, backgroundColor: T.surface, overflow: 'hidden' },
  probFill: { height: '100%', borderRadius: 5 },
  grid: { flexDirection: 'row', gap: 8 },
  stat: {
    flex: 1,
    backgroundColor: T.bg,
    borderColor: T.border,
    borderWidth: 1,
    borderRadius: 12,
    padding: 10,
    alignItems: 'center',
    gap: 2,
  },
  statValue: { color: T.ink, fontSize: 14, fontWeight: '800' },
  statLabel: { color: T.mut, fontSize: 10, textTransform: 'uppercase', letterSpacing: 0.5 },
  scoreRow: { flexDirection: 'row', gap: 8 },
  scoreWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  score: {
    minWidth: 72,
    flexGrow: 1,
    alignItems: 'center',
    backgroundColor: T.surface,
    borderRadius: 10,
    paddingVertical: 8,
  },
  liveTag: { color: T.home, fontSize: 11, fontWeight: '800', letterSpacing: 1 },
  liveScore: { color: T.ink, fontSize: 22, fontWeight: '800' },
  ftTag: { color: T.mut, fontSize: 11, fontWeight: '800', letterSpacing: 1 },
  ftScore: { color: T.ink, fontSize: 24, fontWeight: '800', marginVertical: 6 },
  ftRow: { borderTopWidth: 1, borderTopColor: T.border, paddingVertical: 6 },
  ftRowText: { color: T.ink, fontSize: 13, lineHeight: 18 },
  scoreText: { color: T.ink, fontSize: 16, fontWeight: '800' },
  scorePct: { color: T.mut, fontSize: 11, marginTop: 1 },
  oddsRow: { flexDirection: 'row', justifyContent: 'space-between' },
  oddsBook: { color: T.ink, fontSize: 13, fontWeight: '700', textTransform: 'capitalize' },
  oddsVals: { color: T.mut, fontSize: 13, fontVariant: ['tabular-nums'] },
  fine: { color: T.mut, fontSize: 10.5, marginTop: 2 },
})
