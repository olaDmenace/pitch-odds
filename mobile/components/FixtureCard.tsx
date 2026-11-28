import { useRef } from 'react'
import { Text, View } from 'react-native'
import { useRouter } from 'expo-router'
import type { Fixture } from '../lib/api'
import { pickOf, type Pick } from '../lib/lean'
import { seq, stagger } from '../lib/motion'
import { space, themed, tick, type as typo, useTheme } from '../lib/theme'
import { setMatchSource } from '../lib/transition'
import { Block, Crest, Hairline, Label, LeanMark, Numeral, PressScale, ProbBar, Rise } from './ui'

// Fixture card: one numeral, one label, one bar. Competition and kickoff labels; two team
// lines with a signal square on the pick; the pick probability beside the 1X2 tick bar; a
// hairline; the goals markets in grey. A too-close match shows an ink numeral and no orange.
export default function FixtureCard({
  f,
  delay = 0,
  pick: pickOverride,
}: {
  f: Fixture
  /** Delay of the card's own reveal, so its data starts 120 ms after it. */
  delay?: number
  /** Override the pick (The Mix words its own). Defaults to the too-close rule. */
  pick?: Pick
}) {
  const s = useStyles()
  const T = useTheme()
  const p = f.probabilities
  const when = new Date(f.utcDate)
  const pick = pickOverride ?? pickOf(f)
  const data = delay + seq.data
  return (
    <Block>
      <View style={s.top}>
        <Label numberOfLines={1} style={s.comp}>
          {f.competition ?? ''}
        </Label>
        <Label>
          {when.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}
          {'  '}
          {when.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
        </Label>
      </View>
      <View style={s.teams}>
        <View style={s.teamLine}>
          <Crest uri={f.homeCrest} />
          <Text style={s.team} numberOfLines={1}>
            {f.home}
          </Text>
          {pick.side === 'home' ? <LeanMark delay={data} /> : null}
        </View>
        <View style={s.teamLine}>
          <Crest uri={f.awayCrest} />
          <Text style={s.team} numberOfLines={1}>
            {f.away}
          </Text>
          {pick.side === 'away' ? <LeanMark delay={data} /> : null}
        </View>
      </View>
      <View style={s.call}>
        <Label numberOfLines={1}>{pick.label}</Label>
        <View style={s.callRow}>
          <Numeral
            value={Math.round(pick.p * 100)}
            unit="%"
            size="md"
            color={pick.side === null ? T.ink : T.signal}
            countUp
            delay={data}
            containerStyle={s.num}
          />
          <ProbBar
            home={p.home}
            draw={p.draw}
            away={p.away}
            lean={pick.side}
            height={tick.md}
            delay={data}
            labels={[f.home ?? 'Home', 'Draw', f.away ?? 'Away']}
            style={s.bar}
          />
        </View>
      </View>
      <Hairline />
      <Text style={s.mkts}>
        O2.5 {Math.round(f.markets.over2_5 * 100)}% · BTTS {Math.round(f.markets.btts * 100)}%
      </Text>
    </Block>
  )
}

// A fixture card as a list row: rises in (index stagger for the first 8 rows only), and on
// press measures its own window rect and hands it, with the data it is showing, to the match
// screen, whose header animates out of that rect.
export function FixtureRow({ f, index, pick }: { f: Fixture; index: number; pick?: Pick }) {
  const router = useRouter()
  const box = useRef<View>(null)
  const shown = pick ?? pickOf(f)
  const open = () => {
    const go = () => router.push(`/match/${f.matchId}`)
    const node = box.current
    if (!node) return go()
    node.measureInWindow((x, y, width, height) => {
      // An unmeasurable row (zero size) simply opens the match with the normal enter.
      if (width > 0 && height > 0) setMatchSource(f.matchId, { rect: { x, y, width, height }, fixture: f, pick: shown })
      go()
    })
  }
  return (
    <Rise index={index}>
      <View ref={box} collapsable={false}>
        <PressScale onPress={open}>
          <FixtureCard f={f} delay={index < 8 ? stagger(index) : 0} pick={pick} />
        </PressScale>
      </View>
    </Rise>
  )
}

const useStyles = themed((T) => ({
  top: { flexDirection: 'row', justifyContent: 'space-between', gap: space[2] },
  comp: { flex: 1 },
  teams: { gap: space[2] },
  teamLine: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
  team: { ...typo.team, color: T.ink, flexShrink: 1 },
  call: { gap: space[1] },
  callRow: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
  num: { minWidth: space[12] },
  bar: { flex: 1, alignSelf: 'center' },
  mkts: { ...typo.bodySm, color: T.mut },
}))
