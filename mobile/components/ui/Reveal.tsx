import { useEffect, type ReactNode } from 'react'
import { View, type StyleProp, type ViewStyle } from 'react-native'
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withTiming } from 'react-native-reanimated'
import { dur, ease, rise, scaleIn, seq, stagger } from '../../lib/motion'

// Rise: the default reveal for cards, rows and paragraphs. In a list pass `index`: only the
// first 8 rows stagger, later rows (mounted as they scroll in) get no delay.
export function Rise({
  children,
  delay = 0,
  index,
  style,
}: {
  children: ReactNode
  delay?: number
  index?: number
  style?: StyleProp<ViewStyle>
}) {
  const reduce = useReducedMotion()
  const d = index == null ? delay : index < 8 ? delay + stagger(index) : 0
  return (
    <Animated.View entering={reduce ? undefined : rise(d)} style={style}>
      {children}
    </Animated.View>
  )
}

// Scale-in: the one hero block per screen.
export function ScaleIn({ children, delay, style }: { children: ReactNode; delay?: number; style?: StyleProp<ViewStyle> }) {
  const reduce = useReducedMotion()
  return (
    <Animated.View entering={reduce ? undefined : scaleIn(delay)} style={style}>
      {children}
    </Animated.View>
  )
}

// Wipe: a colour band that grows from the left edge (scaleX), with its content fading in
// part-way through. `play` lets a paged screen hold the wipe until the panel is on screen;
// it runs once.
export function Wipe({
  children,
  color,
  play = true,
  delay = 0,
  style,
  contentStyle,
}: {
  children?: ReactNode
  color: string
  play?: boolean
  delay?: number
  style?: StyleProp<ViewStyle>
  contentStyle?: StyleProp<ViewStyle>
}) {
  const reduce = useReducedMotion()
  const band = useSharedValue(reduce ? 1 : 0)
  const content = useSharedValue(reduce ? 1 : 0)
  useEffect(() => {
    if (!play) return
    if (reduce) {
      band.value = 1
      content.value = 1
      return
    }
    band.value = withDelay(delay, withTiming(1, { duration: dur.slower, easing: ease.out }))
    content.value = withDelay(delay + seq.wipeContent, withTiming(1, { duration: dur.slow, easing: ease.out }))
    // Once: `play` only ever flips to true.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [play])
  const bandStyle = useAnimatedStyle(() => ({ transform: [{ scaleX: band.value }] }))
  const contentAnim = useAnimatedStyle(() => ({ opacity: content.value }))
  return (
    <View style={[{ overflow: 'hidden' }, style]}>
      <Animated.View
        style={[
          { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, backgroundColor: color, transformOrigin: 'left' },
          bandStyle,
        ]}
      />
      <Animated.View style={[{ flex: 1 }, contentStyle, contentAnim]}>{children}</Animated.View>
    </View>
  )
}
