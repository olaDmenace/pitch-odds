// Design tokens, mirrored from the web redesign (PITCHODDS_REDESIGN_HANDOFF.html, sections
// 03 to 05). Two themes, one set of role names: Matchday (light, default) and Floodlit (dark).
// Screens never hold a hex literal: they read roles through useTheme() / themed().
import { useMemo, useSyncExternalStore } from 'react'
import { StyleSheet, useColorScheme, type ImageStyle, type TextStyle, type ViewStyle } from 'react-native'
import AsyncStorage from '@react-native-async-storage/async-storage'

export type Theme = {
  name: 'matchday' | 'floodlit'
  page: string
  bg: string
  surface: string
  sunken: string
  bd: string
  ink: string
  ink2: string
  mut: string
  faint: string
  inv: string
  onInv: string
  invMut: string
  signal: string
  onSignal: string
  signalInk: string
  hero: string
  onHero: string
  info: string
  onInfo: string
  hit: string
  onHit: string
  miss: string
  onMiss: string
  /** Empty ticks on a hero or signal block: ink at 16 percent. */
  onFillTrack: string
  /** Empty ticks on an inverse block. */
  invTrack: string
}

export const matchday: Theme = {
  name: 'matchday',
  page: '#F3F2EE',
  bg: '#E9E7E2',
  surface: '#FFFFFF',
  sunken: '#DEDCD6',
  bd: '#D5D2CA',
  ink: '#0E0E0E',
  ink2: '#55544F',
  mut: '#5F5E59',
  faint: '#9A9993',
  inv: '#0E0E0E',
  onInv: '#F3F2EE',
  invMut: '#A3A29C',
  signal: '#FF4B1F',
  onSignal: '#0E0E0E',
  signalInk: '#C9340E',
  hero: '#FDCD04',
  onHero: '#0E0E0E',
  info: '#04D9FD',
  onInfo: '#0E0E0E',
  hit: '#15803D',
  onHit: '#FFFFFF',
  miss: '#0E0E0E',
  onMiss: '#F3F2EE',
  onFillTrack: 'rgba(14,14,14,0.16)',
  invTrack: 'rgba(243,242,238,0.18)',
}

export const floodlit: Theme = {
  name: 'floodlit',
  page: '#0E0E0E',
  bg: '#1C1C1B',
  surface: '#2A2A28',
  sunken: '#151514',
  bd: '#2F2F2C',
  ink: '#F3F2EE',
  ink2: '#A3A29C',
  mut: '#A3A29C',
  faint: '#6B6A65',
  inv: '#F3F2EE',
  onInv: '#0E0E0E',
  invMut: '#5F5E59',
  signal: '#FF4B1F',
  onSignal: '#0E0E0E',
  signalInk: '#FF4B1F',
  hero: '#FDCD04',
  onHero: '#0E0E0E',
  info: '#04D9FD',
  onInfo: '#0E0E0E',
  hit: '#22C55E',
  onHit: '#0E0E0E',
  miss: '#F3F2EE',
  onMiss: '#0E0E0E',
  onFillTrack: 'rgba(14,14,14,0.16)',
  invTrack: 'rgba(14,14,14,0.16)',
}

// Theme setting: System (follow the device), or an explicit Matchday / Floodlit choice.
// Persisted in AsyncStorage. An explicit choice ALWAYS wins over the system value: binaries
// built with userInterfaceStyle "dark" report dark for ever, and this setting is how those
// users reach Matchday without a store build.
export type ThemePref = 'system' | Theme['name']
export const THEME_PREFS: { key: ThemePref; label: string }[] = [
  { key: 'system', label: 'System' },
  { key: 'matchday', label: 'Matchday' },
  { key: 'floodlit', label: 'Floodlit' },
]

const PREF_KEY = 'po_theme'
let pref: ThemePref = 'system'
let prefLoaded = false
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}
const isPref = (v: unknown): v is ThemePref => v === 'system' || v === 'matchday' || v === 'floodlit'

// Read the saved choice once at startup. A failed read leaves the System default.
AsyncStorage.getItem(PREF_KEY)
  .then((v) => {
    if (isPref(v)) pref = v
  })
  .catch(() => {})
  .finally(() => {
    prefLoaded = true
    emit()
  })

export function setThemePref(next: ThemePref) {
  pref = next
  emit()
  AsyncStorage.setItem(PREF_KEY, next).catch(() => {})
}

/** The saved setting (not the resolved theme). */
export function useThemePref(): ThemePref {
  return useSyncExternalStore(subscribe, () => pref)
}

/** True once the saved setting has been read; the root holds the splash until then. */
export function useThemeReady(): boolean {
  return useSyncExternalStore(subscribe, () => prefLoaded)
}

/** The resolved theme: an explicit choice, else the system scheme (Matchday unless dark). */
export function useTheme(): Theme {
  const system = useColorScheme()
  const chosen = useThemePref()
  if (chosen === 'matchday') return matchday
  if (chosen === 'floodlit') return floodlit
  return system === 'dark' ? floodlit : matchday
}

