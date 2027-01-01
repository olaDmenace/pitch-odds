import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Alert, ScrollView, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring } from 'react-native-reanimated'
import {
  Block,
  Chip,
  Crest,
  EmptyState,
  Hairline,
  Label,
  LiveDot,
  Numeral,
  PressScale,
  ProbBarLg,
  Rise,
  SectionTitle,
  Skeleton,
  TickBar,
} from '../../components/ui'
import { getMatch, type Fixture, type MatchDetail } from '../../lib/api'
import { lean1x2, pickOf, type Pick } from '../../lib/lean'
import { followedTeams, toggleFollow } from '../../lib/push'
import { TourAnchor } from '../../components/Tour'
import { getMatchOdds, getTopScores, isProUser, marketView, type BookOdds, type Scoreline } from '../../lib/pro'
import { iapAvailable } from '../../lib/iap'
import { liveForMatch, type LiveProbs, type LiveState } from '../../lib/live'
import { seq, spring, stagger } from '../../lib/motion'
import { font, radius, size, space, themed, tick, type as typo, useTheme } from '../../lib/theme'
import { takeMatchSource, type MatchSource, type Rect } from '../../lib/transition'
import { track } from '../../lib/track'

// Native match detail: animated probability bars, goals markets, most-likely scores, the
// model's own explanation, and bookmaker odds as context. No purchase surface (Netflix model).
export default function Match() {
  const s = useStyles()
  const T = useTheme()
  const { id } = useLocalSearchParams<{ id: string }>()
  const [m, setM] = useState<MatchDetail | null | undefined>(undefined)
  const router = useRouter()
  const reduce = useReducedMotion()
  // If a fixture card opened this route it left its window rect and the data it was showing.
  // Read once. Deep links, notifications and reduced motion get the normal enter.
  const [source] = useState<MatchSource | null>(() => {
    const src = takeMatchSource(Number(id))
    return reduce ? null : src
  })

  useEffect(() => {
    getMatch(Number(id)).then(setM)
  }, [id])

  return (
    <SafeAreaView style={s.root} edges={['top']}>
      <ScrollView contentContainerStyle={s.scroll}>
        <PressScale onPress={() => router.back()} style={s.back} containerStyle={s.backHit} hitSlop={space[2]}>
          <Ionicons name="chevron-back" size={size.tabIcon} color={T.mut} />
          <Text style={s.backText}>Fixtures</Text>
        </PressScale>
        {/* With a source card the header is on screen from the first frame, built from the
            card's own data, and stays the same element when the full match arrives. */}
        {source ? (
          m !== null && (
            <FlyIn from={source.rect}>
              <Header f={m ?? source.fixture} pick={source.pick} />
            </FlyIn>
          )
        ) : m ? (
          <Rise>
            <Header f={m} pick={pickOf(m)} />
          </Rise>
        ) : null}
        {m === undefined && (
          <View accessible accessibilityLabel="Loading…" style={s.stack}>
            {!source && <Skeleton width="40%" height={12} />}
            {!source && <Skeleton width="80%" height={56} />}
            <Skeleton height={120} />
            <Skeleton height={160} />
          </View>
        )}
        {m === null && <EmptyState text="Match unavailable." />}
        {m && <Detail m={m} />}
      </ScrollView>
    </SafeAreaView>
  )
}

// Card-to-match: the header starts exactly over the card that was pressed (translate plus a
// uniform scale from the top-left corner) and settles into its own place on a spring. Its
// crests and numeral are there from the first frame, so they read as the card's, carried
// over, while the rest of the screen rises in underneath. Transform only.
function FlyIn({ from, children }: { from: Rect; children: ReactNode }) {
  const box = useRef<View>(null)
  const started = useRef(false)
  const dx = useSharedValue(0)
  const dy = useSharedValue(0)
  const sc = useSharedValue(1)
  // Hidden for the single frame before the destination rect is known.
  const shown = useSharedValue(0)
  const style = useAnimatedStyle(() => ({
    opacity: shown.value,
    transform: [{ translateX: dx.value }, { translateY: dy.value }, { scale: sc.value }],
  }))
  const onLayout = () => {
    if (started.current) return
    started.current = true
    const node = box.current
    if (!node) {
      shown.value = 1
      return
    }
    node.measureInWindow((x, y, width) => {
      if (width > 0) {
        dx.value = from.x - x
        dy.value = from.y - y
        sc.value = from.width / width
        dx.value = withSpring(0, spring.settle)
        dy.value = withSpring(0, spring.settle)
        sc.value = withSpring(1, spring.settle)
      }
      shown.value = 1
    })
  }
  return (
    <View ref={box} collapsable={false} onLayout={onLayout}>
      <Animated.View style={[{ transformOrigin: 'top left' }, style]}>{children}</Animated.View>
    </View>
  )
}

