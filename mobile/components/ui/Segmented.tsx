import { useEffect, useState } from 'react'
import { Pressable, Text, View, type StyleProp, type ViewStyle } from 'react-native'
import * as Haptics from 'expo-haptics'
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring } from 'react-native-reanimated'
import { spring } from '../../lib/motion'
import { radius, size, type as typo, useTheme } from '../../lib/theme'

const PAD = 3
const HEIGHT = size.hit - PAD * 2

// Segmented control: one inverse pill slides under the labels with a snap spring. Selection
// haptic on change.
export function Segmented<K extends string | number>({
  options,
  value,
  onChange,
  style,
}: {
  options: { key: K; label: string }[]
  value: K
  onChange: (key: K) => void
  style?: StyleProp<ViewStyle>
}) {
  const T = useTheme()
  const reduce = useReducedMotion()
  const [width, setWidth] = useState(0)
  const seg = width > 0 ? (width - PAD * 2) / options.length : 0
  const index = Math.max(0, options.findIndex((o) => o.key === value))
  const x = useSharedValue(0)

  useEffect(() => {
    if (!seg) return
    x.value = reduce ? index * seg : withSpring(index * seg, spring.snap)
  }, [index, seg, reduce, x])

  const pill = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }))
  return (
    <View
      accessibilityRole="tablist"
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      style={[{ backgroundColor: T.bg, borderRadius: radius.sm, padding: PAD, flexDirection: 'row' }, style]}
    >
      {seg > 0 ? (
        <Animated.View
          style={[
            { position: 'absolute', top: PAD, left: PAD, width: seg, height: HEIGHT, borderRadius: radius.sm - 2, backgroundColor: T.inv },
            pill,
          ]}
        />
      ) : null}
      {options.map((o) => {
        const on = o.key === value
        return (
          <Pressable
            key={String(o.key)}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            onPress={() => {
              // Re-selecting the active segment still reports (callers may re-run an action);
              // only an actual change gets the haptic.
              if (!on) Haptics.selectionAsync()
              onChange(o.key)
            }}
            style={{ flex: 1, height: HEIGHT, alignItems: 'center', justifyContent: 'center' }}
          >
            <Text numberOfLines={1} style={[typo.chip, { color: on ? T.onInv : T.mut, paddingTop: 2 }]}>
              {o.label}
            </Text>
          </Pressable>
        )
      })}
    </View>
  )
}
