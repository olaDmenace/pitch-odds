import { useEffect } from 'react'
import { View } from 'react-native'
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated'
import { dur, ease, move } from '../../lib/motion'
import { radius, size, useTheme } from '../../lib/theme'

// Live dot: a signal dot with a ring that scales 1 to 1.8 and fades, on a 1600 ms loop. The
// only looping animation in the app besides the skeleton. Static with reduced motion.
export function LiveDot({ color }: { color?: string }) {
  const T = useTheme()
  const reduce = useReducedMotion()
  const ring = useSharedValue(0)
  useEffect(() => {
    if (reduce) return
    ring.value = withRepeat(withTiming(1, { duration: dur.live, easing: ease.out }), -1, false)
  }, [reduce, ring])
  const ringStyle = useAnimatedStyle(() => ({
    transform: [{ scale: 1 + ring.value * move.ringScale }],
    opacity: reduce ? 0 : move.ringOpacity * (1 - ring.value),
  }))
  const dot = { width: size.liveDot, height: size.liveDot, borderRadius: radius.full, backgroundColor: color ?? T.signal }
  return (
    <View style={dot}>
      <Animated.View style={[dot, { position: 'absolute' }, ringStyle]} />
    </View>
  )
}
