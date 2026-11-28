import { useEffect, useState } from 'react'
import { View, type DimensionValue, type StyleProp, type ViewStyle } from 'react-native'
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated'
import { seq } from '../../lib/motion'
import { radius, useTheme } from '../../lib/theme'

const HIGHLIGHT = 0.4 // highlight band is 40 percent of the block
const HIGHLIGHT_OPACITY = 0.7

// Skeleton: sunken block with a highlight sweeping left to right on a 1200 ms linear loop.
// It mounts only after 200 ms, so fast loads never flash one. Static with reduced motion.
export function Skeleton({
  width = '100%',
  height,
  style,
}: {
  width?: DimensionValue
  height: number
  style?: StyleProp<ViewStyle>
}) {
  const T = useTheme()
  const reduce = useReducedMotion()
  const [show, setShow] = useState(false)
  const [w, setW] = useState(0)
  const x = useSharedValue(0)

  useEffect(() => {
    const t = setTimeout(() => setShow(true), seq.skeletonWait)
    return () => clearTimeout(t)
  }, [])
  useEffect(() => {
    if (!show || reduce || !w) return
    x.value = 0
    x.value = withRepeat(withTiming(1, { duration: seq.shimmer, easing: Easing.linear }), -1, false)
  }, [show, reduce, w, x])

  // translateX from -100% to 250% of the highlight's own width, as on the web.
  const sweep = useAnimatedStyle(() => ({
    transform: [{ translateX: (-1 + x.value * 3.5) * w * HIGHLIGHT }],
  }))
  if (!show) return <View style={[{ width, height }, style]} />
  return (
    <View
      onLayout={(e) => setW(e.nativeEvent.layout.width)}
      style={[{ width, height, borderRadius: radius.xs + 2, backgroundColor: T.sunken, overflow: 'hidden' }, style]}
    >
      {!reduce && w > 0 ? (
        <Animated.View
          style={[
            { position: 'absolute', top: 0, bottom: 0, left: 0, width: w * HIGHLIGHT, backgroundColor: T.surface, opacity: HIGHLIGHT_OPACITY },
            sweep,
          ]}
        />
      ) : null}
    </View>
  )
}
