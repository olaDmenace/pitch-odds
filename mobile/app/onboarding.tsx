import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Dimensions, FlatList, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useRouter } from 'expo-router'
import AsyncStorage from '@react-native-async-storage/async-storage'
import * as Haptics from 'expo-haptics'
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withTiming } from 'react-native-reanimated'
import { Button, MaskedLines, PressScale, Wipe, toneOf, type Tone } from '../components/ui'
import { dur, ease, move, seq } from '../lib/motion'
import { radius, size, space, themed, type as typo, useTheme } from '../lib/theme'

const { width } = Dimensions.get('window')

// `lines` is the title broken for the line mask; `band` is the panel's colour band.
const SLIDES: { title: string; lines: string[]; body: string; band: Tone }[] = [
  { title: 'Calibrated probabilities', lines: ['Calibrated', 'probabilities'], band: 'signal', body: 'Every match, three markets — from one statistical model. When we say 60%, it happens about 60% of the time.' },
  { title: 'An honest track record', lines: ['An honest', 'track record'], band: 'hero', body: 'Every prediction is scored publicly — hits and misses. No cherry-picking, ever.' },
  { title: 'Model vs Market', lines: ['Model', 'vs Market'], band: 'info', body: 'See where our numbers differ from the bookmakers’ — as context, never as tips.' },
  { title: 'Never miss kickoff', lines: ['Never miss', 'kickoff'], band: 'inv', body: 'Follow your teams for alerts and a daily digest of the day’s predictions.' },
]

export default function Onboarding() {
  const s = useStyles()
  const insets = useSafeAreaInsets()
  const [page, setPage] = useState(0)
  // A panel plays its reveal the first time it is on screen, and never again.
  const [seen, setSeen] = useState<Set<number>>(new Set([0]))
  const list = useRef<FlatList>(null)
  const router = useRouter()

  const show = (i: number) => {
    setPage(i)
    setSeen((prev) => (prev.has(i) ? prev : new Set(prev).add(i)))
  }

  const finish = async () => {
    await AsyncStorage.setItem('po_onboarded', '1')
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
    router.replace('/(tabs)')
  }
  const next = () => {
    if (page === SLIDES.length - 1) return finish()
    Haptics.selectionAsync()
    list.current?.scrollToIndex({ index: page + 1 })
  }

  return (
    <View style={[s.root, { paddingBottom: Math.max(insets.bottom, space[4]) + space[4] }]}>
      <FlatList
        ref={list}
        data={SLIDES}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        keyExtractor={(sl) => sl.title}
        extraData={seen}
        onMomentumScrollEnd={(e) => show(Math.round(e.nativeEvent.contentOffset.x / width))}
        renderItem={({ item, index }) => (
          <Panel slide={item} index={index} play={seen.has(index)} top={insets.top} />
        )}
      />
      <View style={s.dots}>
        {SLIDES.map((_, i) => (
          <View key={i} style={[s.dot, i === page && s.dotActive]} />
        ))}
      </View>
      <RiseIn>
        <Button
          label={page === SLIDES.length - 1 ? 'Get started' : 'Next'}
          variant="inv"
          arrow
          haptic={false}
          onPress={next}
          style={s.cta}
        />
        <PressScale onPress={finish} haptic={false} style={s.skipHit}>
          <Text style={s.skip}>Skip</Text>
        </PressScale>
      </RiseIn>
    </View>
  )
}

// One panel: the colour band wipes in from the left, the title lines slide up through
// their masks, then the body copy fades in.
function Panel({
  slide,
  index,
  play,
  top,
}: {
  slide: (typeof SLIDES)[number]
  index: number
  play: boolean
  top: number
}) {
  const s = useStyles()
  const T = useTheme()
  const c = toneOf(T, slide.band)
  const reduce = useReducedMotion()
  const body = useSharedValue(reduce ? 1 : 0)
  useEffect(() => {
    if (!play) return
    body.value = reduce ? 1 : withDelay(seq.panelButton, withTiming(1, { duration: dur.slow, easing: ease.out }))
    // Once: `play` only ever flips to true.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [play])
  const bodyStyle = useAnimatedStyle(() => ({
    opacity: body.value,
    transform: [{ translateY: (1 - body.value) * move.rise }],
  }))
  return (
    <View style={[s.slide, { width }]}>
      <Wipe color={c.bg} play={play} style={[s.band, { paddingTop: top + space[6] }]} contentStyle={s.bandContent}>
        <Text style={[s.count, { color: c.fg }]} accessible={false} importantForAccessibility="no">
          0{index + 1}
        </Text>
      </Wipe>
      <View style={s.copy}>
        <MaskedLines lines={slide.lines} textStyle={typo.displayLg} play={play} delay={seq.wipeContent} />
        <Animated.Text style={[s.body, bodyStyle]}>{slide.body}</Animated.Text>
      </View>
    </View>
  )
}

// The actions rise once, 300 ms after the first panel starts.
function RiseIn({ children }: { children: ReactNode }) {
  const reduce = useReducedMotion()
  const v = useSharedValue(reduce ? 1 : 0)
  useEffect(() => {
    if (reduce) return
    v.value = withDelay(seq.panelButton, withTiming(1, { duration: dur.slow, easing: ease.out }))
    // Once per mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const style = useAnimatedStyle(() => ({ opacity: v.value, transform: [{ translateY: (1 - v.value) * move.rise }] }))
  return <Animated.View style={style}>{children}</Animated.View>
}

const useStyles = themed((T) => ({
  root: { flex: 1, backgroundColor: T.page },
  slide: { flex: 1 },
  band: { flex: 5, paddingHorizontal: space[6], paddingBottom: space[4] },
  bandContent: { justifyContent: 'flex-end' },
  count: { ...typo.displayXl },
  copy: { flex: 6, paddingHorizontal: space[6], paddingTop: space[6], gap: space[4] },
  body: { ...typo.bodyLg, color: T.mut },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: space[2], marginBottom: space[5] },
  dot: { width: size.leanMark, height: size.leanMark, backgroundColor: T.bd },
  dotActive: { backgroundColor: T.signal, width: space[5], borderRadius: radius.xs / 2 },
  cta: { marginHorizontal: space[6] },
  skipHit: { height: size.hit, alignItems: 'center', justifyContent: 'center', marginTop: space[1] },
  skip: { ...typo.body, color: T.mut },
}))
