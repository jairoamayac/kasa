import { Pressable, Text, View } from 'react-native'
import { router } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { appStyles, colors, F } from '@/constants/app-styles'
import { useKasa } from '@/lib/store'
import { useRates } from '@/lib/use-rates'
import { local, pct, usd } from '@/lib/format'
import { marginToday } from '@/shared/pricing'
import { RateBanner } from '@/components/rate-banner'
import { Art, Avatar, Body, Btn, Card, Pill, SectionHeader, Stat, TabScreen } from '@/components/ui'

export default function CostScreen() {
  const { products } = useKasa()
  const { rates, country } = useRates()
  const official = rates?.official?.rate ?? null
  const market = rates?.market?.rate ?? null

  return (
    <TabScreen title="Costear" subtitle="costo real de importar">
      <RateBanner ownerView />
      <Btn title="Nuevo producto importado" tone="primary" icon="add" arrow onPress={() => router.push('/producto')} />

      {products.length === 0 ? (
        <Card style={{ alignItems: 'center', paddingVertical: 24 }}>
          <Art name="calendar" size={84} />
          <Text style={[appStyles.h2, { textAlign: 'center' }]}>De la factura al precio en 30 segundos</Text>
          <Body muted style={{ textAlign: 'center' }}>
            Pon la factura del proveedor (CNY, EUR, TRY, AED, INR o HKD), el flete, el arancel y las unidades. Kasa convierte con
            CoinGecko y te dice cuánto te cuesta cada unidad puesta en tienda.
          </Body>
        </Card>
      ) : (
        <SectionHeader title={`Tus productos · ${products.length}`} />
      )}

      {products.map((p) => {
        const m = marginToday(p.priceUsd, p.unitCostUsd, official, market)
        const leak = rates?.mode === 'dual' && m.marginIfLocal < m.marginIfUsd
        return (
          <Pressable key={p.id} onPress={() => router.push({ pathname: '/producto', params: { id: p.id } })}>
            <Card>
              <View style={appStyles.row}>
                <Avatar text={p.name} bg={colors.butter} />
                <View style={{ flex: 1 }}>
                  <Text style={appStyles.h2} numberOfLines={1}>
                    {p.name}
                  </Text>
                  <Text style={appStyles.muted}>
                    {p.units} u · factura {p.fobAmount.toLocaleString()} {p.fobCurrency.toUpperCase()}
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={20} color={colors.ink3} />
              </View>
              <View style={[appStyles.row, { alignItems: 'flex-start', backgroundColor: colors.paper, borderRadius: 18, padding: 14 }]}>
                <Stat label="Costo en tienda" value={usd(p.unitCostUsd)} size={20} />
                <Stat label="Precio" value={usd(p.priceUsd)} sub={official ? local(p.priceUsd * official, country.currency) : undefined} size={20} />
              </View>
              <View style={[appStyles.row, { flexWrap: 'wrap', gap: 6 }]}>
                <Pill icon="trending-up" text={`Cobrando en USD: ${pct(m.marginIfUsd)}`} tone="success" />
                {leak ? (
                  <Pill icon="trending-down" text={`En ${country.currency}: ${pct(m.marginIfLocal)}`} tone={m.marginIfLocal < 0 ? 'danger' : 'warn'} />
                ) : null}
              </View>
              {leak ? (
                <Text style={[appStyles.muted, { fontFamily: F.sb }]}>
                  Si te pagan en {country.currency}, pierdes {usd(m.lossPerUnitIfLocal)} por unidad al reponer a tasa de mercado.
                </Text>
              ) : null}
            </Card>
          </Pressable>
        )
      })}
    </TabScreen>
  )
}
