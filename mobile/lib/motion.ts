// mobile/lib/motion.ts - one source of truth, mirrors the web tokens.
import { Easing, withDelay, withTiming } from 'react-native-reanimated'

export const dur = { instant: 80, fast: 140, base: 220, slow: 320, slower: 520, data: 700, live: 1600 } as const
export const ease = {
  out: Easing.bezier(0.16, 1, 0.3, 1),
  standard: Easing.bezier(0.2, 0, 0, 1),
  in: Easing.bezier(0.4, 0, 1, 1),
}
export const spring = {
  snap: { damping: 22, stiffness: 320, mass: 1 },
  settle: { damping: 26, stiffness: 220, mass: 1 },
} as const
export const stagger = (i: number, step = 40, cap = 7) => Math.min(i, cap) * step

// Choreography constants from the section 07 table that are not plain duration tokens.
export const seq = {
  /** First block after the title; then `stagger` per block. */
  block: 60,
  /** Data (count-up, tick fill) starts this long after its container. */
  data: 120,
  /** Hero numeral starts here, after the hero block's scale-in. */
  heroData: 180,
  /** Line mask: per line, and between lines. */
  line: 420,
  lineGap: 60,
  /** 1X2 bar: each run, and the offset between runs. */
  run: 420,
  runGap: 120,
  /** ProbBar lg blocks. */
  probBlock: 60,
  /** Wipe: content fades in at this point. */
  wipeContent: 200,
  /** Onboarding: button rises here. */
  panelButton: 300,
  /** Live value flash: fast in, then this long out. */
  flashOut: 600,
  /** Result settle: each half of the flip. */
  flipHalf: 140,
  /** Skeleton: sweep loop, and the wait before any skeleton shows. */
  shimmer: 1200,
  skeletonWait: 200,
  /** Splash hold before the cross-fade. */
  splashHold: 200,
  /** Reduced motion: the only animation allowed is an opacity fade this long. */
  reducedFade: 120,
  /** Hit and miss tick grid: per tick. */
  gridTick: 10,
  /** Copy confirmation hold. */
  confirm: 1600,
} as const

/** Distances and scales used by the reveals. */
export const move = { rise: 12, roll: 8, pressScale: 0.97, heroScale: 0.98, ringScale: 0.8, ringOpacity: 0.6, pullTrigger: 72, pullHold: 40 } as const

// Reveal: rise. Use as entering={rise(60 + stagger(index))}
export const rise = (delay = 0) => () => {
  'worklet'
  const t = { duration: dur.slow, easing: ease.out }
  return {
    initialValues: { opacity: 0, transform: [{ translateY: 12 }] },
    animations: {
      opacity: withDelay(delay, withTiming(1, t)),
      transform: [{ translateY: withDelay(delay, withTiming(0, t)) }],
    },
  }
}
// Reveal: scale-in for the hero block.
export const scaleIn = (delay = 60) => () => {
  'worklet'
  const t = { duration: dur.slower, easing: ease.out }
  return {
    initialValues: { opacity: 0, transform: [{ scale: 0.98 }] },
    animations: {
      opacity: withDelay(delay, withTiming(1, t)),
      transform: [{ scale: withDelay(delay, withTiming(1, t)) }],
    },
  }
}
