import { Tabs } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { T } from '../../lib/theme'

export default function TabsLayout() {
  // Keep the tab row clear of the device's home indicator / gesture bar: pad by the bottom
  // safe-area inset (min 10 so bar-less Androids still get breathing room).
  const insets = useSafeAreaInsets()
  const bottomPad = Math.max(insets.bottom, 10)
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarStyle: {
          backgroundColor: T.bg,
          borderTopColor: T.border,
          height: 58 + bottomPad,
          paddingTop: 6,
          paddingBottom: bottomPad,
        },
        tabBarActiveTintColor: T.home,
        tabBarInactiveTintColor: T.mut,
        tabBarLabelStyle: { fontSize: 11, fontWeight: '700', paddingBottom: 2 },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Fixtures', tabBarIcon: ({ color, size }) => <Ionicons name="football" color={color} size={size} /> }} />
      <Tabs.Screen name="mix" options={{ title: 'The Mix', tabBarIcon: ({ color, size }) => <Ionicons name="shuffle" color={color} size={size} /> }} />
      <Tabs.Screen name="slips" options={{ title: 'Slips', tabBarIcon: ({ color, size }) => <Ionicons name="receipt" color={color} size={size} /> }} />
      <Tabs.Screen name="results" options={{ title: 'Results', tabBarIcon: ({ color, size }) => <Ionicons name="checkmark-done" color={color} size={size} /> }} />
      <Tabs.Screen name="account" options={{ title: 'Account', tabBarIcon: ({ color, size }) => <Ionicons name="person-circle" color={color} size={size} /> }} />
    </Tabs>
  )
}
