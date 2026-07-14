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
  const [onboarded, setOnboarded] = useState<boolean | null>(null)
  const router = useRouter()
  const segments = useSegments()

  useEffect(() => {
    AsyncStorage.getItem('po_onboarded').then((v) => setOnboarded(v === '1'))
  }, [])

  useEffect(() => {
    if (!splashDone || onboarded === null) return
    if (!onboarded && segments[0] !== 'onboarding') router.replace('/onboarding')
  }, [splashDone, onboarded, segments, router])

  return (
    <>
      <StatusBar style="light" backgroundColor={T.page} />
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
