import { useEffect, useRef, useState } from 'react'
import { Text, View } from 'react-native'
import { CameraView, useCameraPermissions } from 'expo-camera'
import { router, useLocalSearchParams } from 'expo-router'
import { appStyles, colors, F } from '@/constants/app-styles'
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
      <Text style={[appStyles.h2, { fontSize: 22 }]}>{TITLES[mode] ?? TITLES.product}</Text>
      <View style={{ flex: 1, borderRadius: 28, overflow: 'hidden', backgroundColor: colors.night, minHeight: 280 }}>
        {permission?.granted ? (
          <CameraView
            style={{ flex: 1 }}
            facing="back"
            barcodeScannerSettings={{
              barcodeTypes: ['qr', 'ean13', 'ean8', 'upc_a', 'upc_e', 'code128', 'code39', 'itf14'],
            }}
            onBarcodeScanned={({ data }) => data && finish(data)}
          />
        ) : null}
        {permission?.granted ? (
          <View pointerEvents="none" style={{ position: 'absolute', top: '22%', left: '14%', right: '14%', bottom: '22%' }}>
            {(['tl', 'tr', 'bl', 'br'] as const).map((c) => (
              <View
                key={c}
                style={{
                  position: 'absolute',
                  width: 34,
                  height: 34,
                  borderColor: colors.sun,
                  [c[0] === 't' ? 'top' : 'bottom']: 0,
                  [c[1] === 'l' ? 'left' : 'right']: 0,
                  [c[0] === 't' ? 'borderTopWidth' : 'borderBottomWidth']: 4,
                  [c[1] === 'l' ? 'borderLeftWidth' : 'borderRightWidth']: 4,
                  borderRadius: 6,
                }}
              />
            ))}
          </View>
        ) : (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 16, gap: 12 }}>
            <Text style={{ color: '#FFF', textAlign: 'center', fontFamily: F.sb }}>Kasa necesita la cámara para escanear.</Text>
            <Btn title="Dar permiso" onPress={() => requestPermission().then(() => {})} tone="primary" />
          </View>
        )}
      </View>
      <Field label="¿Sin cámara? Escríbelo" value={manual} onChangeText={setManual} autoCapitalize="none" />
      <View style={appStyles.row}>
        <View style={{ flex: 1 }}>
          <Btn title="Usar texto" tone="primary" disabled={!manual.trim()} onPress={() => finish(manual.trim())} />
        </View>
        <View style={{ flex: 1 }}>
          <Btn title="Cancelar" tone="ghost" onPress={() => finish(null)} />
        </View>
      </View>
      <Text style={[appStyles.muted, { color: colors.muted }]}>Funciona con códigos de barras EAN/UPC y QR.</Text>
    </View>
  )
}
