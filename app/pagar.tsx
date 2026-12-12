import { useState } from 'react'
import { Linking, Share, Text, View } from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'
import { PublicKey } from '@solana/web3.js'
import { useQuery } from '@tanstack/react-query'
import { useMobileWallet } from '@wallet-ui/react-native-web3js'
import { appStyles, colors, F } from '@/constants/app-styles'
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
import { Avatar, Body, Btn, Card, Eyebrow, Field, Hero, Notice, Pill, Row, Screen, SectionHeader, StepBadge } from '@/components/ui'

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
      <Screen>
        <Text style={appStyles.text}>Proveedor no encontrado.</Text>
      </Screen>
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
    <Screen>
      <Hero>
        <View style={appStyles.row}>
          <Avatar text={s.name} bg={colors.mint} size={52} />
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={{ fontFamily: F.b, fontSize: 22, letterSpacing: -0.6, color: '#FFF' }} numberOfLines={1}>
              {s.name}
            </Text>
            <Pill icon={s.verified ? 'shield-checkmark' : 'alert-circle'} text={s.verified ? 'Verificado' : 'Sin verificar'} tone={s.verified ? 'success' : 'warn'} />
          </View>
        </View>
        <View style={{ gap: 4 }}>
          <Eyebrow>Recibe</Eyebrow>
          <Text style={{ fontFamily: F.b, fontSize: 20, color: '#FFF', letterSpacing: -0.4 }}>{destLabel}</Text>
          <Text style={{ fontFamily: 'monospace', fontSize: 13, color: colors.onDarkMuted }}>
            {shortAddress(s.address, 10)} · {NETWORK_LABEL[detectNetwork(s.address)]}
          </Text>
        </View>
        {crossChain ? <Pill icon="git-compare-outline" text="Cross-chain: tú pagas USDC en Solana" tone="brand" /> : null}
        <Btn title="Editar proveedor" tone="glass" size="sm" icon="create-outline" onPress={() => router.push({ pathname: '/proveedor', params: { id: s.id } })} />
      </Hero>

      {warnings.map((w, i) => (
        <Notice key={i} tone={w.level === 'block' ? 'danger' : 'warn'}>
          {w.message}
        </Notice>
      ))}
      {crossChain && !isMainnet ? <Notice tone="warn">Los pagos a otras redes solo funcionan en Mainnet. Cámbiala en Mi plata.</Notice> : null}

      <Card style={s.verified ? { opacity: 0.85 } : undefined}>
        <View style={appStyles.row}>
          <StepBadge n={1} done={s.verified} />
          <Text style={[appStyles.h2, { flex: 1 }]}>Pago de prueba de $1</Text>
        </View>
        {s.verified ? (
          <Body muted>Listo: el proveedor confirmó que recibió el pago de prueba.</Body>
        ) : (
          <>
            <Body muted>
              Envía $1 y pide al proveedor que confirme el monto exacto. Así sabes que la wallet es suya.
              {crossChain ? ' En redes como Tron la comisión puede ser cercana a $1; Kasa te la muestra antes de firmar.' : ''}
            </Body>
            <Btn title="Enviar $1 de prueba" tone="ink" icon="flask-outline" disabled={blocked} onPress={() => pay('test')} />
          </>
        )}
      </Card>

      <Card>
        <View style={appStyles.row}>
          <StepBadge n={2} />
          <Text style={[appStyles.h2, { flex: 1 }]}>Pagar el pedido</Text>
        </View>
        <Field
          label={`Monto que recibe el proveedor (${route?.symbol ?? 'USDC'})`}
          value={amount}
          onChangeText={(v) => {
            setAmount(v)
            setQuote(null)
          }}
          keyboardType="decimal-pad"
          style={{ fontSize: 22, fontFamily: F.b }}
          hint={`Fondo: ${usd(kasa.fundUsd)} · Wallet: ${usd(walletUsdc)}${usdcInYield > 0 ? ` · Rindiendo: ${usd(usdcInYield)}` : ''}`}
        />
        <View style={[appStyles.row, { alignItems: 'flex-start' }]}>
          <Field label="Nº factura / proforma" value={invoice} onChangeText={setInvoice} />
          <Field label="Documentos" value={docs} onChangeText={setDocs} placeholder="BL, origen…" />
        </View>
        {crossChain ? <Btn title="Cotizar ruta" tone="ghost" icon="flash-outline" disabled={num(amount) <= 0} onPress={async () => { await getQuote(num(amount)) }} /> : null}
        {quote ? (
          <View style={{ backgroundColor: colors.mintSoft, borderRadius: 20, padding: 14, gap: 2 }}>
            <Text style={appStyles.eyebrow}>Cotización Relay</Text>
            {[
              ['Pagas', `${quote.sendUi.toFixed(2)} USDC · Solana`],
              ['Recibe', `${quote.receiveUi} ${route?.symbol} · exacto`],
              ['Comisión', `≈ ${usd(quote.feesUsd)}`],
              ['Tiempo', quote.timeEstimateSec ? `~${quote.timeEstimateSec} s` : '—'],
            ].map(([k, v]) => (
              <View key={k} style={[appStyles.between, { paddingVertical: 5 }]}>
                <Text style={appStyles.muted}>{k}</Text>
                <Text style={{ fontFamily: F.b, fontSize: 15, color: colors.ink }}>{v}</Text>
              </View>
            ))}
          </View>
        ) : null}
        {num(amount) > walletUsdc && usdcInYield > 0 ? (
          <Notice tone="brand">Falta USDC en la wallet: Kasa retirará la diferencia del rendimiento antes de pagar.</Notice>
        ) : null}
        <Btn
          title={`Pagar ${amount ? usd(num(amount)) : ''} con huella`}
          tone="primary"
          icon="finger-print"
          disabled={blocked || !s.verified || num(amount) <= 0 || (crossChain && !isMainnet)}
          onPress={() => pay('order')}
        />
        {!s.verified ? <Text style={appStyles.muted}>Se activa después del pago de prueba.</Text> : null}
        {progress ? <Pill icon="time-outline" text={progress} tone="sun" /> : null}
      </Card>

      {last ? (
        <Card tint={colors.okSoft}>
          <Pill icon="checkmark-circle" text={route && !last.destTx ? 'Enviado · entregando' : 'Pago confirmado'} tone="success" />
          <Text style={appStyles.textSuccess} onPress={() => Linking.openURL(explorerTx(last.sig, selectedNetwork.id))}>
            Ver transacción en Solana ↗
          </Text>
          {route && last.destTx ? (
            <Text style={appStyles.textSuccess} onPress={() => Linking.openURL(destExplorer(route, last.destTx!))}>
              Ver entrega en {route.label} ↗
            </Text>
          ) : null}
          <Btn title="Compartir comprobante" tone="ghost" icon="share-outline" onPress={shareOrderFile} />
        </Card>
      ) : null}

      {history.length > 0 ? (
        <>
          <SectionHeader title="Historial" />
          <Card style={{ paddingVertical: 6 }}>
            {history.map((p, i) => (
              <Row
                key={p.id}
                last={i === history.length - 1}
                onPress={() => Linking.openURL(explorerTx(p.signature, selectedNetwork.id))}
                left={<Avatar icon={p.kind === 'test' ? 'flask-outline' : 'cube-outline'} bg={p.kind === 'test' ? colors.sky : colors.peach} size={38} />}
                title={`${p.kind === 'test' ? 'Prueba' : 'Pedido'} · ${usd(p.amountUsd)}`}
                sub={`${shortDate(p.ts)}${p.route ? ` · ${getRoute(p.route)?.label ?? p.route} · ${p.status ?? ''}` : ''}`}
                right={<Text style={appStyles.muted}>↗</Text>}
              />
            ))}
          </Card>
        </>
      ) : null}
    </Screen>
  )
}
