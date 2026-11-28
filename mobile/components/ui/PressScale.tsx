import type { ReactNode } from 'react'
import { Pressable, type Insets, type StyleProp, type ViewStyle } from 'react-native'
import * as Haptics from 'expo-haptics'
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming } from 'react-native-reanimated'
import { dur, move, spring } from '../../lib/motion'

// Press feedback: scale .97, 80 ms down, spring snap back up, selection haptic.
export function PressScale({
  onPress,
  children,
  disabled,
  haptic = true,
  style,
  containerStyle,
  hitSlop,
  accessibilityLabel,
  accessibilityRole = 'button',
  accessibilityState,
  onPressIn,
  onPressOut,
}: {
  onPress?: () => void
  children: ReactNode
  disabled?: boolean
  haptic?: boolean
  /** Style of the animated inner view (the thing that scales). */
  style?: StyleProp<ViewStyle>
  /** Style of the outer Pressable (layout: flex, alignSelf, margins). */
  containerStyle?: StyleProp<ViewStyle>
  hitSlop?: number | Insets
  accessibilityLabel?: string
  accessibilityRole?: 'button' | 'link' | 'tab'
  accessibilityState?: { selected?: boolean; disabled?: boolean; busy?: boolean }
  onPressIn?: () => void
  onPressOut?: () => void
}) {
  const s = useSharedValue(1)
  const reduce = useReducedMotion()
  const anim = useAnimatedStyle(() => ({ transform: [{ scale: s.value }] }))
  return (
    <Pressable
      disabled={disabled}
      hitSlop={hitSlop}
      style={containerStyle}
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: !!disabled, ...accessibilityState }}
      onPressIn={() => {
        if (!reduce) s.value = withTiming(move.pressScale, { duration: dur.instant })
        onPressIn?.()
      }}
      onPressOut={() => {
        if (!reduce) s.value = withSpring(1, spring.snap)
        onPressOut?.()
      }}
      onPress={() => {
        if (haptic) Haptics.selectionAsync()
        onPress?.()
      }}
    >
      <Animated.View style={[style, anim]}>{children}</Animated.View>
    </Pressable>
  )
}
