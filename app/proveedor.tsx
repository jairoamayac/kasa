import { useMemo, useState } from 'react'
import { ScrollView, Text } from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'
import { appStyles } from '@/constants/app-styles'
import { useKasa } from '@/lib/store'
import { scan } from '@/lib/scan'
import { checkDestination, detectNetwork, extractAddress, NETWORK_LABEL } from '@/shared/address'
import { Btn, Card, Field, Notice, Pill } from '@/components/ui'

export default function SupplierFormScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>()
  const { suppliers, upsertSupplier } = useKasa()
  const existing = suppliers.find((s) => s.id === id)
  const [name, setName] = useState(existing?.name ?? '')
  const [country, setCountry] = useState(existing?.country ?? 'China')
  const [address, setAddress] = useState(existing?.address ?? '')

  const clean = extractAddress(address)
  const net = clean ? detectNetwork(clean) : null
  const warnings = useMemo(
    () => (clean ? checkDestination(clean, name, suppliers.filter((s) => s.id !== existing?.id)) : []),
    [clean, name, suppliers, existing?.id],
  )
  const blocked = warnings.some((w) => w.level === 'block')

  function save() {
    if (!name.trim() || !clean) throw new Error('Completa nombre y wallet')
    if (blocked) throw new Error('Corrige la dirección antes de guardar')
    const s = upsertSupplier({ id: existing?.id, name: name.trim(), country: country.trim(), address: clean, verified: existing?.address === clean ? existing.verified : false })
    router.replace({ pathname: '/pagar', params: { id: s.id } })
  }

  return (
    <ScrollView style={appStyles.screen} contentContainerStyle={appStyles.scroll} keyboardShouldPersistTaps="handled">
      <Card>
        <Field label="Nombre del proveedor" value={name} onChangeText={setName} placeholder="Ej. Guangzhou Pumps Co." />
        <Field label="País" value={country} onChangeText={setCountry} />
        <Field label="Wallet (Solana)" value={address} onChangeText={setAddress} autoCapitalize="none" autoCorrect={false} />
        <Btn title="Escanear QR de la wallet" tone="ghost" onPress={async () => { const v = await scan('wallet'); if (v) setAddress(v) }} />
        {net ? <Pill text={`Red detectada: ${NETWORK_LABEL[net]}`} tone={net === 'solana' ? 'success' : 'danger'} /> : null}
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
