import { useEffect, useState } from 'react'
import { Stack, useRouter, useSegments } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import AsyncStorage from '@react-native-async-storage/async-storage'
import AnimatedSplash from '../components/AnimatedSplash'
import { T } from '../lib/theme'

// Root: animated splash plays over everything on cold start; first-run users then get the
// onboarding carousel, returning users land straight in the tabs.
export default function RootLayout() {
  const [splashDone, setSplashDone] = useState(false)
  const router = useRouter()
  const segments = useSegments()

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
      <StatusBar style="light" />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: T.page },
          animation: 'fade',
        }}
      />
      {!splashDone && <AnimatedSplash onDone={() => setSplashDone(true)} />}
    </>
  )
}
