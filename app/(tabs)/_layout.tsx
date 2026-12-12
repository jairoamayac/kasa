import { Tabs } from 'expo-router'
import { FloatingTabBar } from '@/components/tab-bar'
import { colors } from '@/constants/app-styles'

export default function TabsLayout() {
  return (
    <Tabs
      tabBar={(props) => <FloatingTabBar {...props} />}
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.paper } }}
    >
      <Tabs.Screen name="index" options={{ title: 'Vender' }} />
      <Tabs.Screen name="costear" options={{ title: 'Costear' }} />
      <Tabs.Screen name="fondo" options={{ title: 'Reponer' }} />
      <Tabs.Screen name="proveedores" options={{ title: 'Pagar' }} />
      <Tabs.Screen name="plata" options={{ title: 'Mi plata' }} />
    </Tabs>
  )
}
