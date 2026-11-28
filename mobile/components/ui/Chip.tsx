import { useEffect, useRef, useState } from 'react'
import { Text, View, type StyleProp, type ViewStyle } from 'react-native'
import * as Haptics from 'expo-haptics'
import Animated, { runOnJS, useAnimatedStyle, useReducedMotion, useSharedValue, withSequence, withTiming } from 'react-native-reanimated'
import { ease, seq } from '../../lib/motion'
import { radius, size, space, type as typo, useTheme, type Theme } from '../../lib/theme'
import { PressScale } from './PressScale'

export type ChipTone = 'outline' | 'solid' | 'hit' | 'miss' | 'pending' | 'pro' | 'live' | 'low' | 'onFill'

function colours(T: Theme, tone: ChipTone) {
  switch (tone) {
    case 'solid':
      return { bg: T.inv, fg: T.onInv, bd: T.inv }
    case 'hit':
      return { bg: T.hit, fg: T.onHit, bd: T.hit }
    case 'miss':
      // Same size and weight as a hit: a miss is never faded or hidden.
      return { bg: T.miss, fg: T.onMiss, bd: T.miss }
    case 'pro':
      return { bg: T.hero, fg: T.onHero, bd: T.hero }
    case 'live':
      return { bg: T.signal, fg: T.onSignal, bd: T.signal }
    case 'onFill':
      // Outlined chip on a hero or signal block.
      return { bg: 'transparent', fg: T.onHero, bd: T.onHero }
    case 'low':
      return { bg: 'transparent', fg: T.mut, bd: T.ink }
    default:
      return { bg: 'transparent', fg: T.mut, bd: T.bd }
  }
}

// Chip: height 28, Teko 600 16, pill. Hit and miss are solid fills of equal weight; pending
// is outlined; Pro is hero yellow. A chip that changes from pending to hit or miss while
// mounted plays the settle flip (collapse, swap at the midpoint, expand) with a haptic.
export function Chip({
  label,
  tone = 'outline',
  onPress,
  maxWidth,
  style,
}: {
  label: string
  tone?: ChipTone
  onPress?: () => void
  maxWidth?: number
  style?: StyleProp<ViewStyle>
}) {
  const T = useTheme()
  const reduce = useReducedMotion()
  const [shown, setShown] = useState({ tone, label })
  const prev = useRef(tone)
  const flip = useSharedValue(1)

  useEffect(() => {
    const was = prev.current
    prev.current = tone
    const settles = was === 'pending' && (tone === 'hit' || tone === 'miss')
    if (!settles || reduce) {
      setShown({ tone, label })
      return
    }
    const swap = () => setShown({ tone, label })
    flip.value = withSequence(
      withTiming(0, { duration: seq.flipHalf, easing: ease.standard }, (done) => {
        if (done) runOnJS(swap)()
      }),
      withTiming(1, { duration: seq.flipHalf, easing: ease.standard })
    )
    if (tone === 'hit') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
    else Haptics.selectionAsync()
  }, [tone, label, reduce, flip])

  const flipStyle = useAnimatedStyle(() => ({ transform: [{ scaleY: flip.value }] }))
  const c = colours(T, shown.tone)
  const body = (
    <Animated.View
      style={[
        {
          height: size.chip,
          paddingHorizontal: space[3],
          borderRadius: radius.full,
          borderWidth: size.hairline,
          borderColor: c.bd,
          backgroundColor: c.bg,
          alignItems: 'center',
          justifyContent: 'center',
          maxWidth,
        },
        flipStyle,
        onPress ? undefined : style,
      ]}
    >
      <Text numberOfLines={1} style={[typo.chip, { color: c.fg, paddingTop: 2 }]}>
        {shown.label}
      </Text>
    </Animated.View>
  )
  if (!onPress) return <View style={{ alignSelf: 'flex-start' }}>{body}</View>
  // 28 tall with an 8px slop each side: a 44px touch target.
  return (
    <PressScale
      onPress={onPress}
      hitSlop={(size.hit - size.chip) / 2}
      containerStyle={style}
      accessibilityState={{ selected: tone === 'solid' }}
    >
      {body}
    </PressScale>
  )
}
