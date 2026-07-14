import { useEffect } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import Animated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated'
import { T } from '../lib/theme'

// The brand mark, alive: three bars rise with a stagger and a spring overshoot, the wordmark
// fades through, then the whole thing lifts away. Pure Reanimated — no bundled video/Lottie.
const BARS = [
  { color: T.away, height: 46, delay: 0 },
  { color: T.draw, height: 72, delay: 120 },
  { color: T.home, height: 104, delay: 240 },
]

export default function AnimatedSplash({ onDone }: { onDone: () => void }) {
  const word = useSharedValue(0)
  const lift = useSharedValue(0)

  useEffect(() => {
    word.value = withDelay(650, withTiming(1, { duration: 450 }))
    lift.value = withDelay(
      1700,
      withTiming(1, { duration: 420, easing: Easing.in(Easing.cubic) }, (f) => {
        if (f) runOnJS(onDone)()
      })
    )
  }, [word, lift, onDone])

  const wordStyle = useAnimatedStyle(() => ({
    opacity: word.value,
    transform: [{ translateY: (1 - word.value) * 14 }],
  }))
  const liftStyle = useAnimatedStyle(() => ({
    opacity: 1 - lift.value,
    transform: [{ translateY: lift.value * -40 }],
  }))

  return (
    <Animated.View style={[styles.root, liftStyle]} pointerEvents="none">
      <View style={styles.bars}>
        {BARS.map((b, i) => (
          <Bar key={i} {...b} />
        ))}
      </View>
      <Animated.View style={wordStyle}>
        <Text style={styles.word}>
          Pitch<Text style={{ color: T.home }}>Odds</Text>
        </Text>
        <Text style={styles.tag}>honest football probabilities</Text>
      </Animated.View>
    </Animated.View>
  )
}

function Bar({ color, height, delay }: { color: string; height: number; delay: number }) {
  const h = useSharedValue(0)
  useEffect(() => {
    h.value = withDelay(
      delay,
      withSequence(
        withSpring(height * 1.12, { damping: 12, stiffness: 160 }),
        withSpring(height, { damping: 16, stiffness: 200 })
      )
    )
  }, [h, height, delay])
  const style = useAnimatedStyle(() => ({ height: h.value }))
  return <Animated.View style={[styles.bar, { backgroundColor: color }, style]} />
}

const styles = StyleSheet.create({
  root: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: T.page,
    gap: 26,
  },
  bars: { flexDirection: 'row', alignItems: 'flex-end', gap: 12, height: 110 },
  bar: { width: 26, borderRadius: 8 },
  word: { color: T.ink, fontSize: 30, fontWeight: '800', textAlign: 'center' },
  tag: { color: T.mut, fontSize: 13, textAlign: 'center', marginTop: 4 },
})
