import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Text, View } from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'
import { appStyles, colors } from '@/constants/app-styles'
import { useKasa } from '@/lib/store'
import { scan } from '@/lib/scan'
import { isSkrName, resolveSkr } from '@/lib/api'
import { checkDestination, detectNetwork, extractAddress, networkLabel, shortAddress } from '@/shared/address'
import { getRoute, routesFor } from '@/shared/crosschain'
import { Art, Btn, Card, Field, Notice, Pill, Screen, Segmented } from '@/components/ui'
import { t } from '@/shared/i18n'

export default function SupplierFormScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>()
  const { suppliers, upsertSupplier } = useKasa()
  const existing = suppliers.find((s) => s.id === id)
  const [name, setName] = useState(existing?.name ?? '')
  const [country, setCountry] = useState(existing?.country ?? 'China')
  const [address, setAddress] = useState(existing?.skrName ?? existing?.address ?? '')
  const [routeId, setRouteId] = useState<string | undefined>(existing?.payoutRoute)

  // A Seeker ID (name.skr) resolves on mainnet to a Solana wallet. Resolved fresh here and again
  // right before every payment, so a transferred name can never silently redirect funds.
  const skr = isSkrName(address) ? address.trim().toLowerCase() : null
  const skrLookup = useQuery({
    queryKey: ['skr-forward', skr],
    queryFn: () => resolveSkr(skr!),
    enabled: !!skr,
    staleTime: 0,
    gcTime: 0,
    retry: false,
  })
  const clean = skr ? (skrLookup.data ?? '') : extractAddress(address)
  const net = clean ? detectNetwork(clean) : null
  const routes = net ? routesFor(net) : []
  // Derived, not synced in an effect: the route always matches the detected network.
  const effectiveRoute = net === 'solana' ? undefined : routes.some((r) => r.id === routeId) ? routeId : routes[0]?.id

  const warnings = useMemo(
    () => (clean ? checkDestination(clean, name, suppliers.filter((s) => s.id !== existing?.id), { allowCrossChain: true }) : []),
    [clean, name, suppliers, existing?.id],
  )
  const blocked = warnings.some((w) => w.level === 'block')

  async function save() {
    if (!name.trim() || !clean) throw new Error(t('Completa nombre y wallet', 'Fill in name and wallet'))
    if (blocked) throw new Error(t('Corrige la dirección antes de guardar', 'Fix the address before saving'))
    if (skr) {
      const fresh = await resolveSkr(skr)
      if (fresh !== clean) throw new Error(t('{skr} cambió de dueño mientras guardabas. Revísalo de nuevo.', '{skr} changed owner while you were saving. Check it again.', { skr }))
    }
    const sameDest = existing?.address === clean && existing?.payoutRoute === effectiveRoute
    const s = upsertSupplier({
      id: existing?.id,
      name: name.trim(),
      country: country.trim(),
      address: clean,
      payoutRoute: effectiveRoute,
      skrName: skr ?? undefined,
      verified: sameDest ? existing.verified : false,
    })
    router.replace({ pathname: '/pagar', params: { id: s.id } })
  }

  return (
    <Screen>
      <Card>
        <Field label={t('Nombre del proveedor', 'Supplier name')} value={name} onChangeText={setName} placeholder={t('Ej. Guangzhou Pumps Co.', 'e.g. Guangzhou Pumps Co.')} />
        <Field label={t('País', 'Country')} value={country} onChangeText={setCountry} />
      </Card>
      <Card>
        <Field
          label={t('Wallet del proveedor', 'Supplier wallet')}
          value={address}
          onChangeText={setAddress}
          autoCapitalize="none"
          autoCorrect={false}
          placeholder={t('tienda.skr, Solana, Tron (T…) o EVM (0x…)', 'shop.skr, Solana, Tron (T…) or EVM (0x…)')}
          style={{ fontFamily: 'monospace', fontSize: 14 }}
        />
        <Btn title={t('Escanear QR de la wallet', 'Scan wallet QR')} tone="ghost" icon="scan-outline" onPress={async () => { const v = await scan('wallet'); if (v) setAddress(v) }} />
        {skr ? (
          skrLookup.isLoading ? (
            <Pill icon="search" text={t('Buscando {skr} en Solana…', 'Looking up {skr} on Solana…', { skr })} tone="ink" />
          ) : skrLookup.data ? (
            <View style={{ gap: 6, backgroundColor: colors.mintSoft, borderRadius: 18, padding: 14 }}>
              <Pill icon="at" text={`Seeker ID ${skr}`} tone="success" />
              <Text style={[appStyles.mono, { color: colors.ink }]} selectable>
                {skrLookup.data}
              </Text>
              <Text style={appStyles.muted}>
                {t(
                  'Revisa con tu proveedor que la wallet termine en …{end}. Kasa vuelve a consultar el nombre antes de cada pago.',
                  'Check with your supplier that the wallet ends in …{end}. Kasa looks the name up again before every payment.',
                  { end: shortAddress(skrLookup.data, 4).split('…')[1] },
                )}
              </Text>
            </View>
          ) : (
            <Notice tone="danger">{skrLookup.error ? (skrLookup.error as Error).message : t('{skr} no está registrado.', '{skr} is not registered.', { skr })}</Notice>
          )
        ) : null}
        {net ? (
          <Pill icon="git-network-outline" text={t('Red detectada: {net}', 'Network detected: {net}', { net: networkLabel(net) })} tone={net === 'solana' || routes.length ? 'success' : 'danger'} />
        ) : null}
        {routes.length > 1 ? (
          <>
            <Text style={appStyles.label}>{t('¿En qué red y moneda quiere cobrar?', 'Which network and currency do they want?')}</Text>
            <Segmented value={effectiveRoute ?? routes[0].id} onChange={setRouteId} options={routes.map((r) => ({ value: r.id, label: r.label }))} />
          </>
        ) : null}
        {effectiveRoute ? (
          <Notice tone="brand" title={t('Pago cross-chain', 'Cross-chain payment')}>
            {t(
              'Tú pagas con USDC en Solana y el proveedor recibe exactamente el monto de la factura en {route}. Kasa te muestra la comisión antes de firmar.',
              'You pay in USDC on Solana and the supplier receives exactly the invoice amount in {route}. Kasa shows you the fee before you sign.',
              { route: getRoute(effectiveRoute)?.label ?? '' },
            )}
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
          {t(
            'Pide la dirección por un canal y confírmala por otro (llamada o video). Después haces un pago de prueba de $1.',
            'Get the address through one channel and confirm it through another (phone or video call). Then send a $1 test payment.',
          )}
        </Text>
      </View>
      <Btn title={t('Guardar y continuar', 'Save and continue')} tone="primary" arrow disabled={!name.trim() || !clean || blocked} onPress={save} />
    </Screen>
  )
}
