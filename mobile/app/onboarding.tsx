import { useRef, useState } from 'react'
import { Dimensions, FlatList, Pressable, StyleSheet, Text, View } from 'react-native'
import { useRouter } from 'expo-router'
import AsyncStorage from '@react-native-async-storage/async-storage'
import * as Haptics from 'expo-haptics'
import { T } from '../lib/theme'

const { width } = Dimensions.get('window')

const SLIDES = [
  { icon: '📊', title: 'Calibrated probabilities', body: 'Every match, three markets — from one statistical model. When we say 60%, it happens about 60% of the time.' },
  { icon: '🧾', title: 'An honest track record', body: 'Every prediction is scored publicly — hits and misses. No cherry-picking, ever.' },
  { icon: '⚖️', title: 'Model vs Market', body: 'See where our numbers differ from the bookmakers’ — as context, never as tips.' },
  { icon: '🔔', title: 'Never miss kickoff', body: 'Follow your teams for alerts and a daily digest of the day’s predictions.' },
]

export default function Onboarding() {
  const [page, setPage] = useState(0)
  const list = useRef<FlatList>(null)
  const router = useRouter()

  const finish = async () => {
    await AsyncStorage.setItem('po_onboarded', '1')
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
    router.replace('/(tabs)')
  }
  const next = () => {
    if (page === SLIDES.length - 1) return finish()
    Haptics.selectionAsync()
    list.current?.scrollToIndex({ index: page + 1 })
  }

  return (
    <View style={styles.root}>
      <FlatList
        ref={list}
        data={SLIDES}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        keyExtractor={(s) => s.title}
        onMomentumScrollEnd={(e) => setPage(Math.round(e.nativeEvent.contentOffset.x / width))}
        renderItem={({ item }) => (
          <View style={[styles.slide, { width }]}>
            <Text style={styles.icon}>{item.icon}</Text>
            <Text style={styles.title}>{item.title}</Text>
            <Text style={styles.body}>{item.body}</Text>
          </View>
        )}
      />
      <View style={styles.dots}>
        {SLIDES.map((_, i) => (
          <View key={i} style={[styles.dot, i === page && styles.dotActive]} />
        ))}
      </View>
      <Pressable style={styles.cta} onPress={next}>
        <Text style={styles.ctaText}>{page === SLIDES.length - 1 ? 'Get started' : 'Next'}</Text>
      </Pressable>
      <Pressable onPress={finish}>
        <Text style={styles.skip}>Skip</Text>
      </Pressable>
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: T.page, paddingBottom: 42 },
  slide: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 36, gap: 14 },
  icon: { fontSize: 56 },
  title: { color: T.ink, fontSize: 25, fontWeight: '800', textAlign: 'center' },
  body: { color: T.mut, fontSize: 15, lineHeight: 23, textAlign: 'center' },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 7, marginBottom: 20 },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: T.border },
  dotActive: { backgroundColor: T.home, width: 20 },
  cta: { marginHorizontal: 28, backgroundColor: T.home, borderRadius: 14, paddingVertical: 15, alignItems: 'center' },
  ctaText: { color: '#000', fontSize: 16, fontWeight: '800' },
  skip: { color: T.mut, textAlign: 'center', marginTop: 14, fontSize: 14 },
})
