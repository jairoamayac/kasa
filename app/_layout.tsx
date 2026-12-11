import { Stack } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import 'react-native-reanimated'
import { AppProviders } from '@/components/app-providers'
import { KasaProvider } from '@/lib/store'
import { colors } from '@/constants/app-styles'

export default function RootLayout() {
  return (
    <AppProviders>
      <KasaProvider>
        <Stack
          screenOptions={{
            headerStyle: { backgroundColor: colors.bg },
            headerTintColor: colors.brand,
            headerTitleStyle: { fontWeight: '800' },
            contentStyle: { backgroundColor: colors.bg },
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
