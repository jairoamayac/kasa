import { Tabs } from 'expo-router'
import { FloatingTabBar } from '@/components/tab-bar'
import { colors } from '@/constants/app-styles'
import { t } from '@/shared/i18n'

export default function TabsLayout() {
  return (
    <Tabs
      tabBar={(props) => <FloatingTabBar {...props} />}
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.paper } }}
    >
      <Tabs.Screen name="index" options={{ title: t('Vender', 'Sell') }} />
      <Tabs.Screen name="costear" options={{ title: t('Costear', 'Cost') }} />
      <Tabs.Screen name="fondo" options={{ title: t('Reponer', 'Restock') }} />
      <Tabs.Screen name="proveedores" options={{ title: t('Pagar', 'Pay') }} />
      <Tabs.Screen name="plata" options={{ title: t('Mi plata', 'Money') }} />
    </Tabs>
  )
}
