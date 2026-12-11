import { useState } from 'react'
import { Linking, ScrollView, Share, Text, View } from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'
import { PublicKey } from '@solana/web3.js'
import { useMobileWallet } from '@wallet-ui/react-native-web3js'
import { appStyles } from '@/constants/app-styles'
import { usdcFor } from '@/constants/app-config'
import { useNetwork } from '@/features/network/use-network'
import { useKasa } from '@/lib/store'
import { num, shortDate, usd } from '@/lib/format'
import { buildStableTransfer, explorerTx } from '@/lib/solana'
import { checkDestination, shortAddress } from '@/shared/address'
import { Btn, Card, Field, Notice, Pill } from '@/components/ui'

export default function PaySupplierScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const kasa = useKasa()
  const supplier = kasa.suppliers.find((s) => s.id === id)
  const { account, connect, connection, signAndSendTransactions } = useMobileWallet()
  const { selectedNetwork } = useNetwork()
  const usdc = usdcFor(selectedNetwork.id)
  const [amount, setAmount] = useState('')
  const [invoice, setInvoice] = useState('')
  const [docs, setDocs] = useState('')
  const [last, setLast] = useState<string | null>(null)

  if (!supplier) {
    return (
      <View style={[appStyles.screen, appStyles.scroll]}>
        <Text style={appStyles.text}>Proveedor no encontrado.</Text>
      </View>
    )
  }
  const s = supplier
  const warnings = checkDestination(s.address, '', kasa.suppliers.filter((x) => x.id !== s.id))
  const blocked = warnings.some((w) => w.level === 'block')
  const history = kasa.supplierPayments.filter((p) => p.supplierId === s.id)

  async function pay(kind: 'test' | 'order') {
    const value = kind === 'test' ? 1 : num(amount)
    if (value <= 0) throw new Error('Monto inválido')
    if (kind === 'order' && !s.verified) throw new Error('Primero haz el pago de prueba de $1 y confirma con el proveedor que lo recibió.')
    const acc = account ?? (await connect())
    const memo = kind === 'test' ? `Kasa prueba ${s.name}` : `Kasa pedido ${invoice || ''}`.trim()
    const { tx, minContextSlot, blockhash, lastValidBlockHeight } = await buildStableTransfer(
      connection,
      acc.publicKey,
      new PublicKey(s.address),
      usdc,
      value,
      memo.slice(0, 120),
    )
    // The wallet (Seed Vault on Seeker) shows the transaction and asks for fingerprint/PIN.
    const signature = await signAndSendTransactions(tx, minContextSlot)
    await connection.confirmTransaction({ signature, blockhash, lastValidBlockHeight }, 'confirmed')
    kasa.recordSupplierPayment({ supplierId: s.id, amountUsd: value, kind, signature, note: invoice, docs })
    setLast(signature)
  }

  async function shareOrderFile() {
    const p = history[0]
    if (!p) return
    await Share.share({
      message: [
        `Comprobante de pago — ${kasa.settings.storeName}`,
        `Proveedor: ${s.name} (${s.country})`,
        `Monto: ${usd(p.amountUsd)} USDC (${p.kind === 'test' ? 'pago de prueba' : 'pedido'})`,
        p.note ? `Factura/Proforma: ${p.note}` : '',
        p.docs ? `Documentos: ${p.docs}` : '',
        `Fecha: ${shortDate(p.ts)}`,
        `Wallet destino: ${s.address}`,
        `Transacción: ${explorerTx(p.signature, selectedNetwork.id)}`,
      ]
        .filter(Boolean)
        .join('\n'),
    })
  }

  return (
    <ScrollView style={appStyles.screen} contentContainerStyle={appStyles.scroll} keyboardShouldPersistTaps="handled">
      <Card>
        <View style={appStyles.between}>
          <Text style={appStyles.h2}>{s.name}</Text>
          <Pill text={s.verified ? 'Verificado' : 'Sin verificar'} tone={s.verified ? 'success' : 'warn'} />
        </View>
        <Text style={appStyles.muted}>{shortAddress(s.address, 8)}</Text>
        <Text style={appStyles.muted}>Red: Solana ({selectedNetwork.label}) · Moneda: USDC</Text>
        <Btn title="Editar" tone="ghost" onPress={() => router.push({ pathname: '/proveedor', params: { id: s.id } })} />
      </Card>

      {warnings.map((w, i) => (
        <Notice key={i} tone={w.level === 'block' ? 'danger' : 'warn'}>
          {w.message}
        </Notice>
      ))}

      {!s.verified ? (
        <Card>
          <Text style={appStyles.h2}>Paso 1: pago de prueba</Text>
          <Text style={appStyles.text}>Envía $1 en USDC y pide al proveedor que confirme el monto exacto. Así sabes que la wallet es suya.</Text>
          <Btn title="Enviar $1 de prueba" disabled={blocked} onPress={() => pay('test')} />
        </Card>
      ) : null}

      <Card>
        <Text style={appStyles.h2}>{s.verified ? 'Pagar pedido' : 'Paso 2: pagar pedido'}</Text>
        <Field label="Monto (USDC)" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" hint={`Fondo de reposición: ${usd(kasa.fundUsd)}`} />
        <Field label="Nº de factura / proforma" value={invoice} onChangeText={setInvoice} />
        <Field label="Documentos (BL, certificado de origen…)" value={docs} onChangeText={setDocs} />
        <Btn title={`Pagar ${amount ? usd(num(amount)) : ''} con huella`} tone="accent" disabled={blocked || !s.verified || num(amount) <= 0} onPress={() => pay('order')} />
      </Card>

      {last ? (
        <Card>
          <Pill text="Pago confirmado" tone="success" />
          <Text style={appStyles.textSuccess} onPress={() => Linking.openURL(explorerTx(last, selectedNetwork.id))}>
            Ver transacción en el explorador
          </Text>
          <Btn title="Compartir comprobante" tone="ghost" onPress={shareOrderFile} />
        </Card>
      ) : null}

      {history.length > 0 ? (
        <Card>
          <Text style={appStyles.h2}>Historial</Text>
          {history.map((p) => (
            <Text key={p.id} style={appStyles.text} onPress={() => Linking.openURL(explorerTx(p.signature, selectedNetwork.id))}>
              {shortDate(p.ts)} · {p.kind === 'test' ? 'prueba' : 'pedido'} · {usd(p.amountUsd)} ↗
            </Text>
          ))}
        </Card>
      ) : null}
    </ScrollView>
  )
}
