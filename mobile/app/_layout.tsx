import { useEffect, useState } from 'react'
import { View } from 'react-native'
import { SplashScreen, Stack, useRouter, useSegments } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { useFonts } from 'expo-font'
import { Teko_500Medium, Teko_600SemiBold, Teko_700Bold } from '@expo-google-fonts/teko'
import { Archivo_400Regular, Archivo_500Medium, Archivo_600SemiBold, Archivo_700Bold } from '@expo-google-fonts/archivo'
import AsyncStorage from '@react-native-async-storage/async-storage'
import AnimatedSplash from '../components/AnimatedSplash'
import { TourOverlay } from '../components/Tour'
import { useTheme, useThemeReady } from '../lib/theme'
import { useScreenTracking } from '../lib/track'

// Hold the native splash until Teko and Archivo are ready, so no screen ever paints in the
// system font (Roboto on Android). expo-router's SplashScreen resolves its native module
// optionally, so on a binary without it these calls are no-ops and the page-coloured view
// below covers the gap instead.
SplashScreen.preventAutoHideAsync().catch(() => {})

// Root: animated splash plays over everything on cold start; first-run users then get the
// onboarding carousel, returning users land straight in the tabs.
export default function RootLayout() {
  const T = useTheme()
  const [fontsLoaded, fontError] = useFonts({
    Teko_500Medium,
    Teko_600SemiBold,
    Teko_700Bold,
    Archivo_400Regular,
    Archivo_500Medium,
    Archivo_600SemiBold,
    Archivo_700Bold,
  })
  // A font that fails to load must not strand the user on the splash: carry on with the
  // system fallback rather than never starting.
  // The saved theme choice is read before anything paints, so a Matchday user on a
  // dark-reporting binary never sees a Floodlit frame first.
  const themeReady = useThemeReady()
  const fontsReady = (fontsLoaded || fontError != null) && themeReady
  const [splashDone, setSplashDone] = useState(false)
  const router = useRouter()
  const segments = useSegments()
  // Screens are counted once the splash has gone, so a cold start is one view, not two.
  useScreenTracking(splashDone)

  useEffect(() => {
    if (fontsReady) SplashScreen.hideAsync().catch(() => {})
  }, [fontsReady])

  // Re-read the flag on EVERY navigation: a state snapshot taken at startup goes stale the
  // moment onboarding writes it, and a stale false bounced "Get started" back to slide one.
  useEffect(() => {
    if (!splashDone) return
    AsyncStorage.getItem('po_onboarded').then((v) => {
      if (v !== '1' && segments[0] !== 'onboarding') router.replace('/onboarding')
    })
  }, [splashDone, segments, router])

  return (
    <>
      <StatusBar style={T.name === 'floodlit' ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: T.page },
          animation: 'fade',
        }}
      />
      {/* The guided tour draws over the navigator, under the splash. */}
      <TourOverlay />
      {!fontsReady && (
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: T.page }} />
      )}
      {fontsReady && !splashDone && <AnimatedSplash onDone={() => setSplashDone(true)} />}
    </>
  )
}