// Match header: competition, the two teams with crests, the pick numeral, kickoff. Fed by a
// fixture card's data during the transition and by the full match once it loads.
function Header({ f, pick }: { f: Fixture; pick: Pick }) {
  const s = useStyles()
  const T = useTheme()
  const when = new Date(f.utcDate)
  return (
    <View style={s.header}>
      <Label>{f.competition ?? ''}</Label>
      <View style={s.headRow}>
        <View style={s.headTeams}>
          <View style={s.teamLine}>
            <Crest uri={f.homeCrest} large />
            <Text style={s.teams} numberOfLines={2}>
              {f.home}
            </Text>
          </View>
          <View style={s.teamLine}>
            <Crest uri={f.awayCrest} large />
            <Text style={s.teams} numberOfLines={2}>
              <Text style={s.vs}>vs </Text>
              {f.away}
            </Text>
          </View>
        </View>
        <Numeral
          value={Math.round(pick.p * 100)}
          unit="%"
          size="display"
          color={pick.side === null ? T.ink : T.signal}
          label={`${pick.label} ${Math.round(pick.p * 100)}%`}
        />
      </View>
      <Label numberOfLines={1}>{pick.label}</Label>
      <Text style={s.when}>
        {when.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}
        {' · '}
        {when.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
      </Text>
    </View>
  )
}

function Detail({ m }: { m: MatchDetail }) {
  const s = useStyles()
  const T = useTheme()
  const router = useRouter()
  const p = m.probabilities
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
    track('follow', { result: res === 'auth' ? 'needs_account' : 'ok' })
    if (res === 'auth') {
      // Following is saved to an account. Say so, instead of a star that does nothing.
      Alert.alert('Sign in to follow a team', 'Make a free account on the Account tab, then tap the star again.', [
        { text: 'Not now', style: 'cancel' },
        { text: 'Go to Account', onPress: () => router.push('/account') },
      ])
      return
    }
    followedTeams().then(setFollows)
  }
  // Top-level blocks enter in order: first block 60 ms after the header, then 40 ms each.
  let block = 0
  const nextDelay = () => seq.block + stagger(block++)
  const overLeans = m.markets.over2_5 >= m.markets.under2_5
  return (
    <>
      <Rise delay={seq.block}>
        <TourAnchor id="follow" style={s.followRow}>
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
        </TourAnchor>
      </Rise>

      {m.status === 'FINISHED' && m.score && (
        <Rise delay={nextDelay()}>
          <Block>
            <FullTimeVerdict m={m} score={m.score} />
          </Block>
        </Rise>
      )}

      {isLive && live && (
        <Rise delay={nextDelay()}>
          <Block style={s.liveBlock}>
            <View style={s.liveHead}>
              <LiveDot />
              <Label color={T.ink}>
                LIVE{' '}
                {live.status === 'PAUSED'
                  ? '· half-time'
                  : live.minute_est != null
                    ? `· ~${live.minute_est}′`
                    : ''}
              </Label>
            </View>
            <Text style={s.liveScore}>
              {m.home} {live.home_goals}–{live.away_goals} {m.away}
            </Text>
            {liveProbs ? (
              <>
                <MarketRow label={m.home ?? 'Home'} value={liveProbs.p_home} live />
                <MarketRow label="Draw" value={liveProbs.p_draw} live delay={seq.runGap} />
                <MarketRow label={m.away ?? 'Away'} value={liveProbs.p_away} live delay={seq.runGap * 2} />
                <Text style={s.fine}>
                  In-play probabilities — the pre-match model conditioned on the current score and
                  an estimated minute. Beta. Not betting advice.
                </Text>
              </>
            ) : !pro ? (
              <Text style={s.fine}>
                Win probabilities re-adjust live as the score changes — a Pro feature.{' '}
                <MembershipLink />
              </Text>
            ) : null}
          </Block>
        </Rise>
      )}

      <ProbBarLg
        delay={nextDelay()}
        items={[
          { key: 'home', label: m.home ?? 'Home', value: p.home },
          { key: 'draw', label: 'Draw', value: p.draw },
          { key: 'away', label: m.away ?? 'Away', value: p.away },
        ]}
      />

      <Rise delay={nextDelay()}>
        <Block style={s.rows}>
          <MarketRow label="Over 2.5" value={m.markets.over2_5} lifted={overLeans} />
          <MarketRow label="Under 2.5" value={m.markets.under2_5} lifted={!overLeans} delay={seq.runGap} />
          <MarketRow label="BTTS yes" value={m.markets.btts} delay={seq.runGap * 2} />
          <View style={s.xg}>
            <Text style={s.rowLabel}>xG</Text>
            <Numeral value={`${m.expectedGoals.home.toFixed(1)} · ${m.expectedGoals.away.toFixed(1)}`} size="md" />
          </View>
        </Block>
      </Rise>
      {/* First rounds of a league season: last season's strengths carry while transfers and
          promotions aren't priced — the model's widest-miss window. Say so. */}
      {m.matchday != null && m.matchday <= 3 && (
        <Text style={s.fine}>
          Early season — only a round or two of results exist, so last season&apos;s form
          still carries these numbers. This is the model&apos;s widest-miss window;
          calibration tightens as new results feed the daily refit. Statistics, never
          betting advice.
        </Text>
      )}
      {/* Winner + BTTS + Under 2.5 can't all land at once (a winning both-score line is 2-1
          minimum = 3 goals) — say so when the trio collides, or the screen contradicts itself. */}
      {Math.max(p.home, p.away) > p.draw && m.markets.over2_5 < 0.5 && m.markets.btts >= 0.5 && (
        <Text style={s.fine}>
          Reading these together: each call is the likelier side of its own market — not one
          combined prediction. A winner, both teams scoring and under 2.5 can&apos;t all happen
          in the same game; the scorelines below are the single most likely outcomes.
        </Text>
      )}

      {scores.length > 0 && (
        <Rise delay={nextDelay()}>
          <Block>
            <SectionTitle>Most likely scores{pro ? ' · Pro board' : ''}</SectionTitle>
            <View style={s.scoreWrap}>
              {scores.slice(0, pro ? 8 : 2).map((sc) => (
                <View key={`${sc.home}-${sc.away}`} style={s.score}>
                  <Numeral value={`${sc.home}–${sc.away}`} size="md" />
                  <Label>{Math.round(sc.prob * 100)}%</Label>
                </View>
              ))}
            </View>
            {!pro && (
              <Text style={s.fine}>
                The full scoreline board — the model&apos;s top eight scores — is a Pro feature.{' '}
                <MembershipLink />
              </Text>
            )}
          </Block>
        </Rise>
      )}

      {m.reasoning && (
        <Rise delay={nextDelay()}>
          <Block>
            <Label>The model&apos;s read</Label>
            <Text style={s.body}>{m.reasoning}</Text>
          </Block>
        </Rise>
      )}

      {pro && market && (
        <Rise delay={nextDelay()}>
          <Block style={s.marketBlock}>
            <SectionTitle>Model vs Market · Pro</SectionTitle>
            {(
              [
                [m.home ?? 'Home', p.home, market.home],
                ['Draw', p.draw, market.draw],
                [m.away ?? 'Away', p.away, market.away],
              ] as [string, number, number][]
            ).map(([label, ours, mkt]) => (
              <View key={label} style={s.pair}>
                <View style={s.oddsRow}>
                  <Text style={s.rowLabel} numberOfLines={1}>{label}</Text>
                  <Text style={s.oddsVals}>
                    us {Math.round(ours * 100)}% · market {Math.round(mkt * 100)}% · {(ours - mkt) * 100 >= 0 ? '+' : ''}{((ours - mkt) * 100).toFixed(1)}pp
                  </Text>
                </View>
                {/* Paired bars: the model in ink first, the market in info 120 ms later. */}
                <TickBar value={ours} color={T.ink} height={tick.sm} label={`${label}, us ${Math.round(ours * 100)} percent`} />
                <TickBar value={mkt} color={T.info} height={tick.sm} delay={seq.data + seq.runGap} label={`${label}, market ${Math.round(mkt * 100)} percent`} />
              </View>
            ))}
            <Text style={s.fine}>
              Market = bookmaker prices with the margin removed. When the two disagree, the market
              has usually been right - treat the gap as a second opinion, not a reason to bet.
            </Text>
          </Block>
        </Rise>
      )}

      {pro && odds.length > 0 && (
        <Rise delay={nextDelay()}>
          <Block style={s.marketBlock}>
            <SectionTitle>What the books are paying</SectionTitle>
            <View>
              {odds.map((b, i) => (
                <View key={b.bookmaker}>
                  {i > 0 ? <Hairline /> : null}
                  <View style={[s.oddsRow, s.bookRow]}>
                    <Text style={[s.rowLabel, s.book]}>{b.bookmaker}</Text>
                    <Text style={s.bookVals}>
                      {b.x1x2
                        ? `${b.x1x2.home.toFixed(2)}  ${b.x1x2.draw.toFixed(2)}  ${b.x1x2.away.toFixed(2)}`
                        : '—'}
                    </Text>
                  </View>
                </View>
              ))}
            </View>
            <Text style={s.fine}>Snapshots, not live prices. Never betting advice.</Text>
          </Block>
        </Rise>
      )}

      {!pro && (
        <Rise delay={nextDelay()}>
          <Block>
            <Chip tone="pro" label="Pro" />
            <SectionTitle>Model vs Market · Pro</SectionTitle>
            <Text style={s.fine}>
              Members see the de-vigged market read beside our numbers, bookmaker snapshots, and
              kickoff alerts for followed teams. <MembershipLink />
            </Text>
          </Block>
        </Rise>
      )}

    </>
  )
}

