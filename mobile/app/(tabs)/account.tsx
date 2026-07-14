import { StyleSheet, Text, View } from 'react-native'
import { T } from '../../lib/theme'

// Placeholder — native build lands in the phased plan (docs/MOBILE-PLAN.md).
export default function Screen() {
  return (
    <View style={styles.root}>
      <Text style={styles.title}>Coming to the app soon</Text>
      <Text style={styles.body}>This screen is being rebuilt natively — phase by phase.</Text>
    </View>
  )
}
const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: T.page, alignItems: 'center', justifyContent: 'center', gap: 8, padding: 24 },
  title: { color: T.ink, fontSize: 19, fontWeight: '800' },
  body: { color: T.mut, fontSize: 14, textAlign: 'center' },
})
