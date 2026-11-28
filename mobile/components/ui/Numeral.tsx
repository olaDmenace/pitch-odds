import { useEffect, useRef } from 'react'
import { StyleSheet, Text, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native'
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSequence, withTiming } from 'react-native-reanimated'
import { dur, ease, move, seq } from '../../lib/motion'
import { radius, type as typo, useTheme } from '../../lib/theme'
import { CountUp } from './CountUp'

const SIZES = {
  xl: typo.displayXl,
  lg: typo.numLg,
  display: typo.displayMd,
  md: typo.numMd,
  sm: typo.numSm,
} as const

const UNIT_SCALE = 0.55

// The hero of every block: one Teko numeral with a small unit. The numeral and its unit are
// two boxes in a row aligned on the text baseline. `countUp` animates a numeric value once
// per mount on the UI thread; `flashOnChange` gives the live-value treatment (hero-yellow
// flash behind the number and an 8px digit roll) when the value changes after mount.
export function Numeral({
  value,
  unit,
  size = 'md',
  color,
  unitColor,
  countUp = false,
  delay,
  flashOnChange = false,
  label,
  style,
  containerStyle,
}: {
  value: number | string
  unit?: string
  size?: keyof typeof SIZES
  color?: string
  unitColor?: string
  countUp?: boolean
  delay?: number
  flashOnChange?: boolean
  /** Accessibility label; defaults to value + unit. */
  label?: string
  style?: StyleProp<TextStyle>
  containerStyle?: StyleProp<ViewStyle>
}) {
  const T = useTheme()
  const reduce = useReducedMotion()
  const numStyle = StyleSheet.flatten([SIZES[size], { color: color ?? T.ink }, style]) as TextStyle
  const fontSize = numStyle.fontSize ?? 0
  const unitSize = Math.round(fontSize * UNIT_SCALE)
  const flash = useSharedValue(0)
  const roll = useSharedValue(0)
  const prev = useRef(value)

  useEffect(() => {
    if (prev.current === value) return
    prev.current = value
    if (!flashOnChange || reduce) return
    flash.value = withSequence(
      withTiming(1, { duration: dur.fast, easing: ease.out }),
      withTiming(0, { duration: seq.flashOut, easing: ease.out })
    )
    roll.value = 1
    roll.value = withTiming(0, { duration: dur.base, easing: ease.out })
  }, [value, flashOnChange, reduce, flash, roll])

  const flashStyle = useAnimatedStyle(() => ({ opacity: flash.value }))
  const rollStyle = useAnimatedStyle(() => ({
    opacity: 1 - roll.value,
    transform: [{ translateY: roll.value * move.roll }],
  }))

  const row = (
    <View
      accessible
      accessibilityRole="text"
      accessibilityLabel={label ?? `${value}${unit ?? ''}`}
      style={{ flexDirection: 'row', alignItems: 'baseline' }}
    >
      {countUp && typeof value === 'number' ? (
        <CountUp value={value} delay={delay} style={numStyle} />
      ) : (
        <Text style={numStyle}>{value}</Text>
      )}
      {unit ? (
        <Text
          style={{
            fontFamily: numStyle.fontFamily,
            fontSize: unitSize,
            lineHeight: unitSize,
            includeFontPadding: false,
            textTransform: 'uppercase',
            color: unitColor ?? T.faint,
          }}
        >
          {unit}
        </Text>
      ) : null}
    </View>
  )

  if (!flashOnChange) return <View style={containerStyle}>{row}</View>
  return (
    <View style={containerStyle}>
      <Animated.View
        pointerEvents="none"
        style={[
          {
            position: 'absolute',
            top: 0,
            bottom: 0,
            left: -radius.xs,
            right: -radius.xs,
            borderRadius: radius.xs,
            backgroundColor: T.hero,
          },
          flashStyle,
        ]}
      />
      <Animated.View style={rollStyle}>{row}</Animated.View>
    </View>
  )
}
