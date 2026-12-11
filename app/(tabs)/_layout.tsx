import { Tabs } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import type { ColorValue } from 'react-native'
import { colors } from '@/constants/app-styles'

type IconName = keyof typeof Ionicons.glyphMap

const tab = (title: string, icon: IconName) => ({
  title,
  tabBarIcon: ({ color, size }: { color: ColorValue; size: number }) => <Ionicons name={icon} color={color as string} size={size} />,
})

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: colors.brand,
        tabBarInactiveTintColor: colors.muted,
        headerStyle: { backgroundColor: colors.bg },
        headerTitleStyle: { fontWeight: '800', color: colors.ink },
        tabBarStyle: { backgroundColor: colors.card },
      }}
    >
      <Tabs.Screen name="index" options={{ ...tab('Vender', 'cart-outline'), headerTitle: 'Kasa · Vender' }} />
      <Tabs.Screen name="costear" options={tab('Costear', 'calculator-outline')} />
      <Tabs.Screen name="fondo" options={tab('Reponer', 'cube-outline')} />
      <Tabs.Screen name="proveedores" options={tab('Pagar', 'send-outline')} />
      <Tabs.Screen name="plata" options={tab('Mi plata', 'wallet-outline')} />
    </Tabs>
  )
}
