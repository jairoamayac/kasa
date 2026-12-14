import { useMemo, useState } from 'react'
import { Alert, Text, View } from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'
import { appStyles } from '@/constants/app-styles'
import { useKasa } from '@/lib/store'
import { useRates } from '@/lib/use-rates'
import { local, num, pct, usd } from '@/lib/format'
import { scan } from '@/lib/scan'
import { SUPPLIER_CURRENCIES } from '@/shared/countries'
import { landedUnitCostUsd, marginToday, round2, suggestedPriceUsd } from '@/shared/pricing'
import { Body, Btn, Card, CoinGeckoAttribution, Eyebrow, Field, GlassTile, Hero, Notice, Num, Pill, Screen, SectionHeader, Segmented, Stat } from '@/components/ui'
import { t } from '@/shared/i18n'

export default function ProductScreen() {
  const params = useLocalSearchParams<{ id?: string; barcode?: string }>()
  const { products, upsertProduct, deleteProduct } = useKasa()
  const existing = products.find((p) => p.id === params.id)
  const { rates, country } = useRates()

  const [name, setName] = useState(existing?.name ?? '')
  const [barcode, setBarcode] = useState(existing?.barcode ?? params.barcode ?? '')
  const [fobCurrency, setFobCurrency] = useState(existing?.fobCurrency ?? 'cny')
  const [fob, setFob] = useState(existing ? String(existing.fobAmount) : '')
  const [freight, setFreight] = useState(existing ? String(existing.freightUsd) : '')
  const [duty, setDuty] = useState(existing ? String(existing.dutyPct) : '15')
  const [other, setOther] = useState(existing ? String(existing.otherUsd) : '')
  const [units, setUnits] = useState(existing ? String(existing.units) : '')
  const [margin, setMargin] = useState(existing ? String(existing.marginPct) : '35')
  const [manualPrice, setManualPrice] = useState('')

  const fx = useMemo(() => rates?.fx ?? {}, [rates?.fx])
  const unitCost = useMemo(
    () =>
      landedUnitCostUsd(
        { fobAmount: num(fob), fobCurrency, freightUsd: num(freight), dutyPct: num(duty), otherUsd: num(other), units: num(units) },
        fx,
      ),
    [fob, fobCurrency, freight, duty, other, units, fx],
  )
  const suggested = unitCost ? suggestedPriceUsd(unitCost, num(margin)) : null
  const price = num(manualPrice) > 0 ? num(manualPrice) : suggested
  const m = unitCost && price ? marginToday(price, unitCost, rates?.official?.rate ?? null, rates?.market?.rate ?? null) : null

  function save() {
    if (!name.trim() || !unitCost || !price) throw new Error(t('Completa nombre, factura y unidades', 'Fill in name, invoice and units'))
    upsertProduct({
      id: existing?.id,
      name: name.trim(),
      barcode: barcode.trim() || undefined,
      fobAmount: num(fob),
      fobCurrency,
      freightUsd: num(freight),
      dutyPct: num(duty),
      otherUsd: num(other),
      units: num(units),
      marginPct: num(margin),
      unitCostUsd: round2(unitCost),
      priceUsd: round2(price),
    })
    router.back()
  }

  const official = rates?.official?.rate ?? null
  return (
    <Screen>
      <Hero art="calendar" artSize={92}>
        <Eyebrow>{t('Precio sugerido', 'Suggested price')}</Eyebrow>
        <Num size={54}>{usd(price)}</Num>
        <Body muted>
          {price && official
            ? t('{amount} al cliente a tasa oficial', '{amount} to the customer at the official rate', { amount: local(price * official, country.currency) })
            : t('Completa la factura y las unidades', 'Fill in the invoice and units')}
        </Body>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <GlassTile>
            <Stat label={t('Costo por unidad', 'Cost per unit')} value={usd(unitCost)} size={18} />
          </GlassTile>
          <GlassTile>
            <Stat
              label={t('Margen', 'Margin')}
              value={m ? pct(m.marginIfUsd) : '—'}
              sub={m && rates?.mode === 'dual' ? t('en {cur}: {m}', 'in {cur}: {m}', { cur: country.currency, m: pct(m.marginIfLocal) }) : undefined} size={18} />
          </GlassTile>
        </View>
        {m && rates?.mode === 'dual' && m.marginIfLocal < m.marginIfUsd ? (
          <Pill icon="trending-down" tone={m.marginIfLocal < 0 ? 'danger' : 'warn'} text={t('Cobrando en {cur} el margen cae a {m}', 'Paid in {cur}, margin falls to {m}', { cur: country.currency, m: pct(m.marginIfLocal) })} />
        ) : null}
      </Hero>

      <SectionHeader title={t('Producto', 'Product')} />
      <Card>
        <Field label={t('Nombre', 'Name')} value={name} onChangeText={setName} placeholder={t('Ej. Bomba de agua 1HP', 'e.g. 1HP water pump')} />
        <View style={[appStyles.row, { alignItems: 'flex-end' }]}>
          <Field label={t('Código de barras', 'Barcode')} value={barcode} onChangeText={setBarcode} />
          <Btn title={t('Escanear', 'Scan')} tone="ink" icon="barcode-outline" onPress={async () => { const c = await scan('product'); if (c) setBarcode(c) }} />
        </View>
      </Card>

      <SectionHeader title={t('Factura del proveedor', 'Supplier invoice')} />
      <Card>
        <Text style={appStyles.label}>{t('Moneda de la factura (lote completo)', 'Invoice currency (whole lot)')}</Text>
        <Segmented
          value={fobCurrency}
          onChange={setFobCurrency}
          options={SUPPLIER_CURRENCIES.map((c) => ({ value: c, label: c.toUpperCase() }))}
        />
        <Field
          label={t('Monto FOB en {cur}', 'FOB amount in {cur}', { cur: fobCurrency.toUpperCase() })}
          value={fob}
          onChangeText={setFob}
          keyboardType="decimal-pad"
          hint={fobCurrency !== 'usd' && fx[fobCurrency] ? `1 USD = ${fx[fobCurrency].toFixed(3)} ${fobCurrency.toUpperCase()} · ${usd(num(fob) / fx[fobCurrency])}` : undefined}
        />
        <View style={[appStyles.row, { alignItems: 'flex-start' }]}>
          <Field label={t('Flete + seguro (USD)', 'Freight + insurance (USD)')} value={freight} onChangeText={setFreight} keyboardType="decimal-pad" />
          <Field label={t('Arancel %', 'Duty %')} value={duty} onChangeText={setDuty} keyboardType="decimal-pad" />
        </View>
        <View style={[appStyles.row, { alignItems: 'flex-start' }]}>
          <Field
            label={t('Otros gastos (USD)', 'Other costs (USD)')}
            value={other}
            onChangeText={setOther}
            keyboardType="decimal-pad"
            hint={t('Agente, transporte, tasas', 'Broker, haulage, fees')}
          />
          <Field label={t('Unidades', 'Units')} value={units} onChangeText={setUnits} keyboardType="number-pad" />
        </View>
        <Text style={appStyles.muted}>
          {t('Documentos usuales en {c}: {d}', 'Usual documents in {c}: {d}', { c: country.name, d: country.importDocs.join(', ') })}
        </Text>
        <CoinGeckoAttribution />
      </Card>

      <SectionHeader title={t('Precio de venta', 'Selling price')} />
      <Card>
        <View style={[appStyles.row, { alignItems: 'flex-start' }]}>
          <Field label={t('Margen objetivo %', 'Target margin %')} value={margin} onChangeText={setMargin} keyboardType="decimal-pad" />
          <Field label={t('Precio manual (USD)', 'Manual price (USD)')} value={manualPrice} onChangeText={setManualPrice} keyboardType="decimal-pad" placeholder={suggested ? suggested.toFixed(2) : ''} />
        </View>
        {m && rates?.mode === 'dual' ? (
          <Notice tone={m.marginIfLocal < 0 ? 'danger' : 'warn'}>
            {t(
              'Margen si te pagan en USD/USDC: {usd}. Si te pagan en {cur} a tasa oficial y repones a tasa de mercado: {loc}.',
              'Margin if paid in USD/USDC: {usd}. If paid in {cur} at the official rate and you restock at the market rate: {loc}.',
              { usd: pct(m.marginIfUsd), cur: country.currency, loc: pct(m.marginIfLocal) },
            )}
          </Notice>
        ) : null}
      </Card>

      <Btn title={t('Guardar producto', 'Save product')} tone="primary" arrow onPress={save} />
      {existing ? (
        <Btn
          title={t('Eliminar producto', 'Delete product')}
          tone="danger"
          icon="trash-outline"
          onPress={() =>
            Alert.alert(t('Eliminar producto', 'Delete product'), existing.name, [
              { text: t('Cancelar', 'Cancel'), style: 'cancel' },
              { text: t('Eliminar', 'Delete'), style: 'destructive', onPress: () => { deleteProduct(existing.id); router.back() } },
            ])
          }
        />
      ) : null}
    </Screen>
  )
}
