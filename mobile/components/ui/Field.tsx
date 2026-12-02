import { useRef } from 'react'
import { Pressable, TextInput, type StyleProp, type TextInputProps, type ViewStyle } from 'react-native'
import { font, radius, size, space, useTheme } from '../../lib/theme'

// Single-line text field. The box (height, border, fill) belongs to the wrapper and the
// TextInput inside keeps its natural height, centred by the wrapper. A TextInput given a
// fixed height of its own drew its text and placeholder well below centre on iOS.
export function Field({
  fontSize = 16,
  boxStyle,
  ...props
}: Omit<TextInputProps, 'style'> & { fontSize?: number; boxStyle?: StyleProp<ViewStyle> }) {
  const T = useTheme()
  const input = useRef<TextInput>(null)
  return (
    <Pressable
      // The whole box is the tap target, not just the line of text.
      onPress={() => input.current?.focus()}
      accessible={false}
      style={[
        {
          height: size.button,
          justifyContent: 'center',
          backgroundColor: T.surface,
          borderColor: T.bd,
          borderWidth: size.hairline,
          borderRadius: radius.sm,
          paddingHorizontal: space[4],
        },
        boxStyle,
      ]}
    >
      <TextInput
        ref={input}
        placeholderTextColor={T.mut}
        {...props}
        style={{
          fontFamily: font.sans,
          fontSize,
          color: T.ink,
          padding: 0,
          margin: 0,
          includeFontPadding: false,
        }}
      />
    </Pressable>
  )
}
