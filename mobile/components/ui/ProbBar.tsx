import { useEffect, useState } from 'react'
import { View, type StyleProp, type ViewStyle } from 'react-native'
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withTiming } from 'react-native-reanimated'
import { dur, ease, seq } from '../../lib/motion'
import type { Side } from '../../lib/lean'
import { radius, size, space, tick, useTheme } from '../../lib/theme'
import { Block, toneOf } from './Block'
import { Label } from './Label'
import { Numeral } from './Numeral'
import { Rise } from './Reveal'
import { TickBar, Ticks, ticksIn } from './TickBar'

const RUN_GAP = 4

// Split n ticks across the three outcomes by largest remainder, so the runs always sum to n.
export function splitTicks(n: number, probs: [number, number, number]): [number, number, number] {
  const total = probs[0] + probs[1] + probs[2] || 1
  const exact = probs.map((p) => (p / total) * n)
  const out = exact.map(Math.floor) as [number, number, number]
  let left = n - (out[0] + out[1] + out[2])
  const order = [0, 1, 2].sort((a, b) => exact[b] - Math.floor(exact[b]) - (exact[a] - Math.floor(exact[a])))
  for (const i of order) {
    if (left <= 0) break
    out[i] += 1
    left -= 1
  }
  return out
}

function Run({ count, color, height, delay, animated }: { count: number; color: string; height: number; delay: number; animated: boolean }) {
  const reduce = useReducedMotion()
  const p = useSharedValue(0)
  useEffect(() => {
    p.value = reduce || !animated ? 1 : withDelay(delay, withTiming(1, { duration: seq.run, easing: Easing.linear }))
    // Once per mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const clip = useAnimatedStyle(() => ({ width: Math.round(p.value * count) * tick.pitch }))
  // The slot keeps its final width so later runs never shift while this one fills.
  return (
    <View style={{ width: count * tick.pitch - tick.gap, height }}>
      <Animated.View style={[{ height, overflow: 'hidden' }, clip]}>
        <Ticks count={count} color={color} height={height} />
      </Animated.View>
    </View>
  )
}

// 1X2 bar, small: three tick runs in the fixed order Home, Draw, Away with a 4px gap. The
// lean run takes the signal colour; a too-close match (lean = null) carries no orange.
// Runs fill in sequence at 0, 120 and 240 ms.
export function ProbBar({
  home,
  draw,
  away,
  lean,
  height = tick.md,
  delay = 0,
  animated = true,
  labels,
  style,
}: {
  home: number
  draw: number
  away: number
  lean: Side | null
  height?: number
  delay?: number
  animated?: boolean
  /** Names for the accessibility label, in Home, Draw, Away order. */
  labels?: [string, string, string]
  style?: StyleProp<ViewStyle>
}) {
  const T = useTheme()
  const [width, setWidth] = useState(0)
  const n = ticksIn(width - RUN_GAP * 2)
  const [nh, nd, na] = splitTicks(n, [home, draw, away])
  const [lh, ld, la] = labels ?? ['Home', 'Draw', 'Away']
  const pct = (x: number) => Math.round(x * 100)
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={`${lh} ${pct(home)} percent, ${ld} ${pct(draw)} percent, ${la} ${pct(away)} percent`}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      style={[{ height, flexDirection: 'row', gap: RUN_GAP, overflow: 'hidden', alignSelf: 'stretch' }, style]}
    >
      {n > 0 ? (
        <>
          <Run count={nh} color={lean === 'home' ? T.signal : T.ink} height={height} delay={delay} animated={animated} />
          <Run count={nd} color={lean === 'draw' ? T.signal : T.faint} height={height} delay={delay + seq.runGap} animated={animated} />
          <Run count={na} color={lean === 'away' ? T.signal : T.ink2} height={height} delay={delay + seq.runGap * 2} animated={animated} />
        </>
      ) : null}
    </View>
  )
}

// 1X2, large: three blocks, each a label, a count-up numeral and a tick bar. The lean block
// is the screen's one signal block. Blocks stagger 60 ms.
export function ProbBarLg({
  items,
  delay = seq.block,
}: {
  items: { key: Side; label: string; value: number }[]
  delay?: number
}) {
  const T = useTheme()
  const top = items.reduce((a, b) => (b.value > a.value ? b : a), items[0])
  return (
    <View style={{ flexDirection: 'row', gap: space[2] }}>
      {items.map((it, i) => {
        const lean = it.key === top.key
        const c = toneOf(T, lean ? 'signal' : 'card')
        const d = delay + i * seq.probBlock
        return (
          <Rise key={it.key} delay={d} style={{ flex: 1 }}>
            <Block tone={lean ? 'signal' : 'card'} style={{ padding: space[3], gap: space[2], borderRadius: radius.md }}>
              <Label color={c.mut} numberOfLines={1}>
                {it.label}
              </Label>
              <Numeral
                value={Math.round(it.value * 100)}
                unit="%"
                size="lg"
                color={c.fg}
                unitColor={lean ? c.fg : T.faint}
                countUp
                delay={d + seq.data}
              />
              <TickBar
                value={it.value}
                color={c.fg}
                track={c.track}
                height={tick.sm}
                delay={d + seq.data}
                label={`${it.label} ${Math.round(it.value * 100)} percent`}
              />
            </Block>
          </Rise>
        )
      })}
    </View>
  )
}

// Lean marker: a 6px signal square beside the leaning team. It pops (scale 0 to 1, 140 ms)
// once the 1X2 bar beside it has finished filling.
export function LeanMark({ delay = 0, color }: { delay?: number; color?: string }) {
  const T = useTheme()
  const reduce = useReducedMotion()
  const v = useSharedValue(reduce ? 1 : 0)
  useEffect(() => {
    if (reduce) return
    v.value = withDelay(delay + seq.runGap * 2 + seq.run, withTiming(1, { duration: dur.fast, easing: ease.out }))
    // Once per mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const style = useAnimatedStyle(() => ({ transform: [{ scale: v.value }] }))
  return <Animated.View style={[{ width: size.leanMark, height: size.leanMark, backgroundColor: color ?? T.signal }, style]} />
}
