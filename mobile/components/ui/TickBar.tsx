import { memo, useEffect, useState } from 'react'
import { View, type StyleProp, type ViewStyle } from 'react-native'
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withTiming } from 'react-native-reanimated'
import { dur, seq } from '../../lib/motion'
import { tick, useTheme } from '../../lib/theme'

// A row of 3px ticks on a 5px pitch. Two ticks are drawn per view (its left and right
// borders) to halve the view count on long lists.
export const Ticks = memo(function Ticks({ count, color, height }: { count: number; color: string; height: number }) {
  const pairs = Math.floor(count / 2)
  return (
    <View style={{ flexDirection: 'row', height }}>
      {Array.from({ length: pairs }, (_, i) => (
        <View
          key={i}
          style={{
            width: tick.w * 2 + tick.gap,
            height,
            marginRight: tick.gap,
            borderLeftWidth: tick.w,
            borderRightWidth: tick.w,
            borderColor: color,
          }}
        />
      ))}
      {count % 2 === 1 ? <View style={{ width: tick.w, height, backgroundColor: color }} /> : null}
    </View>
  )
})

/** How many whole ticks fit in a width. */
export const ticksIn = (width: number) => Math.max(0, Math.floor((width + tick.gap) / tick.pitch))

// Tick bar: the filled row sits in a clipping view whose width steps up one tick at a time.
// (The clip width is the one non-transform property the motion spec allows.) Fills once per
// mount; with reduced motion it renders the end state.
export function TickBar({
  value,
  ticks,
  color,
  track,
  height = tick.md,
  delay = seq.data,
  duration = dur.data,
  animated = true,
  label,
  style,
}: {
  /** 0 to 1. */
  value: number
  /** Fixed tick count; omit to fill the available width. */
  ticks?: number
  color?: string
  track?: string
  height?: number
  delay?: number
  duration?: number
  animated?: boolean
  label?: string
  style?: StyleProp<ViewStyle>
}) {
  const T = useTheme()
  const reduce = useReducedMotion()
  const [width, setWidth] = useState(0)
  const fit = ticksIn(width)
  const n = ticks != null ? (width ? Math.min(ticks, fit) : ticks) : fit
  const filled = Math.round(Math.min(1, Math.max(0, value)) * n)
  const p = useSharedValue(0)
  const ready = n > 0

  useEffect(() => {
    if (!ready) return
    p.value = reduce || !animated ? 1 : withDelay(delay, withTiming(1, { duration, easing: Easing.linear }))
    // Once per mount: later value changes move the clip directly, with no replay.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready])

  const clip = useAnimatedStyle(() => ({ width: Math.round(p.value * filled) * tick.pitch }))
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={label ?? `${Math.round(value * 100)} percent`}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      style={[{ height, overflow: 'hidden', alignSelf: 'stretch' }, style]}
    >
      <Ticks count={n} color={track ?? T.sunken} height={height} />
      <Animated.View style={[{ position: 'absolute', left: 0, top: 0, height, overflow: 'hidden' }, clip]}>
        <Ticks count={filled} color={color ?? T.ink} height={height} />
      </Animated.View>
    </View>
  )
}
