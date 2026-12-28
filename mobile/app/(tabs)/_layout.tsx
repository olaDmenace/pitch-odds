import { useEffect, type ComponentProps } from 'react'
import { Pressable, Text, View } from 'react-native'
import { Tabs } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import * as Haptics from 'expo-haptics'
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated'
import { dur, ease } from '../../lib/motion'
import { radius, size, space, themed, type as typo, useTheme } from '../../lib/theme'
import { tourRef } from '../../lib/tour'

type TabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0]

export default function TabsLayout() {
  return (
    <Tabs screenOptions={{ headerShown: false }} tabBar={(props) => <TabBar {...props} />}>
      <Tabs.Screen name="index" options={{ title: 'Fixtures', tabBarIcon: ({ color, size }) => <Ionicons name="football" color={color} size={size} /> }} />
      <Tabs.Screen name="mix" options={{ title: 'The Mix', tabBarIcon: ({ color, size }) => <Ionicons name="shuffle" color={color} size={size} /> }} />
      <Tabs.Screen name="slips" options={{ title: 'Slips', tabBarIcon: ({ color, size }) => <Ionicons name="receipt" color={color} size={size} /> }} />
      <Tabs.Screen name="results" options={{ title: 'Results', tabBarIcon: ({ color, size }) => <Ionicons name="checkmark-done" color={color} size={size} /> }} />
      <Tabs.Screen name="account" options={{ title: 'Account', tabBarIcon: ({ color, size }) => <Ionicons name="person-circle" color={color} size={size} /> }} />
    </Tabs>
  )
}

// Custom tab bar: surface fill, top hairline, 64 plus the bottom safe area. Icon 22 over a
// Teko 600 12 label. Active is ink with a 4px signal dot that scales in; inactive is faint.
function TabBar({ state, descriptors, navigation, insets }: TabBarProps) {
  const s = useStyles()
  const T = useTheme()
  return (
    <View style={[s.bar, { height: size.tabBar + insets.bottom, paddingBottom: insets.bottom }]} accessibilityRole="tablist">
      {state.routes.map((route, index) => {
        const focused = state.index === index
        const { options } = descriptors[route.key]
        const title = options.title ?? route.name
        const color = focused ? T.ink : T.faint
        const onPress = () => {
          Haptics.selectionAsync()
          const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true })
          if (!focused && !event.defaultPrevented) navigation.navigate(route.name, route.params)
        }
        return (
          <Pressable
            key={route.key}
            // The guided tour points at tabs by route name.
            ref={tourRef(`tab-${route.name}`)}
            accessibilityRole="tab"
            accessibilityState={{ selected: focused }}
            accessibilityLabel={options.tabBarAccessibilityLabel ?? title}
            onPress={onPress}
            onLongPress={() => navigation.emit({ type: 'tabLongPress', target: route.key })}
            style={s.tab}
          >
            {options.tabBarIcon?.({ focused, color, size: size.tabIcon })}
            <Text numberOfLines={1} style={[s.label, { color }]}>
              {title}
            </Text>
            <Dot on={focused} />
          </Pressable>
        )
      })}
    </View>
  )
}

function Dot({ on }: { on: boolean }) {
  const s = useStyles()
  const reduce = useReducedMotion()
  const v = useSharedValue(on ? 1 : 0)
  useEffect(() => {
    v.value = reduce ? (on ? 1 : 0) : withTiming(on ? 1 : 0, { duration: dur.fast, easing: ease.out })
  }, [on, reduce, v])
  const style = useAnimatedStyle(() => ({ transform: [{ scale: v.value }] }))
  return <Animated.View style={[s.dot, style]} />
}

const useStyles = themed((T) => ({
  bar: {
    flexDirection: 'row',
    backgroundColor: T.surface,
    borderTopWidth: size.hairline,
    borderTopColor: T.bd,
  },
  tab: { flex: 1, height: size.tabBar, alignItems: 'center', justifyContent: 'center', gap: space[1] },
  // The label fills the tab and centres its own glyphs. Left to size itself, its box was
  // measured wider than the Teko glyphs drawn in it, so the text sat left of the icon.
  label: { ...typo.tab, alignSelf: 'stretch', textAlign: 'center' },
  dot: { width: size.tabDot, height: size.tabDot, borderRadius: radius.full, backgroundColor: T.signal },
}))
