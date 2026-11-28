import { Text, View } from 'react-native'
import type { Fixture } from '../lib/api'
import { lean1x2, type Side } from '../lib/lean'
import { seq } from '../lib/motion'
import { space, themed, tick, type as typo, useTheme } from '../lib/theme'
import { Block, Crest, Hairline, Label, LeanMark, Numeral, ProbBar } from './ui'

// Fixture card: one numeral, one label, one bar. Competition and kickoff labels; two team
// lines with a signal square on the lean; the lean probability beside the 1X2 tick bar; a
// hairline; the goals markets in grey. A too-close match shows an ink numeral and no orange.
export default function FixtureCard({
  f,
  delay = 0,
  lean: leanOverride,
  leanLabel,
}: {
  f: Fixture
  /** Delay of the card's own reveal, so its data starts 120 ms after it. */
  delay?: number
  /** Override the leaning side (null = no lean shown). Defaults to the too-close rule. */
  lean?: { side: Side; p: number } | null
  /** Override the label above the numeral. */
  leanLabel?: string
}) {
  const s = useStyles()
  const T = useTheme()
  const p = f.probabilities
  const when = new Date(f.utcDate)
  const auto = lean1x2(p.home, p.draw, p.away)
  const side: Side | null = leanOverride !== undefined ? (leanOverride?.side ?? null) : auto.tight ? null : auto.side
  const value = leanOverride ? leanOverride.p : auto.p
  const label =
    leanLabel ??
    (side === null
      ? 'Too close to call'
      : side === 'home'
        ? `${f.home ?? 'Home'} win`
        : side === 'away'
          ? `${f.away ?? 'Away'} win`
          : 'Draw')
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
          {side === 'home' ? <LeanMark delay={data} /> : null}
        </View>
        <View style={s.teamLine}>
          <Crest uri={f.awayCrest} />
          <Text style={s.team} numberOfLines={1}>
            {f.away}
          </Text>
          {side === 'away' ? <LeanMark delay={data} /> : null}
        </View>
      </View>
      <View style={s.call}>
        <Label numberOfLines={1}>{label}</Label>
        <View style={s.callRow}>
          <Numeral
            value={Math.round(value * 100)}
            unit="%"
            size="md"
            color={side === null ? T.ink : T.signal}
            countUp
            delay={data}
            style={s.num}
          />
          <ProbBar
            home={p.home}
            draw={p.draw}
            away={p.away}
            lean={side}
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
