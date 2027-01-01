import { useCallback, useEffect, useMemo, useState } from 'react'
import { ScrollView, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Ionicons } from '@expo/vector-icons'
import { useFocusEffect, useRouter } from 'expo-router'
import * as Clipboard from 'expo-clipboard'
import { track } from '../lib/track'
import { Block, Button, Chip, EmptyState, ErrorState, Label, PressScale, Rise, ScreenHeader, Skeleton } from '../components/ui'
import { getFixtures, type Fixture } from '../lib/api'
import { iapAvailable } from '../lib/iap'
import { seq, stagger } from '../lib/motion'
import { isProUser } from '../lib/pro'
import { callsCopyText, strongestCalls, type StrongCall } from '../lib/shortlist'
import { font, size, space, themed, type as typo, useTheme } from '../lib/theme'

// The shortlist: today's ten strongest calls across every league, ranked. Each number is
// already on its own match screen; what Pro adds is the ranking, so nobody has to open forty
// matches to find them. Without Pro the same ten rows are shown locked: rank, competition and
// probability are real, the match and the pick are withheld. Statistics, never betting advice.
export default function Shortlist() {
  const s = useStyles()
  const T = useTheme()
  const router = useRouter()
  const [fixtures, setFixtures] = useState<Fixture[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [pro, setPro] = useState<boolean | null>(null)

  const load = useCallback(() => {
    setFailed(false)
    getFixtures()
      .then(setFixtures)
      .catch(() => setFailed(true))
  }, [])
  useEffect(load, [load])
  useFocusEffect(
    useCallback(() => {
      isProUser().then(setPro)
    }, [])
  )

  const calls = useMemo(() => (fixtures ? strongestCalls(fixtures, new Date()) : []), [fixtures])
  const ready = fixtures !== null && pro !== null
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    await Clipboard.setStringAsync(callsCopyText(calls))
    track('copy', { what: 'top_calls' })
    setCopied(true)
    setTimeout(() => setCopied(false), seq.confirm)
  }

  return (
    <SafeAreaView style={s.root} edges={['top']}>
      <ScrollView contentContainerStyle={s.scroll}>
        <PressScale onPress={() => router.back()} style={s.back} containerStyle={s.backHit} hitSlop={space[2]}>
          <Ionicons name="chevron-back" size={size.tabIcon} color={T.mut} />
          <Text style={s.backText}>Fixtures</Text>
        </PressScale>
        <ScreenHeader
          eyebrow="Pro"
          title={['Strongest calls']}
          sub="The ten most likely outcomes in the next 24 hours, across every league and market we rate, in order. Statistics and information — never betting advice."
        />

        {failed && fixtures === null ? (
          <ErrorState text="Couldn't reach PitchOdds — check your connection." retryLabel="Retry" onRetry={load} />
        ) : !ready ? (
          <View accessible accessibilityLabel="Loading…" style={s.stack}>
            <Skeleton height={size.row} />
            <Skeleton height={size.row} />
            <Skeleton height={size.row} />
          </View>
        ) : calls.length === 0 ? (
          <EmptyState text="No rated matches kick off in the next 24 hours." />
        ) : (
          <>
            {!pro && (
              <Rise>
                <Block>
                  <Chip tone="pro" label="Pro" />
                  <Text style={s.body}>
                    <Text style={s.strong}>The ranking is for members.</Text> Every probability
                    below is real and sits on its own match screen; members see which match and
                    which outcome each one belongs to, in order.
                  </Text>
                  <Button
                    variant="hero"
                    full={false}
                    label={iapAvailable() ? 'See membership' : 'Open the Account tab'}
                    onPress={() => router.push('/account')}
                  />
                  <Text style={s.fine}>
                    {iapAvailable()
                      ? 'Membership is on the Account tab — no account needed.'
                      : 'New accounts get 3 free Pro passes — sign in on the Account tab.'}
                  </Text>
                </Block>
              </Rise>
            )}
            <Block style={s.table}>
              {calls.map((c, i) => (
                <Rise key={c.fixture.matchId} delay={stagger(i)}>
                  <CallRow call={c} rank={i + 1} locked={!pro} first={i === 0} />
                </Rise>
              ))}
            </Block>
            {pro && (
              <View style={s.copy}>
                <Button small variant="ghost" full={false} label={copied ? 'Copied ✓' : 'Copy the list'} onPress={copy} />
              </View>
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  )
}

function CallRow({ call, rank, locked, first }: { call: StrongCall; rank: number; locked: boolean; first: boolean }) {
  const s = useStyles()
  const router = useRouter()
  const f = call.fixture
  const pct = `${Math.round(call.p * 100)}%`
  const when = new Date(f.utcDate).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  const body = (
    <View style={[s.row, first ? null : s.rule]}>
      <Text style={s.rank}>{rank}</Text>
      <View style={s.mid}>
        {locked ? (
          <>
            <Text style={s.lockedLine} numberOfLines={1}>
              Match and pick for members
            </Text>
            <Label numberOfLines={1}>{f.competition ?? 'Competition'}</Label>
          </>
        ) : (
          <>
            <Text style={s.match} numberOfLines={1}>
              {f.home} v {f.away}
            </Text>
            <Label numberOfLines={1}>
              {call.label} · {when}
            </Label>
          </>
        )}
      </View>
      <Text style={s.pct}>{pct}</Text>
    </View>
  )
  if (locked) {
    return (
      <View accessible accessibilityLabel={`Number ${rank}, ${f.competition ?? 'competition'}, ${pct}, match and pick for members`}>
        {body}
      </View>
    )
  }
  return (
    <PressScale
      onPress={() => router.push(`/match/${f.matchId}`)}
      accessibilityLabel={`Number ${rank}, ${f.home} v ${f.away}, ${call.label}, ${pct}`}
    >
      {body}
    </PressScale>
  )
}

const useStyles = themed((T) => ({
  root: { flex: 1, backgroundColor: T.page },
  scroll: { padding: space[4], paddingBottom: space[10], gap: space[3] },
  stack: { gap: space[3] },
  backHit: { alignSelf: 'flex-start' },
  copy: { alignSelf: 'flex-start' },
  back: { flexDirection: 'row', alignItems: 'center', gap: space[1], height: size.hit },
  backText: { ...typo.button, color: T.mut, paddingTop: 2 },
  table: { gap: 0, paddingVertical: space[1] },
  row: { flexDirection: 'row', alignItems: 'center', gap: space[3], minHeight: size.row, paddingVertical: space[2] },
  rule: { borderTopWidth: size.hairline, borderTopColor: T.bd },
  rank: { ...typo.numMd, color: T.faint, width: space[8], fontVariant: ['tabular-nums'] },
  mid: { flex: 1, gap: space[1] },
  match: { ...typo.body, fontFamily: font.sansBold, color: T.ink },
  lockedLine: { ...typo.body, color: T.mut },
  pct: { ...typo.numMd, color: T.ink, fontVariant: ['tabular-nums'] },
  body: { ...typo.body, color: T.ink },
  strong: { fontFamily: font.sansBold },
  fine: { ...typo.bodySm, color: T.mut },
}))
