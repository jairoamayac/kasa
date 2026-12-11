import { useEffect, useMemo, useState } from 'react'
import { ScrollView, Text } from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'
import { appStyles } from '@/constants/app-styles'
import { useKasa } from '@/lib/store'
import { scan } from '@/lib/scan'
import { checkDestination, detectNetwork, extractAddress, NETWORK_LABEL } from '@/shared/address'
import { getRoute, routesFor } from '@/shared/crosschain'
import { Btn, Card, Field, Notice, Pill, Segmented } from '@/components/ui'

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
    <ScrollView style={appStyles.screen} contentContainerStyle={appStyles.scroll} keyboardShouldPersistTaps="handled">
      <Card>
        <Field label="Nombre del proveedor" value={name} onChangeText={setName} placeholder="Ej. Guangzhou Pumps Co." />
        <Field label="País" value={country} onChangeText={setCountry} />
        <Field label="Wallet del proveedor" value={address} onChangeText={setAddress} autoCapitalize="none" autoCorrect={false} hint="Solana, Tron (T…) o EVM (0x…)" />
        <Btn title="Escanear QR de la wallet" tone="ghost" onPress={async () => { const v = await scan('wallet'); if (v) setAddress(v) }} />
        {net ? <Pill text={`Red detectada: ${NETWORK_LABEL[net]}`} tone={net === 'solana' || routes.length ? 'success' : 'danger'} /> : null}
        {routes.length > 1 ? (
          <>
            <Text style={appStyles.label}>¿En qué red y moneda quiere cobrar el proveedor?</Text>
            <Segmented value={routeId ?? routes[0].id} onChange={setRouteId} options={routes.map((r) => ({ value: r.id, label: r.label }))} />
          </>
        ) : null}
        {routeId && net !== 'solana' ? (
          <Notice tone="brand">
            Tú pagas con USDC en Solana y el proveedor recibe exactamente el monto de la factura en {getRoute(routeId)?.label}. Kasa te
            muestra la comisión antes de firmar.
          </Notice>
        ) : null}
        {warnings.map((w, i) => (
          <Notice key={i} tone={w.level === 'block' ? 'danger' : 'warn'}>
            {w.message}
          </Notice>
        ))}
        <Text style={appStyles.muted}>Consejo: pide la dirección por un canal y confírmala por otro (llamada o video).</Text>
      </Card>
      <Btn title="Guardar y continuar" disabled={!name.trim() || !clean || blocked} onPress={save} />
    </ScrollView>
  )
}
