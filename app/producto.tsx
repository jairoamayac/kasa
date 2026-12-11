import { useMemo, useState } from 'react'
import { Alert, ScrollView, Text, View } from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'
import { appStyles } from '@/constants/app-styles'
import { useKasa } from '@/lib/store'
import { useRates } from '@/lib/use-rates'
import { local, num, pct, usd } from '@/lib/format'
import { scan } from '@/lib/scan'
import { SUPPLIER_CURRENCIES } from '@/shared/countries'
import { landedUnitCostUsd, marginToday, round2, suggestedPriceUsd } from '@/shared/pricing'
import { Btn, Card, CoinGeckoAttribution, Field, Notice, Segmented } from '@/components/ui'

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

  return (
    <ScrollView style={appStyles.screen} contentContainerStyle={appStyles.scroll} keyboardShouldPersistTaps="handled">
      <Card>
        <Field label="Producto" value={name} onChangeText={setName} placeholder="Ej. Bomba de agua 1HP" />
        <View style={appStyles.row}>
          <Field label="Código de barras" value={barcode} onChangeText={setBarcode} />
          <View style={{ justifyContent: 'flex-end' }}>
            <Btn title="Escanear" tone="ghost" onPress={async () => { const c = await scan('product'); if (c) setBarcode(c) }} />
          </View>
        </View>
      </Card>

      <Card>
        <Text style={appStyles.h2}>Factura del proveedor (lote completo)</Text>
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
        <View style={appStyles.row}>
          <Field label="Flete + seguro (USD)" value={freight} onChangeText={setFreight} keyboardType="decimal-pad" />
          <Field label="Arancel %" value={duty} onChangeText={setDuty} keyboardType="decimal-pad" />
        </View>
        <View style={appStyles.row}>
          <Field label="Otros gastos (USD)" value={other} onChangeText={setOther} keyboardType="decimal-pad" hint="Agente, transporte, tasas" />
          <Field label="Unidades" value={units} onChangeText={setUnits} keyboardType="number-pad" />
        </View>
        <Text style={appStyles.muted}>Documentos usuales en {country.name}: {country.importDocs.join(', ')}</Text>
        <CoinGeckoAttribution />
      </Card>

      <Card>
        <Text style={appStyles.h2}>Precio</Text>
        <Text style={appStyles.text}>
          Costo real por unidad: <Text style={{ fontWeight: '800' }}>{usd(unitCost)}</Text>
        </Text>
        <View style={appStyles.row}>
          <Field label="Margen objetivo %" value={margin} onChangeText={setMargin} keyboardType="decimal-pad" />
          <Field label="Precio manual (USD)" value={manualPrice} onChangeText={setManualPrice} keyboardType="decimal-pad" placeholder={suggested ? suggested.toFixed(2) : ''} />
        </View>
        <Text style={appStyles.big}>{usd(price)}</Text>
        {price && rates?.official ? <Text style={appStyles.text}>Al cliente: {local(price * rates.official.rate, country.currency)} a tasa oficial</Text> : null}
        {m && rates?.mode === 'dual' ? (
          <Notice tone={m.marginIfLocal < 0 ? 'danger' : 'warn'}>
            Margen si te pagan en USD/USDC: {pct(m.marginIfUsd)}. Si te pagan en {country.currency} a tasa oficial y repones a tasa de mercado:{' '}
            {pct(m.marginIfLocal)}.
          </Notice>
        ) : null}
      </Card>

      <Btn title="Guardar producto" onPress={save} />
      {existing ? (
        <Btn
          title="Eliminar"
          tone="ghost"
          onPress={() =>
            Alert.alert('Eliminar producto', existing.name, [
              { text: 'Cancelar', style: 'cancel' },
              { text: 'Eliminar', style: 'destructive', onPress: () => { deleteProduct(existing.id); router.back() } },
            ])
          }
        />
      ) : null}
    </ScrollView>
  )
}
