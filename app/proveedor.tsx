import { useEffect, useMemo, useState } from 'react'
import { Text, View } from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'
import { appStyles, colors } from '@/constants/app-styles'
import { useKasa } from '@/lib/store'
import { scan } from '@/lib/scan'
import { checkDestination, detectNetwork, extractAddress, NETWORK_LABEL } from '@/shared/address'
import { getRoute, routesFor } from '@/shared/crosschain'
import { Art, Btn, Card, Field, Notice, Pill, Screen, Segmented } from '@/components/ui'

export default function SupplierFormScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>()
  const { suppliers, upsertSupplier } = useKasa()
  const existing = suppliers.find((s) => s.id === id)
  const [name, setName] = useState(existing?.name ?? '')
  const [country, setCountry] = useState(existing?.country ?? 'China')
  const [address, setAddress] = useState(existing?.address ?? '')
  const [routeId, setRouteId] = useState<string | undefined>(existing?.payoutRoute)

  const clean = extractAddress(address)
  const net = clean ? detectNetwork(clean) : null
  const routes = net ? routesFor(net) : []
  useEffect(() => {
    // Keep the route consistent with the detected network.
    if (net === 'solana') setRouteId(undefined)
    else if (routes.length && !routes.some((r) => r.id === routeId)) setRouteId(routes[0].id)
  }, [net, routes, routeId])

  const warnings = useMemo(
    () => (clean ? checkDestination(clean, name, suppliers.filter((s) => s.id !== existing?.id), { allowCrossChain: true }) : []),
    [clean, name, suppliers, existing?.id],
  )
  const blocked = warnings.some((w) => w.level === 'block')

  function save() {
    if (!name.trim() || !clean) throw new Error('Completa nombre y wallet')
    if (blocked) throw new Error('Corrige la dirección antes de guardar')
    const sameDest = existing?.address === clean && existing?.payoutRoute === routeId
    const s = upsertSupplier({
      id: existing?.id,
      name: name.trim(),
      country: country.trim(),
      address: clean,
      payoutRoute: net === 'solana' ? undefined : routeId,
      verified: sameDest ? existing.verified : false,
    })
    router.replace({ pathname: '/pagar', params: { id: s.id } })
  }

  return (
    <Screen>
      <Card>
        <Field label="Nombre del proveedor" value={name} onChangeText={setName} placeholder="Ej. Guangzhou Pumps Co." />
        <Field label="País" value={country} onChangeText={setCountry} />
      </Card>
      <Card>
        <Field
          label="Wallet del proveedor"
          value={address}
          onChangeText={setAddress}
          autoCapitalize="none"
          autoCorrect={false}
          placeholder="Solana, Tron (T…) o EVM (0x…)"
          style={{ fontFamily: 'monospace', fontSize: 14 }}
        />
        <Btn title="Escanear QR de la wallet" tone="ghost" icon="scan-outline" onPress={async () => { const v = await scan('wallet'); if (v) setAddress(v) }} />
        {net ? (
          <Pill icon="git-network-outline" text={`Red detectada: ${NETWORK_LABEL[net]}`} tone={net === 'solana' || routes.length ? 'success' : 'danger'} />
        ) : null}
        {routes.length > 1 ? (
          <>
            <Text style={appStyles.label}>¿En qué red y moneda quiere cobrar?</Text>
            <Segmented value={routeId ?? routes[0].id} onChange={setRouteId} options={routes.map((r) => ({ value: r.id, label: r.label }))} />
          </>
        ) : null}
        {routeId && net !== 'solana' ? (
          <Notice tone="brand" title="Pago cross-chain">
            Tú pagas con USDC en Solana y el proveedor recibe exactamente el monto de la factura en {getRoute(routeId)?.label}. Kasa te
            muestra la comisión antes de firmar.
          </Notice>
        ) : null}
        {warnings.map((w, i) => (
          <Notice key={i} tone={w.level === 'block' ? 'danger' : 'warn'}>
            {w.message}
          </Notice>
        ))}
      </Card>
      <View style={[appStyles.row, { backgroundColor: colors.butter, borderRadius: 20, padding: 14 }]}>
        <Art name="lock" size={40} />
        <Text style={[appStyles.muted, { flex: 1, color: colors.warn }]}>
          Pide la dirección por un canal y confírmala por otro (llamada o video). Después haces un pago de prueba de $1.
        </Text>
      </View>
      <Btn title="Guardar y continuar" tone="primary" arrow disabled={!name.trim() || !clean || blocked} onPress={save} />
    </Screen>
  )
}