// Every "this is a Pro feature" line points at the in-app purchase screen. Never send the
// reader to the website for membership (App Review 3.1.1 steering; docs/STORE.md rule 6), and
// never imply an account is needed first (5.1.1(v)).
function MembershipLink() {
  const s = useStyles()
  const router = useRouter()
  return (
    <Text
      style={s.fineLink}
      accessibilityRole="link"
      onPress={() => {
        track('gate', { what: 'match_pro_line' })
        router.push('/account')
      }}
    >
      {/* Where the app sells nothing (Android), point at the free passes, never at buying. */}
      {iapAvailable()
        ? 'See membership on the Account tab — no account needed.'
        : 'New accounts get 3 free Pro passes — sign in on the Account tab.'}
    </Text>
  )
}

function FollowPill({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  const s = useStyles()
  return (
    <Chip
      tone={active ? 'solid' : 'outline'}
      label={`${active ? '★ ' : '☆ '}${label}`}
      maxWidth={s.followMax.maxWidth}
      onPress={onPress}
    />
  )
}

// Market row: label, tick bar, numeral. The leaning row of a pair is lifted on surface.
// `live` rows flash hero yellow and roll their digits when a poll changes the value.
function MarketRow({
  label,
  value,
  lifted = false,
  live = false,
  delay = 0,
}: {
  label: string
  value: number
  lifted?: boolean
  live?: boolean
  delay?: number
}) {
  const s = useStyles()
  return (
    <View style={[s.row, lifted && s.rowLifted]}>
      <View style={s.rowTop}>
        <Text style={s.rowLabel} numberOfLines={1}>
          {label}
        </Text>
        <Numeral value={Math.round(value * 100)} unit="%" size="md" countUp={!live} flashOnChange={live} delay={seq.data + delay} />
      </View>
      <TickBar value={value} height={tick.sm} delay={seq.data + delay} label={`${label} ${Math.round(value * 100)} percent`} />
    </View>
  )
}

// Post-match accountability, in place: the final score beside every call we published,
// each marked with the probability we gave. Mirrors the web match page.
function FullTimeVerdict({ m, score }: { m: MatchDetail; score: { home: number; away: number } }) {
  const s = useStyles()
  const T = useTheme()
  const p = m.probabilities
  const hg = score.home
  const ag = score.away
  const pctf = (x: number) => `${Math.round(x * 100)}%`
  const actual = hg > ag ? 'home' : hg < ag ? 'away' : 'draw'
  // Same call the record scores: no clear favourite is "too close to call", which lands on a draw.
  const lean = lean1x2(p.home, p.draw, p.away)
  const called = lean.side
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
      call: lean.tight ? 'Too close to call (scored as a draw)' : `${label(called)} (${pctf(probOf[called])})`,
      res: label(actual),
      hit: lean.tight ? actual === 'draw' : called === actual,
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
      <View style={s.ftHead}>
        <Label>FULL TIME</Label>
        <Text style={s.fine}>
          PitchOdds called {landed} of {rows.length}
        </Text>
      </View>
      <Text style={s.ftScore}>
        {m.home} <Text style={s.ftGoals}>{hg}–{ag}</Text> {m.away}
      </Text>
      <View>
        {rows.map((r) => (
          <View key={r.k} style={s.ftRow}>
            <Text style={s.ftRowText} numberOfLines={2}>
              {/* Hit and miss marks at the same weight: a miss is never faded. */}
              <Text style={[s.mark, { color: r.hit ? T.hit : T.miss }]}>
                {r.hit ? '✓ ' : '✗ '}
              </Text>
              <Text style={s.mutText}>{r.k}: </Text>
              we called {r.call}
              <Text style={s.mutText}> · result: {r.res}</Text>
            </Text>
          </View>
        ))}
      </View>
      <Text style={s.fine}>
        Pre-match numbers judged against the final score — misses included.
      </Text>
    </>
  )
}

