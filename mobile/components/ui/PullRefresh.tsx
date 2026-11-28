import { useCallback, useState } from 'react'
import { FlatList, Platform, RefreshControl, View, type FlatListProps } from 'react-native'
import * as Haptics from 'expo-haptics'
import Animated, {
  cancelAnimation,
  Easing,
  runOnJS,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSpring,
  withTiming,
} from 'react-native-reanimated'
import { dur, ease, move, spring } from '../../lib/motion'
import { space, tick, useTheme } from '../../lib/theme'
import { Ticks } from './TickBar'

const PULL_TICKS = 12
const BAR_WIDTH = PULL_TICKS * tick.pitch - tick.gap

// CellRendererComponent is left out: Animated.FlatList supplies its own.
type Props<T> = Omit<
  FlatListProps<T>,
  'refreshControl' | 'refreshing' | 'onRefresh' | 'onScroll' | 'CellRendererComponent'
> & {
  onRefresh: () => Promise<unknown>
}

// Pull to refresh with the 12-tick bar.
//
// iOS: the list's overscroll offset drives the bar on the UI thread. The ticks fill in steps
// with the pull distance, a light haptic fires as the pull crosses the trigger threshold,
// and on release the bar loops in steps (700 ms) while `onRefresh` runs, then collapses. The
// list is held down by a transform while loading so the bar never sits on the content.
//
// Android: a ScrollView has no overscroll offset to read, and this app does not ship a
// gesture library, so Android keeps the native RefreshControl (signal tint, same haptic).
export function PullRefreshList<T>({ onRefresh, ...props }: Props<T>) {
  if (Platform.OS !== 'ios') return <NativeRefreshList onRefresh={onRefresh} {...props} />
  return <TickRefreshList onRefresh={onRefresh} {...props} />
}

function NativeRefreshList<T>({ onRefresh, ...props }: Props<T>) {
  const T = useTheme()
  const [refreshing, setRefreshing] = useState(false)
  return (
    <FlatList
      {...props}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          tintColor={T.signal}
          colors={[T.signal]}
          progressBackgroundColor={T.surface}
          onRefresh={async () => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)
            setRefreshing(true)
            try {
              await onRefresh()
            } finally {
              setRefreshing(false)
            }
          }}
        />
      }
    />
  )
}

function TickRefreshList<T>({ onRefresh, ...props }: Props<T>) {
  const T = useTheme()
  const reduce = useReducedMotion()
  const pull = useSharedValue(0) // overscroll distance in px
  const armed = useSharedValue(false) // pull is past the trigger threshold
  const loading = useSharedValue(false)
  const loop = useSharedValue(0) // 0 to 1, repeating while loading
  const hold = useSharedValue(0) // list offset while loading

  const haptic = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)
  }, [])

  const start = useCallback(async () => {
    if (reduce) {
      hold.value = move.pullHold
      loop.value = 1
    } else {
      hold.value = withSpring(move.pullHold, spring.settle)
      loop.value = 0
      loop.value = withRepeat(withTiming(1, { duration: dur.data, easing: Easing.linear }), -1, false)
    }
    try {
      await onRefresh()
    } finally {
      cancelAnimation(loop)
      loading.value = false
      armed.value = false
      pull.value = 0
      hold.value = reduce ? 0 : withTiming(0, { duration: dur.base, easing: ease.in })
    }
  }, [onRefresh, reduce, hold, loop, loading, armed, pull])

  const onScroll = useAnimatedScrollHandler({
    onScroll: (e) => {
      if (loading.value) return
      const y = e.contentOffset.y
      const d = y < 0 ? -y : 0
      pull.value = d
      if (d >= move.pullTrigger && !armed.value) {
        armed.value = true
        runOnJS(haptic)()
      } else if (d < move.pullTrigger && armed.value) {
        armed.value = false
      }
    },
    onEndDrag: () => {
      if (armed.value && !loading.value) {
        loading.value = true
        runOnJS(start)()
      }
    },
  })

  // Stepped fill: whole ticks only. (Clip width is the motion spec's one non-transform
  // property, as on every tick bar.)
  const clip = useAnimatedStyle(() => {
    const p = loading.value ? loop.value : Math.min(1, pull.value / move.pullTrigger)
    return { width: Math.round(p * PULL_TICKS) * tick.pitch }
  })
  const bar = useAnimatedStyle(() => ({
    opacity: loading.value ? 1 : Math.min(1, pull.value / (move.pullTrigger / 2)),
  }))
  const list = useAnimatedStyle(() => ({ transform: [{ translateY: hold.value }] }))

  return (
    <View style={{ flex: 1 }}>
      <Animated.View
        pointerEvents="none"
        accessibilityElementsHidden
        style={[{ position: 'absolute', top: space[3], left: 0, right: 0, alignItems: 'center' }, bar]}
      >
        <View style={{ width: BAR_WIDTH, height: tick.md }}>
          <Ticks count={PULL_TICKS} color={T.sunken} height={tick.md} />
          <Animated.View style={[{ position: 'absolute', left: 0, top: 0, height: tick.md, overflow: 'hidden' }, clip]}>
            <Ticks count={PULL_TICKS} color={T.ink} height={tick.md} />
          </Animated.View>
        </View>
      </Animated.View>
      <Animated.View style={[{ flex: 1 }, list]}>
        <Animated.FlatList<T>
          {...props}
          onScroll={onScroll}
          scrollEventThrottle={16}
          alwaysBounceVertical
        />
      </Animated.View>
    </View>
  )
}
