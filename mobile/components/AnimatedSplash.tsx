import { useCallback, useEffect, useRef, useState } from 'react'
import { Image, View } from 'react-native'
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated'
import { dur, ease, seq } from '../lib/motion'
import { space, themed, type as typo, useTheme } from '../lib/theme'
import { Label } from './ui'

// One of these sits above the wordmark, picked at random each launch. They are generic shapes
// drawn by web/scripts/make_brand_icons.py, deliberately not any real competition's trophy.
const TROPHIES = [
  require('../assets/trophies/trophy-1.png'),
  require('../assets/trophies/trophy-2.png'),
  require('../assets/trophies/trophy-3.png'),
  require('../assets/trophies/trophy-4.png'),
  require('../assets/trophies/trophy-5.png'),
]
const TROPHY_SIZE = 84

// A trophy rises into view from its base (520 ms, a page-coloured cover sliding up off it)
// while the wordmark plays beneath it, so the splash takes no longer than it did.
// The wordmark, alive: PITCH fades in (220 ms), ODDS wipes in orange (520 ms), a 200 ms
// hold, then the whole splash cross-fades to the app (220 ms). Pure Reanimated, transform
// and opacity only: the wipe is a page-coloured cover sliding off the word.
export default function AnimatedSplash({ onDone }: { onDone: () => void }) {
  const s = useStyles()
  const reduce = useReducedMotion()
  const word = useSharedValue(reduce ? 1 : 0)
  const wipe = useSharedValue(reduce ? 1 : 0)
  const out = useSharedValue(0)
  const cup = useSharedValue(reduce ? 1 : 0)
  const T = useTheme()
  const [trophy] = useState(() => TROPHIES[Math.floor(Math.random() * TROPHIES.length)])
  const [oddsWidth, setOddsWidth] = useState(0)

  // The timeline runs once: a parent re-render with a fresh onDone must not restart it.
  const onDoneRef = useRef(onDone)
  onDoneRef.current = onDone
  const fire = useCallback(() => onDoneRef.current(), [])

  useEffect(() => {
    const finish = (f?: boolean) => {
      'worklet'
      if (f) runOnJS(fire)()
    }
    if (reduce) {
      // End state straight away; only the short opacity fade is allowed.
      out.value = withDelay(dur.slower, withTiming(1, { duration: seq.reducedFade }, finish))
      return
    }
    cup.value = withTiming(1, { duration: dur.slower, easing: ease.out })
    word.value = withTiming(1, { duration: dur.base, easing: ease.out })
    wipe.value = withDelay(dur.base, withTiming(1, { duration: dur.slower, easing: ease.out }))
    out.value = withDelay(
      dur.base + dur.slower + seq.splashHold,
      withTiming(1, { duration: dur.base, easing: ease.in }, finish)
    )
  }, [word, wipe, out, cup, fire, reduce])

  const wordStyle = useAnimatedStyle(() => ({ opacity: word.value }))
  // The cover starts over ODDS and leaves to the right, revealing it left to right.
  const coverStyle = useAnimatedStyle(() => ({ transform: [{ translateX: wipe.value * (oddsWidth + 1) }] }))
  // The cover leaves upward, so the base shows first and the trophy appears to rise.
  const cupCoverStyle = useAnimatedStyle(() => ({ transform: [{ translateY: -cup.value * (TROPHY_SIZE + 1) }] }))
  const cupStyle = useAnimatedStyle(() => ({ transform: [{ translateY: (1 - cup.value) * space[3] }] }))
  const rootStyle = useAnimatedStyle(() => ({ opacity: 1 - out.value }))

  return (
    <Animated.View style={[s.root, rootStyle]} pointerEvents="none">
      <View style={s.cupMask} accessible={false} importantForAccessibility="no-hide-descendants">
        <Animated.View style={cupStyle}>
          <Image source={trophy} style={s.cup} tintColor={T.ink} resizeMode="contain" />
        </Animated.View>
        <Animated.View style={[s.cover, cupCoverStyle]} />
      </View>
      <View style={s.row} accessible accessibilityRole="header" accessibilityLabel="PitchOdds">
        <Animated.Text style={[s.word, s.pitch, wordStyle]}>Pitch</Animated.Text>
        <View style={s.mask} onLayout={(e) => setOddsWidth(e.nativeEvent.layout.width)}>
          <Animated.Text style={[s.word, s.odds]}>Odds</Animated.Text>
          <Animated.View style={[s.cover, coverStyle]} />
        </View>
      </View>
      <Animated.View style={wordStyle}>
        <Label style={s.tag}>honest football probabilities</Label>
      </Animated.View>
    </Animated.View>
  )
}

const useStyles = themed((T) => ({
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
    gap: space[3],
  },
  row: { flexDirection: 'row', alignItems: 'flex-end' },
  word: { ...typo.displayXl },
  pitch: { color: T.ink },
  odds: { color: T.signal },
  mask: { overflow: 'hidden', paddingTop: space[2] },
  cover: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, backgroundColor: T.page },
  tag: { textAlign: 'center' },
  cupMask: { width: TROPHY_SIZE, height: TROPHY_SIZE, overflow: 'hidden' },
  cup: { width: TROPHY_SIZE, height: TROPHY_SIZE },
}))
