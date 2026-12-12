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
import { KasaProvider } from '@/lib/store'
import { colors, F } from '@/constants/app-styles'

export default function RootLayout() {
  const [loaded, error] = useFonts({ Manrope_400Regular, Manrope_500Medium, Manrope_600SemiBold, Manrope_700Bold, Manrope_800ExtraBold })
  if (!loaded && !error) return null
  return (
    <AppProviders>
      <KasaProvider>
        <Stack
          screenOptions={{
            headerStyle: { backgroundColor: colors.paper },
            headerShadowVisible: false,
            headerTintColor: colors.ink,
            headerTitleStyle: { fontFamily: F.b, fontSize: 18, color: colors.ink },
            contentStyle: { backgroundColor: colors.paper },
          }}
        >
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="scanner" options={{ title: 'Escáner', presentation: 'modal' }} />
          <Stack.Screen name="cobrar" options={{ title: 'Cobrar' }} />
          <Stack.Screen name="producto" options={{ title: 'Producto y costo' }} />
          <Stack.Screen name="proveedor" options={{ title: 'Proveedor' }} />
          <Stack.Screen name="pagar" options={{ title: 'Pagar al proveedor' }} />
        </Stack>
        <StatusBar style="dark" />
      </KasaProvider>
    </AppProviders>
  )
}
