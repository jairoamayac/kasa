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

  const fx = rates?.fx ?? {}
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
    if (!name.trim() || !unitCost || !price) throw new Error('Completa nombre, factura y unidades')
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
        <Eyebrow>Precio sugerido</Eyebrow>
        <Num size={54}>{usd(price)}</Num>
        <Body muted>
          {price && official ? `${local(price * official, country.currency)} al cliente a tasa oficial` : 'Completa la factura y las unidades'}
        </Body>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <GlassTile>
            <Stat label="Costo por unidad" value={usd(unitCost)} size={18} />
          </GlassTile>
          <GlassTile>
            <Stat label="Margen" value={m ? pct(m.marginIfUsd) : '—'} sub={m && rates?.mode === 'dual' ? `en ${country.currency}: ${pct(m.marginIfLocal)}` : undefined} size={18} />
          </GlassTile>
        </View>
        {m && rates?.mode === 'dual' && m.marginIfLocal < m.marginIfUsd ? (
          <Pill icon="trending-down" tone={m.marginIfLocal < 0 ? 'danger' : 'warn'} text={`Cobrando en ${country.currency} el margen cae a ${pct(m.marginIfLocal)}`} />
        ) : null}
      </Hero>

      <SectionHeader title="Producto" />
      <Card>
        <Field label="Nombre" value={name} onChangeText={setName} placeholder="Ej. Bomba de agua 1HP" />
        <View style={[appStyles.row, { alignItems: 'flex-end' }]}>
          <Field label="Código de barras" value={barcode} onChangeText={setBarcode} />
          <Btn title="Escanear" tone="ink" icon="barcode-outline" onPress={async () => { const c = await scan('product'); if (c) setBarcode(c) }} />
        </View>
      </Card>

      <SectionHeader title="Factura del proveedor" />
      <Card>
        <Text style={appStyles.label}>Moneda de la factura (lote completo)</Text>
        <Segmented
          value={fobCurrency}
          onChange={setFobCurrency}
          options={SUPPLIER_CURRENCIES.map((c) => ({ value: c, label: c.toUpperCase() }))}
        />
        <Field
          label={`Monto FOB en ${fobCurrency.toUpperCase()}`}
          value={fob}
          onChangeText={setFob}
          keyboardType="decimal-pad"
          hint={fobCurrency !== 'usd' && fx[fobCurrency] ? `1 USD = ${fx[fobCurrency].toFixed(3)} ${fobCurrency.toUpperCase()} · ${usd(num(fob) / fx[fobCurrency])}` : undefined}
        />
        <View style={[appStyles.row, { alignItems: 'flex-start' }]}>
          <Field label="Flete + seguro (USD)" value={freight} onChangeText={setFreight} keyboardType="decimal-pad" />
          <Field label="Arancel %" value={duty} onChangeText={setDuty} keyboardType="decimal-pad" />
        </View>
        <View style={[appStyles.row, { alignItems: 'flex-start' }]}>
          <Field label="Otros gastos (USD)" value={other} onChangeText={setOther} keyboardType="decimal-pad" hint="Agente, transporte, tasas" />
          <Field label="Unidades" value={units} onChangeText={setUnits} keyboardType="number-pad" />
        </View>
        <Text style={appStyles.muted}>Documentos usuales en {country.name}: {country.importDocs.join(', ')}</Text>
        <CoinGeckoAttribution />
      </Card>

      <SectionHeader title="Precio de venta" />
      <Card>
        <View style={[appStyles.row, { alignItems: 'flex-start' }]}>
          <Field label="Margen objetivo %" value={margin} onChangeText={setMargin} keyboardType="decimal-pad" />
          <Field label="Precio manual (USD)" value={manualPrice} onChangeText={setManualPrice} keyboardType="decimal-pad" placeholder={suggested ? suggested.toFixed(2) : ''} />
        </View>
        {m && rates?.mode === 'dual' ? (
          <Notice tone={m.marginIfLocal < 0 ? 'danger' : 'warn'}>
            Margen si te pagan en USD/USDC: {pct(m.marginIfUsd)}. Si te pagan en {country.currency} a tasa oficial y repones a tasa de mercado:{' '}
            {pct(m.marginIfLocal)}.
          </Notice>
        ) : null}
      </Card>

      <Btn title="Guardar producto" tone="primary" arrow onPress={save} />
      {existing ? (
        <Btn
          title="Eliminar producto"
          tone="danger"
          icon="trash-outline"
          onPress={() =>
            Alert.alert('Eliminar producto', existing.name, [
              { text: 'Cancelar', style: 'cancel' },
              { text: 'Eliminar', style: 'destructive', onPress: () => { deleteProduct(existing.id); router.back() } },
            ])
          }
        />
      ) : null}
    </Screen>
  )
}
