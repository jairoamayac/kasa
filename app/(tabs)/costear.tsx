import { ScrollView, Text, View } from 'react-native'
import { router } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { appStyles, colors } from '@/constants/app-styles'
import { useKasa } from '@/lib/store'
import { useRates } from '@/lib/use-rates'
import { local, pct, usd } from '@/lib/format'
import { marginToday } from '@/shared/pricing'
import { RateBanner } from '@/components/rate-banner'
import { Btn, Card, Notice, Pill } from '@/components/ui'

export default function CostScreen() {
  const { products } = useKasa()
  const { rates, country } = useRates()
  const official = rates?.official?.rate ?? null
  const market = rates?.market?.rate ?? null

  return (
    <ScrollView style={appStyles.screen} contentContainerStyle={appStyles.scroll}>
      <RateBanner ownerView />
      <Btn
        title="Nuevo producto importado"
        icon={<Ionicons name="add-circle-outline" size={20} color="#FFF" />}
        onPress={() => router.push('/producto')}
      />
      {products.length === 0 ? (
        <Notice tone="brand">
          Carga la factura del proveedor (en CNY, EUR, TRY, AED, INR o HKD), el flete, el arancel y las unidades. Kasa convierte
          con tasas de CoinGecko y calcula tu costo real por unidad y el precio para reponer.
        </Notice>
      ) : null}
      {products.map((p) => {
        const m = marginToday(p.priceUsd, p.unitCostUsd, official, market)
        const leak = rates?.mode === 'dual' && m.marginIfLocal < m.marginIfUsd
        return (
          <Card key={p.id}>
            <View style={appStyles.between}>
              <Text style={[appStyles.h2, { flex: 1 }]} numberOfLines={1}>
                {p.name}
              </Text>
              <Ionicons name="create-outline" size={22} color={colors.brand} onPress={() => router.push({ pathname: '/producto', params: { id: p.id } })} />
            </View>
            <Text style={appStyles.text}>
              Costo puesto en tienda: <Text style={{ fontWeight: '800' }}>{usd(p.unitCostUsd)}</Text> · Precio:{' '}
              <Text style={{ fontWeight: '800' }}>{usd(p.priceUsd)}</Text>
            </Text>
            <Text style={appStyles.muted}>Al cliente: {official ? local(p.priceUsd * official, country.currency) : '—'} (tasa oficial)</Text>
            <View style={appStyles.row}>
              <Pill text={`Margen en USD ${pct(m.marginIfUsd)}`} tone="success" />
              {leak ? <Pill text={`En ${country.currency}: ${pct(m.marginIfLocal)}`} tone={m.marginIfLocal < 0 ? 'danger' : 'warn'} /> : null}
            </View>
            {leak ? (
              <Text style={appStyles.muted}>
                Si te pagan en {country.currency}, pierdes {usd(m.lossPerUnitIfLocal)} por unidad al reponer a tasa de mercado.
              </Text>
            ) : null}
          </Card>
        )
      })}
    </ScrollView>
  )
}
