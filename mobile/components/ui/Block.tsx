import type { ReactNode } from 'react'
import { View, type StyleProp, type ViewStyle } from 'react-native'
import { radius, space, useTheme, type Theme } from '../../lib/theme'

export type Tone = 'card' | 'surface' | 'inv' | 'hero' | 'signal' | 'info'

/** Colours that belong together on a block of the given tone. */
export function toneOf(T: Theme, tone: Tone) {
  switch (tone) {
    case 'inv':
      return { bg: T.inv, fg: T.onInv, mut: T.invMut, track: T.invTrack, bd: T.invMut }
    case 'hero':
      return { bg: T.hero, fg: T.onHero, mut: T.onHero, track: T.onFillTrack, bd: T.onFillTrack }
    case 'signal':
      return { bg: T.signal, fg: T.onSignal, mut: T.onSignal, track: T.onFillTrack, bd: T.onFillTrack }
    case 'info':
      return { bg: T.info, fg: T.onInfo, mut: T.onInfo, track: T.onFillTrack, bd: T.onFillTrack }
    case 'surface':
      return { bg: T.surface, fg: T.ink, mut: T.mut, track: T.sunken, bd: T.bd }
    default:
      return { bg: T.bg, fg: T.ink, mut: T.mut, track: T.sunken, bd: T.bd }
  }
}

// Flat, chunky container: solid fill, generous radius, no border, no shadow.
export function Block({
  children,
  tone = 'card',
  r = 'md',
  style,
}: {
  children: ReactNode
  tone?: Tone
  r?: keyof typeof radius
  style?: StyleProp<ViewStyle>
}) {
  const T = useTheme()
  return (
    <View
      style={[
        { backgroundColor: toneOf(T, tone).bg, borderRadius: radius[r], padding: space[4], gap: space[3] },
        style,
      ]}
    >
      {children}
    </View>
  )
}
