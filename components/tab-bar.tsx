import type { ComponentProps } from 'react'
import { Pressable, Text, View } from 'react-native'
import { Tabs } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import * as Haptics from 'expo-haptics'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { colors, F } from '@/constants/app-styles'

type TabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0]
type IconName = keyof typeof Ionicons.glyphMap

export const TAB_ICONS: Record<string, [IconName, IconName]> = {
  index: ['cart', 'cart-outline'],
  costear: ['calculator', 'calculator-outline'],
  fondo: ['cube', 'cube-outline'],
  proveedores: ['paper-plane', 'paper-plane-outline'],
  plata: ['wallet', 'wallet-outline'],
}

/** Floating night pill; the active tab expands into a sun pill with its label. */
export function FloatingTabBar({ state, descriptors, emitter, navigateToTab }: TabBarProps) {
  const insets = useSafeAreaInsets()
  return (
    <View
      pointerEvents="box-none"
      style={{ position: 'absolute', left: 0, right: 0, bottom: Math.max(insets.bottom, 10) + 6, alignItems: 'center' }}
    >
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          backgroundColor: colors.night,
          borderRadius: 999,
          padding: 7,
          gap: 2,
          marginHorizontal: 14,
          shadowColor: '#000',
          shadowOpacity: 0.3,
          shadowRadius: 18,
          shadowOffset: { width: 0, height: 10 },
          elevation: 14,
        }}
      >
        {state.routes.map((route, i) => {
          const focused = state.index === i
          const label = (descriptors[route.key].options.title ?? route.name) as string
          const [on, off] = TAB_ICONS[route.name] ?? ['ellipse', 'ellipse-outline']
          return (
            <Pressable
              key={route.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: focused }}
              accessibilityLabel={label}
              onPress={() => {
                const e = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true })
                if (!focused && !e.defaultPrevented) {
                  Haptics.selectionAsync().catch(() => {})
                  navigateToTab(route.key)
                }
              }}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 6,
                height: 48,
                minWidth: 52,
                justifyContent: 'center',
                paddingHorizontal: focused ? 16 : 10,
                borderRadius: 999,
                backgroundColor: focused ? colors.sun : 'transparent',
              }}
            >
              <Ionicons name={focused ? on : off} size={20} color={focused ? colors.sunInk : 'rgba(234,246,240,0.7)'} />
              {focused ? <Text style={{ fontFamily: F.b, fontSize: 14, color: colors.sunInk }}>{label}</Text> : null}
            </Pressable>
          )
        })}
      </View>
    </View>
  )
}
