import { Tabs } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { T } from '../../lib/theme'

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarStyle: { backgroundColor: T.bg, borderTopColor: T.border, height: 62, paddingTop: 6 },
        tabBarActiveTintColor: T.home,
        tabBarInactiveTintColor: T.mut,
        tabBarLabelStyle: { fontSize: 11, fontWeight: '700', paddingBottom: 6 },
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
