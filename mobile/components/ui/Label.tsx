import type { ReactNode } from 'react'
import { Text, type StyleProp, type TextStyle } from 'react-native'
import { type as typo, useTheme } from '../../lib/theme'

// Eyebrow label: Archivo 600, 10.5, tracking .14em, uppercase, mut.
export function Label({
  children,
  color,
  style,
  numberOfLines,
}: {
  children: ReactNode
  color?: string
  style?: StyleProp<TextStyle>
  numberOfLines?: number
}) {
  const T = useTheme()
  return (
    <Text numberOfLines={numberOfLines} style={[typo.label, { color: color ?? T.mut }, style]}>
      {children}
    </Text>
  )
}