// Font families as loaded in app/_layout.tsx. One family per weight: never combine these
// with fontWeight, or Android falls back to Roboto.
export const font = {
  display: 'Teko_700Bold',
  displaySemi: 'Teko_600SemiBold',
  displayMedium: 'Teko_500Medium',
  sans: 'Archivo_400Regular',
  sansMedium: 'Archivo_500Medium',
  sansSemi: 'Archivo_600SemiBold',
  sansBold: 'Archivo_700Bold',
} as const

// Teko's own metrics (units per em 1000): ascent 0.958, descent 0.475, cap height 0.642.
// React Native clips a line of text to its line box and hangs the baseline `descent` above
// the bottom of that box, so any lineHeight under ~1.12em shaves the top off the capitals
// (0.85em, the old numeral value, cut 40% of them; accented capitals need more room still).
// So Teko always renders at its natural line height, where nothing is clipped on either
// platform, and negative margins pull the layout box back in to the tight line the design
// asks for, centred on the capitals. Never set lineHeight on Teko directly: use tekoBox.
const TEKO = { ascent: 0.958, descent: 0.475, cap: 0.642 } as const

/** Line box for Teko at `fontSize`, laid out as if its line height were `lh` em. */
export const tekoBox = (fontSize: number, lh: number): TextStyle => {
  const gap = (lh - TEKO.cap) / 2 // space wanted above and below the capitals
  return {
    fontSize,
    lineHeight: Math.ceil(fontSize * (TEKO.ascent + TEKO.descent)),
    marginTop: Math.round(fontSize * (gap - (TEKO.ascent - TEKO.cap))),
    marginBottom: Math.round(fontSize * (gap - TEKO.descent)),
  }
}

const teko = (fontFamily: string, fontSize: number, lh: number, extra?: TextStyle): TextStyle => ({
  fontFamily,
  ...tekoBox(fontSize, lh),
  textTransform: 'uppercase',
  fontVariant: ['tabular-nums', 'lining-nums'],
  includeFontPadding: false,
  ...extra,
})
const archivo = (fontFamily: string, fontSize: number, lh: number, extra?: TextStyle): TextStyle => ({
  fontFamily,
  fontSize,
  lineHeight: Math.round(fontSize * lh),
  ...extra,
})

// Type scale, mobile column of the section 04 table.
export const type = {
  displayXl: teko(font.display, 72, 0.85),
  displayLg: teko(font.display, 56, 0.88),
  displayMd: teko(font.display, 40, 0.9),
  displaySm: teko(font.displaySemi, 28, 0.95),
  numLg: teko(font.display, 48, 0.85),
  numMd: teko(font.displaySemi, 28, 1),
  numSm: teko(font.displaySemi, 20, 1),
  button: teko(font.displaySemi, 18, 1, { letterSpacing: 0.72 }),
  chip: teko(font.displaySemi, 16, 1, { letterSpacing: 0.48 }),
  tab: teko(font.displaySemi, 12, 1, { letterSpacing: 0.48 }),
  bodyLg: archivo(font.sans, 16, 1.55),
  body: archivo(font.sans, 14, 1.5),
  bodySm: archivo(font.sansMedium, 12.5, 1.45),
  bodyBold: archivo(font.sansBold, 14, 1.5),
  label: archivo(font.sansSemi, 10.5, 1.2, { letterSpacing: 1.47, textTransform: 'uppercase' }),
  team: archivo(font.sansBold, 15, 1.25),
} satisfies Record<string, TextStyle>

export const radius = { xs: 6, sm: 10, md: 16, lg: 24, full: 999 } as const

export const space = { 1: 4, 2: 8, 3: 12, 4: 16, 5: 20, 6: 24, 8: 32, 10: 40, 12: 48, 16: 64 } as const

/** Tick geometry: 3px tick, 2px gap; bar heights sm / md / lg. */
export const tick = { w: 3, gap: 2, pitch: 5, sm: 10, md: 16, lg: 28 } as const

/** Fixed chrome sizes. */
export const size = {
  tabBar: 64,
  tabIcon: 22,
  tabDot: 4,
  button: 48,
  buttonSm: 34,
  chip: 28,
  hit: 44,
  crest: 22,
  crestLg: 30,
  leanMark: 6,
  liveDot: 10,
  row: 56,
  rule: 3,
  hairline: 1,
  focus: 2,
} as const

/** Pressed / disabled opacity steps (the only non-token alpha screens may use). */
export const alpha = { disabled: 0.6, scrim: 0.5, ghost: 0.5 } as const

type NamedStyles<S> = { [K in keyof S]: ViewStyle | TextStyle | ImageStyle }

/**
 * Theme-aware StyleSheet: `const useStyles = themed((T) => ({ ... }))`, then
 * `const s = useStyles()` inside the component. One sheet is built per theme and cached.
 */
export function themed<S extends NamedStyles<S>>(factory: (T: Theme) => S): () => S {
  const cache: Partial<Record<Theme['name'], S>> = {}
  return function useStyles(): S {
    const T = useTheme()
    return useMemo(() => {
      let sheet = cache[T.name]
      if (!sheet) {
        sheet = StyleSheet.create(factory(T)) as S
        cache[T.name] = sheet
      }
      return sheet
    }, [T])
  }
}
