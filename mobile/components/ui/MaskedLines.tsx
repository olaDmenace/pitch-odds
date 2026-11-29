import { useEffect } from 'react'
import { Text, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native'
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withTiming } from 'react-native-reanimated'
import { ease, seq } from '../../lib/motion'
import { type as typo, useTheme } from '../../lib/theme'

type Part = { text: string; color?: string }
export type MaskedLine = string | Part | Part[]

const partsOf = (line: MaskedLine): Part[] => (typeof line === 'string' ? [{ text: line }] : Array.isArray(line) ? line : [line])

function Line({
  line,
  index,
  play,
  delay,
  textStyle,
  color,
}: {
  line: MaskedLine
  index: number
  play: boolean
  delay: number
  textStyle: TextStyle
  color: string
}) {
  const reduce = useReducedMotion()
  const lh = textStyle.lineHeight ?? textStyle.fontSize ?? 0
  // Headroom above and below so the mask never shaves the glyphs, accents included.
  const pad = Math.ceil((textStyle.fontSize ?? lh) * 0.12)
  const t = useSharedValue(reduce ? 0 : 1)
  useEffect(() => {
    if (!play) return
    t.value = reduce ? 0 : withDelay(delay + index * seq.lineGap, withTiming(0, { duration: seq.line, easing: ease.out }))
    // Once: `play` only ever flips to true.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [play])
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: t.value * (lh + pad * 2) * 1.05 }] }))
  return (
    <View style={{ overflow: 'hidden', paddingTop: pad, paddingBottom: pad }}>
      {/* No adjustsFontSizeToFit: on iOS it rebuilt the string in the system font, so the
          title lost Teko. Titles are short; each span also names the family explicitly. */}
      <Animated.Text numberOfLines={1} style={[textStyle, { color }, style]}>
        {partsOf(line).map((p, i) => (
          <Text key={i} style={{ fontFamily: textStyle.fontFamily, color: p.color ?? color }}>
            {p.text}
          </Text>
        ))}
      </Animated.Text>
    </View>
  )
}

// Line mask: each line sits in an overflow-hidden view and slides up from below its own
// line box, 420 ms per line, 60 ms between lines. Used for Teko page titles.
export function MaskedLines({
  lines,
  textStyle = typo.displayLg,
  color,
  play = true,
  delay = 0,
  style,
}: {
  lines: MaskedLine[]
  textStyle?: TextStyle
  color?: string
  play?: boolean
  delay?: number
  style?: StyleProp<ViewStyle>
}) {
  const T = useTheme()
  const label = lines.map((l) => partsOf(l).map((p) => p.text).join('')).join(' ')
  return (
    <View accessible accessibilityRole="header" accessibilityLabel={label} style={style}>
      {lines.map((l, i) => (
        <Line key={i} line={l} index={i} play={play} delay={delay} textStyle={textStyle} color={color ?? T.ink} />
      ))}
    </View>
  )
}
