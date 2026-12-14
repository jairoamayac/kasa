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
import { t } from '@/shared/i18n'

export default function CostScreen() {
  const { products } = useKasa()
  const { rates, country } = useRates()
  const official = rates?.official?.rate ?? null
  const market = rates?.market?.rate ?? null

  return (
    <TabScreen title={t('Costear', 'Cost')} subtitle={t('costo real de importar', 'real import cost')}>
      <RateBanner ownerView />
      <Btn title={t('Nuevo producto importado', 'New imported product')} tone="primary" icon="add" arrow onPress={() => router.push('/producto')} />

      {products.length === 0 ? (
        <Card style={{ alignItems: 'center', paddingVertical: 24 }}>
          <Art name="calendar" size={84} />
          <Text style={[appStyles.h2, { textAlign: 'center' }]}>{t('De la factura al precio en 30 segundos', 'From invoice to price in 30 seconds')}</Text>
          <Body muted style={{ textAlign: 'center' }}>
            {t(
              'Pon la factura del proveedor (CNY, EUR, TRY, AED, INR o HKD), el flete, el arancel y las unidades. Kasa convierte con CoinGecko y te dice cuánto te cuesta cada unidad puesta en tienda.',
              'Enter the supplier invoice (CNY, EUR, TRY, AED, INR or HKD), freight, duty and units. Kasa converts with CoinGecko and tells you what each unit costs on your shelf.',
            )}
          </Body>
        </Card>
      ) : (
        <SectionHeader title={`${t('Tus productos', 'Your products')} · ${products.length}`} />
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
                    {p.units} u · {t('factura', 'invoice')} {p.fobAmount.toLocaleString()} {p.fobCurrency.toUpperCase()}
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={20} color={colors.ink3} />
              </View>
              <View style={[appStyles.row, { alignItems: 'flex-start', backgroundColor: colors.paper, borderRadius: 18, padding: 14 }]}>
                <Stat label={t('Costo en tienda', 'Landed cost')} value={usd(p.unitCostUsd)} size={20} />
                <Stat label={t('Precio', 'Price')} value={usd(p.priceUsd)} sub={official ? local(p.priceUsd * official, country.currency) : undefined} size={20} />
              </View>
              <View style={[appStyles.row, { flexWrap: 'wrap', gap: 6 }]}>
                <Pill icon="trending-up" text={t('Cobrando en USD: {m}', 'Paid in USD: {m}', { m: pct(m.marginIfUsd) })} tone="success" />
                {leak ? (
                  <Pill icon="trending-down" text={t('En {cur}: {m}', 'In {cur}: {m}', { cur: country.currency, m: pct(m.marginIfLocal) })} tone={m.marginIfLocal < 0 ? 'danger' : 'warn'} />
                ) : null}
              </View>
              {leak ? (
                <Text style={[appStyles.muted, { fontFamily: F.sb }]}>
                  {t('Si te pagan en {cur}, pierdes {loss} por unidad al reponer a tasa de mercado.', 'If you are paid in {cur}, you lose {loss} per unit when you restock at the market rate.', { cur: country.currency, loss: usd(m.lossPerUnitIfLocal) })}
                </Text>
              ) : null}
            </Card>
          </Pressable>
        )
      })}
    </TabScreen>
  )
}
