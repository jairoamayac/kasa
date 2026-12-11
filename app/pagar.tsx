import { useState } from 'react'
import { Linking, ScrollView, Share, Text, View } from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'
import { PublicKey } from '@solana/web3.js'
import { useQuery } from '@tanstack/react-query'
import { useMobileWallet } from '@wallet-ui/react-native-web3js'
import { appStyles } from '@/constants/app-styles'
import { usdcFor } from '@/constants/app-config'
import { useNetwork } from '@/features/network/use-network'
import { useKasa } from '@/lib/store'
import { num, shortDate, usd } from '@/lib/format'
import { buildStableTransfer, explorerTx, getBalances } from '@/lib/solana'
import { buildRelayTx, destExplorer, quotePayout, waitForRelay } from '@/lib/relay'
import { buildEarnWithdraw, fetchPositions } from '@/lib/earn'
import { notify } from '@/lib/notify'
import { checkDestination, NETWORK_LABEL, detectNetwork, shortAddress } from '@/shared/address'
import { getRoute, ParsedRelayQuote } from '@/shared/crosschain'
import { withdrawNeeded } from '@/shared/yield'
import { Btn, Card, Field, Notice, Pill } from '@/components/ui'

export default function PaySupplierScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const kasa = useKasa()
  const supplier = kasa.suppliers.find((s) => s.id === id)
  const { account, connect, connection, signAndSendTransactions } = useMobileWallet()
  const { selectedNetwork } = useNetwork()
  const isMainnet = selectedNetwork.id === 'solana:mainnet'
  const usdc = usdcFor(selectedNetwork.id)
  const owner = account?.publicKey.toBase58()
  const [amount, setAmount] = useState('')
  const [invoice, setInvoice] = useState('')
  const [docs, setDocs] = useState('')
  const [quote, setQuote] = useState<ParsedRelayQuote | null>(null)
  const [progress, setProgress] = useState<string | null>(null)
  const [last, setLast] = useState<{ sig: string; destTx?: string } | null>(null)

  const balances = useQuery({
    queryKey: ['balances', selectedNetwork.id, owner],
    queryFn: () => getBalances(connection, account!.publicKey),
    enabled: !!owner,
  })
  const positions = useQuery({
    queryKey: ['earn-positions', owner],
    queryFn: () => fetchPositions(owner!),
    enabled: !!owner && isMainnet,
  })

  if (!supplier) {
    return (
      <View style={[appStyles.screen, appStyles.scroll]}>
        <Text style={appStyles.text}>Proveedor no encontrado.</Text>
      </View>
    )
  }
  const s = supplier
  const route = getRoute(s.payoutRoute)
  const crossChain = !!route
  const warnings = checkDestination(s.address, '', kasa.suppliers.filter((x) => x.id !== s.id), { allowCrossChain: crossChain })
  const blocked = warnings.some((w) => w.level === 'block')
  const history = kasa.supplierPayments.filter((p) => p.supplierId === s.id)
  const walletUsdc = balances.data?.tokens.find((t) => t.mint === usdc.mint)?.amount ?? 0
  const usdcInYield = positions.data?.find((p) => p.assetMint === usdc.mint)?.underlyingUi ?? 0

  async function getQuote(value: number) {
    if (!route) throw new Error('Sin ruta')
    if (!isMainnet) throw new Error('Los pagos cross-chain solo funcionan en Mainnet. Cambia la red en Mi plata.')
    const acc = account ?? (await connect())
    const q = await quotePayout(acc.publicKey.toBase58(), route, s.address, value)
    setQuote(q)
    return q
  }

  /** If the wallet is short, pull the difference out of the restock-fund yield first (one extra signature). */
  async function ensureLiquidity(neededUsdc: number) {
    const pull = withdrawNeeded(neededUsdc, walletUsdc, usdcInYield, 0.01)
    if (pull <= 0) return
    setProgress(`Retirando ${usd(pull)} del rendimiento…`)
    const acc = account ?? (await connect())
    const tx = await buildEarnWithdraw(usdc.mint, acc.publicKey.toBase58(), pull)
    const { context, value } = await connection.getLatestBlockhashAndContext()
    const sig = await signAndSendTransactions(tx, context.slot)
    await connection.confirmTransaction({ signature: sig, blockhash: value.blockhash, lastValidBlockHeight: value.lastValidBlockHeight }, 'confirmed')
    await Promise.all([balances.refetch(), positions.refetch()])
  }

  async function pay(kind: 'test' | 'order') {
    const value = kind === 'test' ? 1 : num(amount)
    if (value <= 0) throw new Error('Monto inválido')
    if (kind === 'order' && !s.verified) throw new Error('Primero haz el pago de prueba de $1 y confirma con el proveedor que lo recibió.')
    const acc = account ?? (await connect())
    setLast(null)
    try {
      if (route) {
        // Cross-chain: supplier receives exactly `value` on their network.
        const q = await getQuote(value)
        await ensureLiquidity(q.sendUi)
        const fresh = await quotePayout(acc.publicKey.toBase58(), route, s.address, value)
        setProgress('Firma en tu wallet…')
        const { tx, minContextSlot, blockhash, lastValidBlockHeight } = await buildRelayTx(connection, acc.publicKey, fresh)
        const signature = await signAndSendTransactions(tx, minContextSlot)
        await connection.confirmTransaction({ signature, blockhash, lastValidBlockHeight }, 'confirmed')
        const payId = kasa.recordSupplierPayment({
          supplierId: s.id,
          amountUsd: value,
          kind,
          signature,
          note: invoice,
          docs,
          route: route.id,
          requestId: fresh.requestId ?? undefined,
          paidUsdc: fresh.sendUi,
          status: 'pending',
        })
        setLast({ sig: signature })
        if (fresh.requestId) {
          setProgress(`Entregando en ${route.label}…`)
          const st = await waitForRelay(fresh.requestId)
          kasa.updateSupplierPayment(payId, { status: st.status, destTx: st.destTx })
          setLast({ sig: signature, destTx: st.destTx })
          if (st.status === 'success') notify('Proveedor pagado', `${s.name} recibió ${value} ${route.symbol} en ${route.label}`)
          if (st.status === 'refund') throw new Error('La ruta falló y Relay te devolvió los fondos en Solana.')
        }
      } else {
        await ensureLiquidity(value)
        const memo = kind === 'test' ? `Kasa prueba ${s.name}` : `Kasa pedido ${invoice || ''}`.trim()
        const { tx, minContextSlot, blockhash, lastValidBlockHeight } = await buildStableTransfer(
          connection,
          acc.publicKey,
          new PublicKey(s.address),
          usdc,
          value,
          memo.slice(0, 120),
        )
        setProgress('Firma en tu wallet…')
        // The wallet (Seed Vault on Seeker) shows the transaction and asks for fingerprint/PIN.
        const signature = await signAndSendTransactions(tx, minContextSlot)
        await connection.confirmTransaction({ signature, blockhash, lastValidBlockHeight }, 'confirmed')
        kasa.recordSupplierPayment({ supplierId: s.id, amountUsd: value, kind, signature, note: invoice, docs })
        setLast({ sig: signature })
      }
    } finally {
      setProgress(null)
      setQuote(null)
      balances.refetch()
    }
  }

  async function shareOrderFile() {
    const p = history[0]
    if (!p) return
    const r = getRoute(p.route)
    await Share.share({
      message: [
        `Comprobante de pago — ${kasa.settings.storeName}`,
        `Proveedor: ${s.name} (${s.country})`,
        `Monto recibido por el proveedor: ${p.amountUsd} ${r ? `${r.symbol} en ${r.label}` : 'USDC en Solana'} (${p.kind === 'test' ? 'pago de prueba' : 'pedido'})`,
        p.paidUsdc ? `Pagado: ${p.paidUsdc} USDC desde Solana` : '',
        p.note ? `Factura/Proforma: ${p.note}` : '',
        p.docs ? `Documentos: ${p.docs}` : '',
        `Fecha: ${shortDate(p.ts)}`,
        `Wallet destino: ${s.address}`,
        `Transacción Solana: ${explorerTx(p.signature, selectedNetwork.id)}`,
        r && p.destTx ? `Entrega: ${destExplorer(r, p.destTx)}` : '',
      ]
        .filter(Boolean)
        .join('\n'),
    })
  }

  const destLabel = route ? route.label : `USDC · Solana (${selectedNetwork.label})`

  return (
    <ScrollView style={appStyles.screen} contentContainerStyle={appStyles.scroll} keyboardShouldPersistTaps="handled">
      <Card>
        <View style={appStyles.between}>
          <Text style={appStyles.h2}>{s.name}</Text>
          <Pill text={s.verified ? 'Verificado' : 'Sin verificar'} tone={s.verified ? 'success' : 'warn'} />
        </View>
        <Text style={appStyles.muted}>{shortAddress(s.address, 8)} · {NETWORK_LABEL[detectNetwork(s.address)]}</Text>
        <Text style={appStyles.muted}>Recibe: {destLabel}</Text>
        {crossChain ? <Pill text="Cross-chain: pagas USDC en Solana" tone="brand" /> : null}
        <Btn title="Editar" tone="ghost" onPress={() => router.push({ pathname: '/proveedor', params: { id: s.id } })} />
      </Card>

      {warnings.map((w, i) => (
        <Notice key={i} tone={w.level === 'block' ? 'danger' : 'warn'}>
          {w.message}
        </Notice>
      ))}
      {crossChain && !isMainnet ? <Notice tone="warn">Los pagos a otras redes solo funcionan en Mainnet.</Notice> : null}

      {!s.verified ? (
        <Card>
          <Text style={appStyles.h2}>Paso 1: pago de prueba</Text>
          <Text style={appStyles.text}>
            Envía $1 y pide al proveedor que confirme el monto exacto. Así sabes que la wallet es suya.
            {crossChain ? ' En redes como Tron la comisión puede ser cercana a $1; Kasa te la muestra antes de firmar.' : ''}
          </Text>
          <Btn title="Enviar $1 de prueba" disabled={blocked} onPress={() => pay('test')} />
        </Card>
      ) : null}

      <Card>
        <Text style={appStyles.h2}>{s.verified ? 'Pagar pedido' : 'Paso 2: pagar pedido'}</Text>
        <Field
          label={`Monto que recibe el proveedor (${route?.symbol ?? 'USDC'})`}
          value={amount}
          onChangeText={(v) => {
            setAmount(v)
            setQuote(null)
          }}
          keyboardType="decimal-pad"
          hint={`Fondo de reposición: ${usd(kasa.fundUsd)} · Wallet: ${usd(walletUsdc)}${usdcInYield > 0 ? ` · Rindiendo: ${usd(usdcInYield)}` : ''}`}
        />
        <Field label="Nº de factura / proforma" value={invoice} onChangeText={setInvoice} />
        <Field label="Documentos (BL, certificado de origen…)" value={docs} onChangeText={setDocs} />
        {crossChain ? <Btn title="Cotizar" tone="ghost" disabled={num(amount) <= 0} onPress={async () => { await getQuote(num(amount)) }} /> : null}
        {quote ? (
          <Notice tone="brand">
            Pagas {quote.sendUi.toFixed(2)} USDC · el proveedor recibe exactamente {quote.receiveUi} {route?.symbol} · comisión ≈{' '}
            {usd(quote.feesUsd)}
            {quote.timeEstimateSec ? ` · ~${quote.timeEstimateSec}s` : ''}
          </Notice>
        ) : null}
        {num(amount) > walletUsdc && usdcInYield > 0 ? (
          <Text style={appStyles.muted}>Falta USDC en la wallet: Kasa retirará la diferencia del rendimiento antes de pagar.</Text>
        ) : null}
        <Btn
          title={`Pagar ${amount ? usd(num(amount)) : ''} con huella`}
          tone="accent"
          disabled={blocked || !s.verified || num(amount) <= 0 || (crossChain && !isMainnet)}
          onPress={() => pay('order')}
        />
        {progress ? <Text style={appStyles.muted}>{progress}</Text> : null}
      </Card>

      {last ? (
        <Card>
          <Pill text={route && !last.destTx ? 'Enviado · entregando' : 'Pago confirmado'} tone="success" />
          <Text style={appStyles.textSuccess} onPress={() => Linking.openURL(explorerTx(last.sig, selectedNetwork.id))}>
            Ver transacción en Solana
          </Text>
          {route && last.destTx ? (
            <Text style={appStyles.textSuccess} onPress={() => Linking.openURL(destExplorer(route, last.destTx!))}>
              Ver entrega en {route.label}
            </Text>
          ) : null}
          <Btn title="Compartir comprobante" tone="ghost" onPress={shareOrderFile} />
        </Card>
      ) : null}

      {history.length > 0 ? (
        <Card>
          <Text style={appStyles.h2}>Historial</Text>
          {history.map((p) => (
            <Text key={p.id} style={appStyles.text} onPress={() => Linking.openURL(explorerTx(p.signature, selectedNetwork.id))}>
              {shortDate(p.ts)} · {p.kind === 'test' ? 'prueba' : 'pedido'} · {usd(p.amountUsd)}
              {p.route ? ` · ${getRoute(p.route)?.label ?? p.route} · ${p.status ?? ''}` : ''} ↗
            </Text>
          ))}
        </Card>
      ) : null}
    </ScrollView>
  )
}
