import { useEffect, useState } from 'react'
import { Text, TextInput, View, type TextStyle } from 'react-native'
import Animated, {
  runOnJS,
  useAnimatedProps,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated'
import { dur, ease, seq } from '../../lib/motion'

const AnimatedTextInput = Animated.createAnimatedComponent(TextInput)

// Count-up on the UI thread: a shared value runs 0 to value with withTiming and writes the
// digits straight into a native TextInput through animated props, so no React render happens
// while it counts. Once per mount; values under 10 and reduced motion show the end state.
//
// Layout: a Text holding the FINAL value is laid out normally (invisible while counting). It
// gives the box its exact width, height and baseline, so the numeral never reflows and its
// unit can sit on the same baseline. The TextInput is pinned over that box with the same
// font, an explicit lineHeight and height, zero padding and no Android font padding, which
// is what keeps Teko whole at tight line heights. When the count lands the Text is shown
// and the input unmounts (one render, at the end), so the resting state is plain Text.
export function CountUp({
  value,
  delay = seq.data,
  duration = dur.data,
  style,
}: {
  value: number
  delay?: number
  duration?: number
  /** Flattened text style; must carry fontSize and lineHeight. */
  style: TextStyle
}) {
  const reduce = useReducedMotion()
  const skip = reduce || value < 10
  const [counting, setCounting] = useState(!skip)
  const v = useSharedValue(skip ? value : 0)

  useEffect(() => {
    if (skip) return
    const done = () => setCounting(false)
    v.value = withDelay(
      delay,
      withTiming(value, { duration, easing: ease.out }, (finished) => {
        'worklet'
        if (finished) runOnJS(done)()
      })
    )
    // Once per mount: a value that changes later (live data) is simply shown.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const animatedProps = useAnimatedProps(() => {
    const text = String(Math.round(v.value))
    // `text` is the native prop Reanimated writes; TextInput's public types do not list it.
    return { text, defaultValue: text } as object
  })

  const lineHeight = style.lineHeight ?? style.fontSize
  return (
    <View>
      <Text style={[style, counting && { opacity: 0 }]}>{value}</Text>
      {counting ? (
        <AnimatedTextInput
          animatedProps={animatedProps}
          defaultValue="0"
          editable={false}
          pointerEvents="none"
          multiline={false}
          scrollEnabled={false}
          caretHidden
          underlineColorAndroid="transparent"
          accessible={false}
          importantForAccessibility="no-hide-descendants"
          style={[
            style,
            {
              position: 'absolute',
              left: 0,
              right: 0,
              // Teko styles carry negative margins (see tekoBox): the static text sits that
              // far above the wrapper's top edge, so the overlay must sit there too.
              top: typeof style.marginTop === 'number' ? style.marginTop : 0,
              height: lineHeight,
              lineHeight,
              padding: 0,
              marginTop: 0,
              marginBottom: 0,
              borderWidth: 0,
              includeFontPadding: false,
              textAlignVertical: 'center',
            },
          ]}
        />
      ) : null}
    </View>
  )
}
