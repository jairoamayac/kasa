import { Stack } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import 'react-native-reanimated'
import {
  useFonts,
  Manrope_400Regular,
  Manrope_500Medium,
  Manrope_600SemiBold,
  Manrope_700Bold,
  Manrope_800ExtraBold,
} from '@expo-google-fonts/manrope'
import { AppProviders } from '@/components/app-providers'
import { KasaProvider, useKasa } from '@/lib/store'
import { t } from '@/shared/i18n'
import { colors, F } from '@/constants/app-styles'

export default function RootLayout() {
  const [loaded, error] = useFonts({ Manrope_400Regular, Manrope_500Medium, Manrope_600SemiBold, Manrope_700Bold, Manrope_800ExtraBold })
  if (!loaded && !error) return null
  return (
    <AppProviders>
      <KasaProvider>
        <Navigator />
        <StatusBar style="dark" />
      </KasaProvider>
    </AppProviders>
  )
}

/** Keyed by language so a language change remounts every screen with the new strings. */
function Navigator() {
  const { lang } = useKasa()
  return (
    <Stack
      key={lang}
      screenOptions={{
        headerStyle: { backgroundColor: colors.paper },
        headerShadowVisible: false,
        headerTintColor: colors.ink,
        headerTitleStyle: { fontFamily: F.b, fontSize: 18, color: colors.ink },
        contentStyle: { backgroundColor: colors.paper },
      }}
    >
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="scanner" options={{ title: t('Escáner', 'Scanner'), presentation: 'modal' }} />
      <Stack.Screen name="cobrar" options={{ title: t('Cobrar', 'Collect') }} />
      <Stack.Screen name="producto" options={{ title: t('Producto y costo', 'Product and cost') }} />
      <Stack.Screen name="proveedor" options={{ title: t('Proveedor', 'Supplier') }} />
      <Stack.Screen name="pagar" options={{ title: t('Pagar al proveedor', 'Pay supplier') }} />
    </Stack>
  )
}
