import { useEffect, useRef, useState } from 'react'
import { Text, View } from 'react-native'
import { CameraView, useCameraPermissions } from 'expo-camera'
import { router, useLocalSearchParams } from 'expo-router'
import { appStyles, colors } from '@/constants/app-styles'
import { resolveScan } from '@/lib/scan-bus'
import { Btn, Field } from '@/components/ui'

const TITLES: Record<string, string> = {
  product: 'Escanea el código de barras del producto',
  wallet: 'Escanea el QR de la wallet',
  token: 'Escanea el QR o la dirección del token',
}

export default function ScannerScreen() {
  const { mode = 'product' } = useLocalSearchParams<{ mode?: string }>()
  const [permission, requestPermission] = useCameraPermissions()
  const [manual, setManual] = useState('')
  const done = useRef(false)

  useEffect(() => {
    if (permission && !permission.granted && permission.canAskAgain) requestPermission()
  }, [permission, requestPermission])

  useEffect(() => {
    return () => {
      if (!done.current) resolveScan(null)
    }
  }, [])

  const finish = (value: string | null) => {
    if (done.current) return
    done.current = true
    resolveScan(value)
    router.back()
  }

  return (
    <View style={[appStyles.screen, { padding: 16, gap: 12 }]}>
      <Text style={appStyles.h2}>{TITLES[mode] ?? TITLES.product}</Text>
      <View style={{ flex: 1, borderRadius: 16, overflow: 'hidden', backgroundColor: '#000', minHeight: 280 }}>
        {permission?.granted ? (
          <CameraView
            style={{ flex: 1 }}
            facing="back"
            barcodeScannerSettings={{
              barcodeTypes: ['qr', 'ean13', 'ean8', 'upc_a', 'upc_e', 'code128', 'code39', 'itf14'],
            }}
            onBarcodeScanned={({ data }) => data && finish(data)}
          />
        ) : (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 16, gap: 12 }}>
            <Text style={{ color: '#FFF', textAlign: 'center' }}>Kasa necesita la cámara para escanear.</Text>
            <Btn title="Dar permiso" onPress={() => requestPermission().then(() => {})} tone="accent" />
          </View>
        )}
      </View>
      <Field label="¿Sin cámara? Escríbelo" value={manual} onChangeText={setManual} autoCapitalize="none" />
      <View style={appStyles.row}>
        <View style={{ flex: 1 }}>
          <Btn title="Usar texto" disabled={!manual.trim()} onPress={() => finish(manual.trim())} />
        </View>
        <View style={{ flex: 1 }}>
          <Btn title="Cancelar" tone="ghost" onPress={() => finish(null)} />
        </View>
      </View>
      <Text style={[appStyles.muted, { color: colors.muted }]}>Funciona con códigos de barras EAN/UPC y QR.</Text>
    </View>
  )
}
