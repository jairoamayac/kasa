import { Alert, Pressable, ScrollView, Text, View } from 'react-native'
import { router } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { appStyles, colors } from '@/constants/app-styles'
import { useKasa } from '@/lib/store'
import { useRates } from '@/lib/use-rates'
import { scan } from '@/lib/scan'
import { local, usd } from '@/lib/format'
import { RateBanner } from '@/components/rate-banner'
import { Btn, Card, Notice } from '@/components/ui'

export default function SellScreen() {
  const { products, cart, addToCart, setCartQty, clearCart } = useKasa()
  const { rates, country } = useRates()
  const official = rates?.official?.rate ?? null
  const total = cart.reduce((s, i) => s + i.qty * i.priceUsd, 0)

  async function scanProduct() {
    const code = await scan('product')
    if (!code) return
    const p = products.find((x) => x.barcode === code)
    if (p) {
      addToCart(p)
      return
    }
    Alert.alert('Producto nuevo', `No hay un producto con el código ${code}. ¿Lo creas con su costo de importación?`, [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Crear', onPress: () => router.push({ pathname: '/producto', params: { barcode: code } }) },
    ])
  }

  return (
    <ScrollView style={appStyles.screen} contentContainerStyle={appStyles.scroll}>
      <RateBanner />

      <Btn
        title="Escanear producto"
        icon={<Ionicons name="barcode-outline" size={20} color="#FFF" />}
        onPress={scanProduct}
      />

      {products.length === 0 ? (
        <Notice tone="brand">
          Empieza en la pestaña Costear: carga tus productos con su costo de importación y Kasa calcula el precio.
        </Notice>
      ) : (
        <Card>
          <Text style={appStyles.h2}>Productos</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {products.slice(0, 12).map((p) => (
              <Pressable
                key={p.id}
                onPress={() => addToCart(p)}
                style={{
                  borderWidth: 1,
                  borderColor: colors.line,
                  borderRadius: 12,
                  padding: 10,
                  minWidth: '47%',
                  flexGrow: 1,
                  backgroundColor: colors.bg,
                }}
              >
                <Text style={{ fontWeight: '700', color: colors.ink }} numberOfLines={1}>
                  {p.name}
                </Text>
                <Text style={appStyles.muted}>
                  {usd(p.priceUsd)} · {official ? local(p.priceUsd * official, country.currency) : '—'}
                </Text>
              </Pressable>
            ))}
          </View>
        </Card>
      )}

      <Card>
        <View style={appStyles.between}>
          <Text style={appStyles.h2}>Carrito</Text>
          {cart.length > 0 ? (
            <Text onPress={clearCart} style={[appStyles.muted, { color: colors.danger }]}>
              Vaciar
            </Text>
          ) : null}
        </View>
        {cart.length === 0 ? <Text style={appStyles.muted}>Escanea o toca un producto para agregarlo.</Text> : null}
        {cart.map((i) => (
          <View key={i.productId} style={appStyles.between}>
            <View style={{ flex: 1 }}>
              <Text style={appStyles.text} numberOfLines={1}>
                {i.name}
              </Text>
              <Text style={appStyles.muted}>{usd(i.priceUsd)} c/u</Text>
            </View>
            <View style={appStyles.row}>
              <Ionicons name="remove-circle-outline" size={26} color={colors.brand} onPress={() => setCartQty(i.productId, i.qty - 1)} />
              <Text style={{ fontWeight: '800', minWidth: 22, textAlign: 'center' }}>{i.qty}</Text>
              <Ionicons name="add-circle-outline" size={26} color={colors.brand} onPress={() => setCartQty(i.productId, i.qty + 1)} />
            </View>
          </View>
        ))}
        <View style={{ borderTopWidth: 1, borderColor: colors.line, paddingTop: 8, gap: 2 }}>
          <Text style={appStyles.big}>{usd(total)}</Text>
          <Text style={appStyles.text}>
            {official ? local(total * official, country.currency) : '—'}{' '}
            <Text style={appStyles.muted}>a tasa oficial</Text>
          </Text>
        </View>
        <Btn title="Cobrar" tone="accent" disabled={cart.length === 0} onPress={() => router.push('/cobrar')} />
      </Card>
    </ScrollView>
  )
}
