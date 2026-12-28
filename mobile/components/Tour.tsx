import { useEffect, useRef, useState } from 'react'
import { BackHandler, Text, View, type LayoutRectangle, type StyleProp, type ViewStyle } from 'react-native'
import { useRouter, useSegments } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import Animated, { FadeIn } from 'react-native-reanimated'
import { dur } from '../lib/motion'
import { radius, size, space, themed, type as typo } from '../lib/theme'
import { endTour, getTourMatch, nextTourStep, TOUR_STEPS, tourAnchor, tourRef, useTourStep, type TourScreen } from '../lib/tour'
import { Button, Label, PressScale } from './ui'

// The dimmed layer over everything but the thing being pointed at. Not a theme role: it sits
// on top of both themes and must read as "switched off" in each.
const SCRIM = 'rgba(14,14,14,0.78)'
const PAD = 6 // breathing room round the lit-up element
const MIN_LIT = 24 // less than this on screen is not worth lighting up
const CARD_ROOM = 220 // height kept free for the caption card
const POLL = 250

/** Wraps children in a view a tour step can point at. */
export function TourAnchor({ id, style, children }: { id: string; style?: StyleProp<ViewStyle>; children: React.ReactNode }) {
  return (
    <View ref={tourRef(id)} collapsable={false} style={style}>
      {children}
    </View>
  )
}

/** Mounted once at the root, above the navigator. Renders nothing unless a tour is running. */
export function TourOverlay() {
  const i = useTourStep()
  if (i === null) return null
  return <Running i={i} />
}

type Lit = { x: number; y: number; w: number; h: number }

function Running({ i }: { i: number }) {
  const s = useStyles()
  const insets = useSafeAreaInsets()
  const router = useRouter()
  const segments = useSegments() as string[]
  const root = useRef<View>(null)
  const [box, setBox] = useState<LayoutRectangle | null>(null)
  const [lit, setLit] = useState<Lit | null>(null)
  const step = TOUR_STEPS[i]
  const last = i === TOUR_STEPS.length - 1

  // Where the reader is now, read at the moment a step starts (not a dependency: the step
  // itself navigates, and reacting to that would loop).
  const here: TourScreen | 'other' =
    segments[0] === 'match'
      ? 'match'
      : segments[0] === '(tabs)'
        ? segments[1] === 'account'
          ? 'account'
          : segments[1] == null || segments[1] === 'index'
            ? 'fixtures'
            : 'other'
        : 'other'
  const hereRef = useRef(here)
  hereRef.current = here

  // Take the reader to the step's screen.
  useEffect(() => {
    const from = hereRef.current
    const want = step.screen
    if (want === from) return
    if (want === 'match') {
      const id = getTourMatch()
      // No match to open (empty slate): the step shows its words where the reader is.
      if (id != null) router.push(`/match/${id}`)
      return
    }
    const toTab = () => router.navigate(want === 'account' ? '/account' : '/(tabs)')
    if (from === 'match' && router.canGoBack()) {
      router.back()
      // The tab under the match is Fixtures; only Account needs a second move.
      if (want === 'account') {
        const t = setTimeout(toTab, POLL)
        return () => clearTimeout(t)
      }
      return
    }
    toTab()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [i])

  // Find the anchor on screen. Polled, because the thing pointed at may still be loading,
  // animating in, or scrolling into place.
  useEffect(() => {
    setLit(null)
    const measure = () => {
      const node = tourAnchor(step.anchor)
      const base = root.current
      if (!node || !base || !box) return setLit(null)
      base.measureInWindow((bx, by) => {
        node.measureInWindow((x, y, w, h) => {
          if (!(w > 0 && h > 0)) return setLit(null)
          // Overlay coordinates, padded, and cut to what is actually on screen.
          const left = Math.max(0, Math.round(x - bx - PAD))
          const top = Math.max(0, Math.round(y - by - PAD))
          const right = Math.min(box.width, Math.round(x - bx + w + PAD))
          const bottom = Math.min(box.height, Math.round(y - by + h + PAD))
          if (right - left < MIN_LIT || bottom - top < MIN_LIT) return setLit(null)
          setLit((prev) =>
            prev && prev.x === left && prev.y === top && prev.w === right - left && prev.h === bottom - top
              ? prev
              : { x: left, y: top, w: right - left, h: bottom - top }
          )
        })
      })
    }
    measure()
    const t = setInterval(measure, POLL)
    return () => clearInterval(t)
  }, [step.anchor, box])

  // Android back leaves the tour instead of the screen under it.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      endTour()
      return true
    })
    return () => sub.remove()
  }, [])

  const H = box?.height ?? 0
  const W = box?.width ?? 0
  // The caption goes on the roomier side of the lit-up element, and always stays on screen.
  const below = lit ? H - (lit.y + lit.h) >= lit.y : false
  const cardPos: ViewStyle = !lit
    ? { bottom: insets.bottom + size.tabBar + space[4] }
    : below
      ? { top: Math.min(lit.y + lit.h + space[3], H - insets.bottom - CARD_ROOM) }
      : { bottom: Math.min(H - lit.y + space[3], H - insets.top - CARD_ROOM) }

  return (
    <View
      ref={root}
      collapsable={false}
      style={s.root}
      onLayout={(e) => setBox(e.nativeEvent.layout)}
      accessibilityViewIsModal
    >
      {lit ? (
        <>
          <View style={[s.dim, { left: 0, top: 0, width: W, height: lit.y }]} />
          <View style={[s.dim, { left: 0, top: lit.y + lit.h, width: W, height: Math.max(0, H - lit.y - lit.h) }]} />
          <View style={[s.dim, { left: 0, top: lit.y, width: lit.x, height: lit.h }]} />
          <View style={[s.dim, { left: lit.x + lit.w, top: lit.y, width: Math.max(0, W - lit.x - lit.w), height: lit.h }]} />
          <View pointerEvents="none" style={[s.ring, { left: lit.x, top: lit.y, width: lit.w, height: lit.h }]} />
        </>
      ) : (
        <View style={[s.dim, s.fill]} />
      )}
      <Animated.View key={i} entering={FadeIn.duration(dur.base)} style={[s.card, cardPos]} accessibilityLiveRegion="polite">
        <Label>
          {i + 1} of {TOUR_STEPS.length}
        </Label>
        <Text style={s.text}>{step.text()}</Text>
        <View style={s.actions}>
          {last ? (
            <View />
          ) : (
            <PressScale onPress={endTour} style={s.skipHit} accessibilityRole="button" accessibilityLabel="Skip the tour">
              <Text style={s.skip}>Skip</Text>
            </PressScale>
          )}
          <Button label={last ? 'Done' : 'Next'} variant="signal" small full={false} arrow={!last} onPress={nextTourStep} />
        </View>
      </Animated.View>
    </View>
  )
}

const useStyles = themed((T) => ({
  root: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  fill: { top: 0, left: 0, right: 0, bottom: 0 },
  dim: { position: 'absolute', backgroundColor: SCRIM },
  ring: {
    position: 'absolute',
    borderWidth: size.focus,
    borderColor: T.hero,
    borderRadius: radius.sm,
  },
  card: {
    position: 'absolute',
    left: space[4],
    right: space[4],
    backgroundColor: T.surface,
    borderRadius: radius.md,
    borderWidth: size.hairline,
    borderColor: T.bd,
    padding: space[4],
    gap: space[2],
  },
  text: { ...typo.bodyLg, color: T.ink },
  actions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: space[1] },
  skipHit: { height: size.hit, justifyContent: 'center', paddingRight: space[4] },
  skip: { ...typo.body, color: T.mut },
}))
