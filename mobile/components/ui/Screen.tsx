import type { ReactNode } from 'react'
import { Image, Text, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native'
import { seq } from '../../lib/motion'
import { radius, size, space, themed, type as typo, useTheme } from '../../lib/theme'
import { Button } from './Button'
import { Label } from './Label'
import { MaskedLines, type MaskedLine } from './MaskedLines'
import { Rise } from './Reveal'
import { Skeleton } from './Skeleton'

// Page header: eyebrow label, Teko title revealed by a line mask, one line of copy rising
// 60 ms later.
export function ScreenHeader({
  eyebrow,
  title,
  sub,
  style,
}: {
  eyebrow?: string
  title: MaskedLine[]
  sub?: ReactNode
  style?: StyleProp<ViewStyle>
}) {
  const s = useStyles()
  return (
    <View style={[s.header, style]}>
      {eyebrow ? <Label>{eyebrow}</Label> : null}
      <MaskedLines lines={title} />
      {sub ? (
        <Rise delay={seq.block}>
          <Text style={s.sub}>{sub}</Text>
        </Rise>
      ) : null}
    </View>
  )
}

/** Section title inside a screen: Teko display-sm. */
export function SectionTitle({ children, color, style }: { children: ReactNode; color?: string; style?: StyleProp<TextStyle> }) {
  const T = useTheme()
  return <Text style={[typo.displaySm, { color: color ?? T.ink }, style]}>{children}</Text>
}

// Empty: ghost numeral 00, one sentence, at most one action.
export function EmptyState({ text, action }: { text: string; action?: ReactNode }) {
  const s = useStyles()
  return (
    <View style={s.empty}>
      <Text style={s.ghost} accessible={false} importantForAccessibility="no">
        00
      </Text>
      <Text style={s.emptyText}>{text}</Text>
      {action}
    </View>
  )
}

// Error: 3px signal left rule and a ghost retry button.
export function ErrorState({ text, retryLabel, onRetry }: { text: string; retryLabel?: string; onRetry?: () => void }) {
  const s = useStyles()
  return (
    <View style={s.error}>
      <Text style={s.errorText}>{text}</Text>
      {onRetry && retryLabel ? <Button label={retryLabel} variant="ghost" small full={false} onPress={onRetry} /> : null}
    </View>
  )
}

// Loading: skeleton cards in the final card layout. The loading sentence stays available to
// screen readers.
export function CardSkeletons({ count = 4, label }: { count?: number; label: string }) {
  const s = useStyles()
  return (
    <View accessible accessibilityLabel={label} style={{ gap: space[3] }}>
      {Array.from({ length: count }, (_, i) => (
        <View key={i} style={s.skCard}>
          <Skeleton width="40%" height={12} />
          <Skeleton width="70%" height={18} />
          <Skeleton width="60%" height={18} />
          <Skeleton height={size.chip} />
        </View>
      ))}
    </View>
  )
}

export function Crest({ uri, large = false }: { uri: string | null | undefined; large?: boolean }) {
  const d = large ? size.crestLg : size.crest
  if (!uri) return <View style={{ width: d, height: d }} />
  return <Image source={{ uri }} style={{ width: d, height: d, borderRadius: radius.xs / 2 }} resizeMode="contain" />
}

/** A 1px hairline in the theme's border colour. */
export function Hairline({ color }: { color?: string }) {
  const T = useTheme()
  return <View style={{ height: size.hairline, backgroundColor: color ?? T.bd }} />
}

const useStyles = themed((T) => ({
  header: { gap: space[2] },
  sub: { ...typo.body, color: T.mut },
  empty: { alignItems: 'center', gap: space[3], paddingVertical: space[10], paddingHorizontal: space[4] },
  ghost: { ...typo.displayXl, color: T.faint },
  emptyText: { ...typo.body, color: T.mut, textAlign: 'center' },
  error: {
    borderLeftWidth: size.rule,
    borderLeftColor: T.signal,
    backgroundColor: T.bg,
    borderTopRightRadius: radius.sm + 2,
    borderBottomRightRadius: radius.sm + 2,
    padding: space[4],
    gap: space[3],
  },
  errorText: { ...typo.body, color: T.ink },
  skCard: { backgroundColor: T.bg, borderRadius: radius.md, padding: space[4], gap: space[3] },
}))
