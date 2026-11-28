import { Text, type StyleProp, type ViewStyle } from 'react-native'
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated'
import { dur, ease } from '../../lib/motion'
import { radius, size, space, type as typo, useTheme, type Theme } from '../../lib/theme'
import { PressScale } from './PressScale'

export type ButtonVariant = 'inv' | 'signal' | 'hero' | 'ghost' | 'ghostOnFill' | 'solidOnFill'

function colours(T: Theme, v: ButtonVariant, disabled: boolean) {
  // Disabled: sunken fill, faint text.
  if (disabled) return { bg: T.sunken, fg: T.faint, bd: T.sunken }
  switch (v) {
    case 'signal':
      return { bg: T.signal, fg: T.onSignal, bd: T.signal }
    case 'hero':
      return { bg: T.hero, fg: T.onHero, bd: T.hero }
    case 'ghost':
      return { bg: 'transparent', fg: T.ink, bd: T.bd }
    case 'solidOnFill':
      // Primary action on a hero block: ink in both themes.
      return { bg: T.onHero, fg: T.hero, bd: T.onHero }
    case 'ghostOnFill':
      // Ghost on a hero or signal block, where the text must stay ink in both themes.
      return { bg: 'transparent', fg: T.onHero, bd: T.onFillTrack }
    default:
      return { bg: T.inv, fg: T.onInv, bd: T.inv }
  }
}

const ARROW_SHIFT = 4

// Button: height 48, radius 10, Teko 600 18. Press scales to .97 with a selection haptic;
// the optional arrow nudges 4px on press.
export function Button({
  label,
  onPress,
  variant = 'inv',
  small = false,
  disabled = false,
  arrow = false,
  haptic = true,
  full = true,
  style,
}: {
  label: string
  onPress?: () => void
  variant?: ButtonVariant
  small?: boolean
  disabled?: boolean
  arrow?: boolean
  haptic?: boolean
  /** Stretch to the container width (default) or hug the label. */
  full?: boolean
  style?: StyleProp<ViewStyle>
}) {
  const T = useTheme()
  const reduce = useReducedMotion()
  const c = colours(T, variant, disabled)
  const x = useSharedValue(0)
  const arrowStyle = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }))
  return (
    <PressScale
      onPress={onPress}
      disabled={disabled}
      haptic={haptic}
      containerStyle={[full ? { alignSelf: 'stretch' } : { alignSelf: 'flex-start' }, style]}
      onPressIn={() => {
        if (!reduce) x.value = withTiming(ARROW_SHIFT, { duration: dur.fast, easing: ease.out })
      }}
      onPressOut={() => {
        if (!reduce) x.value = withTiming(0, { duration: dur.fast, easing: ease.out })
      }}
      style={{
        height: small ? size.buttonSm : size.button,
        paddingHorizontal: small ? space[3] : space[5],
        borderRadius: small ? radius.xs + 2 : radius.sm,
        borderWidth: size.hairline,
        borderColor: c.bd,
        backgroundColor: c.bg,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: space[2],
      }}
    >
      <Text numberOfLines={1} style={[small ? typo.chip : typo.button, { color: c.fg, paddingTop: 2, flexShrink: 1 }]}>
        {label}
      </Text>
      {arrow ? (
        <Animated.Text style={[small ? typo.chip : typo.button, { color: c.fg }, arrowStyle]}>{'→'}</Animated.Text>
      ) : null}
    </PressScale>
  )
}
