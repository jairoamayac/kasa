import { Alert, Pressable, Text, View } from 'react-native'
import { router } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { appStyles, colors, F, PASTELS, R } from '@/constants/app-styles'
import { storeLabel, useKasa } from '@/lib/store'
import { useRates } from '@/lib/use-rates'
import { scan } from '@/lib/scan'
import { local, usd } from '@/lib/format'
import { Art, Avatar, Body, Btn, Card, CoinGeckoAttribution, Eyebrow, Hero, IconBtn, Num, Pill, SectionHeader, TabScreen } from '@/components/ui'
import { t } from '@/shared/i18n'

export default function SellScreen() {
  const { products, cart, addToCart, setCartQty, clearCart, settings } = useKasa()
  const { rates, country } = useRates()
  const official = rates?.official?.rate ?? null
  const total = cart.reduce((s, i) => s + i.qty * i.priceUsd, 0)
  const items = cart.reduce((s, i) => s + i.qty, 0)

  async function scanProduct() {
    const code = await scan('product')
    if (!code) return
    const p = products.find((x) => x.barcode === code)
    if (p) {
      addToCart(p)
      return
    }
    Alert.alert(t('Producto nuevo', 'New product'), t('No hay un producto con el código {code}. ¿Lo creas con su costo de importación?', 'No product has the code {code}. Create it with its import cost?', { code }), [
      { text: t('Cancelar', 'Cancel'), style: 'cancel' },
      { text: t('Crear', 'Create'), onPress: () => router.push({ pathname: '/producto', params: { barcode: code } }) },
    ])
  }

  return (
    <TabScreen title={t('Vender', 'Sell')} subtitle={storeLabel(settings)}>
      <Hero art="cash" artSize={110}>
        <Eyebrow>{t('Total del carrito', 'Cart total')} · {items} {items === 1 ? t('artículo', 'item') : t('artículos', 'items')}</Eyebrow>
        <View style={{ gap: 2, marginTop: -4 }}>
          <Num size={54}>{usd(total)}</Num>
          <Body muted>
            {official ? t('{amount} a tasa oficial', '{amount} at the official rate', { amount: local(total * official, country.currency) }) : t('Cargando tasa oficial…', 'Loading official rate…')}
          </Body>
        </View>
        {official ? <Pill text={`${country.flag} ${rates?.official?.source?.split(' ')[0] ?? t('Oficial', 'Official')} ${local(official, country.currency)}`} tone="ink" /> : null}
        <View style={{ flexDirection: 'row', gap: 10, marginTop: 4 }}>
          <Btn title={t('Escanear', 'Scan')} tone="glass" icon="barcode-outline" onPress={scanProduct} style={{ flex: 1 }} />
          <Btn title={t('Cobrar', 'Collect')} tone="primary" arrow disabled={cart.length === 0} onPress={() => router.push('/cobrar')} style={{ flex: 1.25 }} />
        </View>
        <CoinGeckoAttribution />
      </Hero>

      {products.length === 0 ? (
        <Card style={{ alignItems: 'center', paddingVertical: 26 }}>
          <Art name="coins" size={92} />
          <Text style={[appStyles.h2, { textAlign: 'center' }]}>{t('Carga tu primer producto importado', 'Add your first imported product')}</Text>
          <Body muted style={{ textAlign: 'center' }}>
            {t('En Costear pones la factura del proveedor, el flete y el arancel. Kasa calcula tu costo real y el precio para reponer.', 'In Cost you enter the supplier invoice, freight and duty. Kasa works out your real cost and the price that lets you restock.')}
          </Body>
          <Btn title={t('Ir a Costear', 'Go to Cost')} arrow onPress={() => router.push('/costear')} style={{ alignSelf: 'stretch' }} />
        </Card>
      ) : (
        <>
          <SectionHeader title={t('Productos', 'Products')} action={t('+ Nuevo', '+ New')} onAction={() => router.push('/producto')} />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {products.slice(0, 12).map((p, i) => {
              const inCart = cart.find((c) => c.productId === p.id)?.qty ?? 0
              return (
                <Pressable
                  key={p.id}
                  onPress={() => addToCart(p)}
                  style={({ pressed }) => ({
                    width: '48.4%',
                    borderRadius: R.lg,
                    padding: 14,
                    gap: 8,
                    backgroundColor: PASTELS[i % PASTELS.length],
                    transform: [{ scale: pressed ? 0.97 : 1 }],
                  })}
                >
                  <View style={appStyles.between}>
                    <Avatar text={p.name} bg="rgba(255,255,255,0.7)" size={34} />
                    {inCart ? (
                      <View style={{ backgroundColor: colors.ink, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3 }}>
                        <Text style={{ color: '#FFF', fontFamily: F.xb, fontSize: 12 }}>×{inCart}</Text>
                      </View>
                    ) : (
                      <Ionicons name="add-circle" size={26} color={colors.ink} />
                    )}
                  </View>
                  <Text style={{ fontFamily: F.b, fontSize: 15, color: colors.ink }} numberOfLines={2}>
                    {p.name}
                  </Text>
                  <View>
                    <Text style={{ fontFamily: F.b, fontSize: 22, letterSpacing: -0.8, color: colors.ink }}>{usd(p.priceUsd)}</Text>
                    <Text style={appStyles.muted} numberOfLines={1}>
                      {official ? local(p.priceUsd * official, country.currency) : '—'}
                    </Text>
                  </View>
                </Pressable>
              )
            })}
          </View>
        </>
      )}

      {cart.length > 0 ? (
        <>
          <SectionHeader title={t('Carrito', 'Cart')} action={t('Vaciar', 'Clear')} onAction={clearCart} />
          <Card style={{ paddingVertical: 8 }}>
            {cart.map((i, idx) => (
              <View
                key={i.productId}
                style={[appStyles.row, { paddingVertical: 10, borderBottomWidth: idx === cart.length - 1 ? 0 : 1, borderColor: colors.line }]}
              >
                <View style={{ flex: 1 }}>
                  <Text style={{ fontFamily: F.b, fontSize: 15, color: colors.ink }} numberOfLines={1}>
                    {i.name}
                  </Text>
                  <Text style={appStyles.muted}>
                    {usd(i.priceUsd)} {t('c/u', 'each')} · {usd(i.qty * i.priceUsd)}
                  </Text>
                </View>
                <View style={[appStyles.row, { backgroundColor: colors.paper, borderRadius: 999, padding: 4, gap: 6 }]}>
                  <IconBtn icon="remove" size={32} onPress={() => setCartQty(i.productId, i.qty - 1)} />
                  <Text style={{ fontFamily: F.xb, fontSize: 15, minWidth: 18, textAlign: 'center', color: colors.ink }}>{i.qty}</Text>
                  <IconBtn icon="add" tone="ink" size={32} onPress={() => setCartQty(i.productId, i.qty + 1)} />
                </View>
              </View>
            ))}
          </Card>
        </>
      ) : null}
    </TabScreen>
  )
}
