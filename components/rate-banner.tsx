import { Text, View } from 'react-native'
import { colors, F } from '@/constants/app-styles'
import { useRates } from '@/lib/use-rates'
import { local, pct } from '@/lib/format'
import { CoinGeckoAttribution, Eyebrow, GlassTile, Hero, Num, Pill, Stat } from '@/components/ui'
import { t } from '@/shared/i18n'

/**
 * Owner-only rates panel: official (customer-facing) and market rate with the gap.
 * The market rate is never shown on customer-facing screens.
 */
export function RateBanner({ ownerView = false }: { ownerView?: boolean }) {
  const { rates, country, isLoading, error } = useRates()
  const dual = rates?.mode === 'dual'
  return (
    <Hero>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text style={{ fontFamily: F.b, fontSize: 16, color: colors.onDark }}>
          {country.flag} {country.name}
        </Text>
        {rates ? <Pill text={dual ? t('Dos tasas', 'Two rates') : t('Inflación', 'Inflation')} tone={dual ? 'warn' : 'brand'} /> : null}
      </View>
      {isLoading ? <Eyebrow>{t('Cargando tasas…', 'Loading rates…')}</Eyebrow> : null}
      {error ? <Text style={{ color: '#FFB4A8', fontFamily: F.sb }}>{t('No se pudieron cargar las tasas.', 'Could not load rates.')}</Text> : null}
      {rates ? (
        <>
          {ownerView && dual ? (
            <View>
              <Eyebrow>{t('Brecha cambiaria hoy', 'Exchange-rate gap today')}</Eyebrow>
              <Num size={56}>{pct(rates.gap)}</Num>
            </View>
          ) : (
            <View>
              <Eyebrow>{t('Tasa oficial', 'Official rate')} · {country.currency}/USD</Eyebrow>
              <Num size={48}>{local(rates.official?.rate, country.currency)}</Num>
            </View>
          )}
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <GlassTile>
              <Stat label={t('Oficial', 'Official')} value={local(rates.official?.rate, country.currency)} sub={rates.official?.source ?? '—'} size={18} />
            </GlassTile>
            {ownerView ? (
              <GlassTile>
                <Stat label={t('Mercado · solo tú', 'Market · only you')} value={local(rates.market?.rate, country.currency)} sub={rates.market?.source ?? '—'} size={18} />
              </GlassTile>
            ) : null}
          </View>
          <CoinGeckoAttribution />
        </>
      ) : null}
    </Hero>
  )
}