const useStyles = themed((T) => ({
  root: { flex: 1, backgroundColor: T.page },
  scroll: { padding: space[4], paddingBottom: space[10], gap: space[3] },
  stack: { gap: space[3] },
  backHit: { alignSelf: 'flex-start' },
  back: { flexDirection: 'row', alignItems: 'center', gap: space[1], height: size.hit },
  backText: { ...typo.button, color: T.mut, paddingTop: 2 },
  header: { gap: space[2] },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
  headTeams: { flex: 1, gap: space[2] },
  teamLine: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
  teams: { ...typo.displaySm, color: T.ink, flexShrink: 1 },
  vs: { color: T.faint },
  when: { ...typo.body, color: T.mut },
  followRow: { flexDirection: 'row', gap: space[2], alignSelf: 'flex-start' },
  followMax: { maxWidth: 170 },
  // Live: the block carries a 3px signal rule; the dot and label say the rest.
  liveBlock: { borderLeftWidth: size.rule, borderLeftColor: T.signal },
  liveHead: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
  liveScore: { ...typo.displayMd, color: T.ink },
  rows: { gap: space[2] },
  row: { gap: space[2], paddingVertical: space[2], paddingHorizontal: space[3], borderRadius: radius.sm + 2 },
  rowLifted: { backgroundColor: T.surface },
  rowTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space[2] },
  rowLabel: { ...typo.team, color: T.ink, flexShrink: 1 },
  xg: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space[3],
    paddingVertical: space[2],
  },
  scoreWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  score: {
    minWidth: 72,
    flexGrow: 1,
    alignItems: 'center',
    backgroundColor: T.surface,
    borderRadius: radius.sm,
    paddingVertical: space[2],
    gap: space[1],
  },
  body: { ...typo.bodyLg, color: T.ink },
  // Market context: a 3px info rule down the left edge.
  marketBlock: { borderLeftWidth: size.rule, borderLeftColor: T.info },
  pair: { gap: space[1] },
  oddsRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: space[2] },
  oddsVals: { ...typo.bodySm, color: T.mut, fontVariant: ['tabular-nums'] },
  bookRow: { minHeight: size.hit },
  book: { textTransform: 'capitalize' },
  bookVals: { ...typo.numSm, color: T.ink },
  ftHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  ftScore: { ...typo.displaySm, color: T.ink },
  ftGoals: { color: T.signal },
  ftRow: { borderTopWidth: size.hairline, borderTopColor: T.bd, paddingVertical: space[2] },
  ftRowText: { ...typo.body, color: T.ink },
  mark: { fontFamily: font.sansBold },
  mutText: { color: T.mut },
  fine: { ...typo.bodySm, color: T.mut },
  fineLink: { ...typo.bodySm, color: T.ink, textDecorationLine: 'underline' },
}))
