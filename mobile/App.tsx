import { useRef, useState } from 'react'
import { BackHandler, Linking, Platform, StyleSheet, Text, View } from 'react-native'
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context'
import { StatusBar } from 'expo-status-bar'
import { WebView } from 'react-native-webview'
import { useEffect } from 'react'

// PitchOdds mobile: a smart shell around the live site. Auth, billing, and Pro all run in the
// page exactly as on the web (cookies persist in the webview). Native layer adds: Android back
// = browser back, external hosts (Telegram, Flutterwave checkout, bank 3DS) open in the system
// browser, and an offline screen instead of a white void. Push notifications come next.
const SITE = 'https://pitch-odds.vercel.app'
const INTERNAL_HOSTS = ['pitch-odds.vercel.app'] // + the custom TLD when it lands

export default function App() {
  const web = useRef<WebView>(null)
  const canGoBack = useRef(false)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (Platform.OS !== 'android') return
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (canGoBack.current) {
        web.current?.goBack()
        return true
      }
      return false
    })
    return () => sub.remove()
  }, [])

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
        <StatusBar style="light" backgroundColor="#070707" />
        {failed ? (
          <View style={styles.offline}>
            <Text style={styles.offlineTitle}>You’re offline</Text>
            <Text style={styles.offlineBody}>
              PitchOdds needs a connection for live predictions.
            </Text>
            <Text style={styles.retry} onPress={() => { setFailed(false); web.current?.reload() }}>
              Try again
            </Text>
          </View>
        ) : (
          <WebView
            ref={web}
            source={{ uri: SITE }}
            style={styles.web}
            // Session cookies persist -> stay signed in between launches.
            sharedCookiesEnabled
            thirdPartyCookiesEnabled
            domStorageEnabled
            pullToRefreshEnabled
            allowsBackForwardNavigationGestures
            onNavigationStateChange={(s) => { canGoBack.current = s.canGoBack }}
            onError={() => setFailed(true)}
            setSupportMultipleWindows={false}
            onShouldStartLoadWithRequest={(req) => {
              const host = new URL(req.url).hostname
              const internal =
                INTERNAL_HOSTS.some((h) => host === h || host.endsWith(`.${h}`)) ||
                // Flutterwave checkout + bank 3DS must stay in-app to complete the redirect loop.
                host.endsWith('flutterwave.com')
              if (!internal) {
                Linking.openURL(req.url).catch(() => {})
                return false
              }
              return true
            }}
          />
        )}
      </SafeAreaView>
    </SafeAreaProvider>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#070707' },
  web: { flex: 1, backgroundColor: '#070707' },
  offline: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, padding: 24 },
  offlineTitle: { color: '#f4f4ef', fontSize: 20, fontWeight: '800' },
  offlineBody: { color: '#9a9a93', fontSize: 14, textAlign: 'center' },
  retry: { color: '#c6f135', fontSize: 15, fontWeight: '700', marginTop: 8 },
})
