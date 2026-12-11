import { Text, View } from 'react-native'
import { appStyles, colors } from '@/constants/app-styles'
import { useRates } from '@/lib/use-rates'
import { local, pct } from '@/lib/format'
import { Card, CoinGeckoAttribution, Pill } from '@/components/ui'

/** Compact rates header: official (customer-facing) and market (owner-only) with the gap. */
export function RateBanner({ ownerView = false }: { ownerView?: boolean }) {
  const { rates, country, isLoading, error } = useRates()
  return (
    <Card>
      <View style={appStyles.between}>
        <Text style={appStyles.h2}>
          {country.flag} {country.name}
        </Text>
        {rates ? <Pill text={rates.mode === 'dual' ? 'Modo dos tasas' : 'Modo inflación'} tone={rates.mode === 'dual' ? 'warn' : 'brand'} /> : null}
      </View>
      {isLoading ? <Text style={appStyles.muted}>Cargando tasas…</Text> : null}
      {error ? <Text style={[appStyles.muted, { color: colors.danger }]}>No se pudieron cargar las tasas.</Text> : null}
      {rates ? (
        <View style={{ gap: 2 }}>
          <Text style={appStyles.text}>
            Tasa oficial: <Text style={{ fontWeight: '800' }}>{local(rates.official?.rate, country.currency)}</Text>
            <Text style={appStyles.muted}> · {rates.official?.source ?? '—'}</Text>
          </Text>
          {ownerView ? (
            <Text style={appStyles.text}>
              Tasa de mercado: <Text style={{ fontWeight: '800' }}>{local(rates.market?.rate, country.currency)}</Text>
              <Text style={appStyles.muted}> · {rates.market?.source ?? '—'} · brecha {pct(rates.gap)}</Text>
            </Text>
          ) : null}
          <CoinGeckoAttribution />
        </View>
      ) : null}
    </Card>
  )
}
