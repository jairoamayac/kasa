import { useState } from 'react'
import { Linking, Share, Text, View } from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'
import { PublicKey, VersionedTransaction } from '@solana/web3.js'
import { useMobileWallet } from '@wallet-ui/react-native-web3js'
import { appStyles, colors, F } from '@/constants/app-styles'
import { usdcFor } from '@/constants/app-config'
import { useNetwork } from '@/features/network/use-network'
import { storeLabel, useKasa } from '@/lib/store'
import { num, shortDate, usd } from '@/lib/format'
import { buildStableTransfer, explorerTx } from '@/lib/solana'
import { buildRelayTx, destExplorer, quotePayout, waitForRelay } from '@/lib/relay'
import { buildEarnWithdraw } from '@/lib/earn'
import { resolveSkr } from '@/lib/api'
import { useEarnPositions, useWalletBalances } from '@/features/wallet/use-wallet-data'
import { paySupplier, SupplierPaymentPorts } from '@/services/supplier-payment'
import { notify } from '@/lib/notify'
import { checkDestination, networkLabel, detectNetwork, shortAddress } from '@/shared/address'
import { getRoute, ParsedRelayQuote } from '@/shared/crosschain'
import { Avatar, Body, Btn, Card, Eyebrow, Field, Hero, Notice, Pill, Row, Screen, SectionHeader, StepBadge } from '@/components/ui'
import { t } from '@/shared/i18n'

export default function PaySupplierScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const kasa = useKasa()
  const supplier = kasa.suppliers.find((s) => s.id === id)
  const { account, connect, connection, signAndSendTransactions } = useMobileWallet()
  const { selectedNetwork } = useNetwork()
  const isMainnet = selectedNetwork.id === 'solana:mainnet'
  const usdc = usdcFor(selectedNetwork.id)
  const [amount, setAmount] = useState('')
  const [invoice, setInvoice] = useState('')
  const [docs, setDocs] = useState('')
  const [quote, setQuote] = useState<ParsedRelayQuote | null>(null)
  const [progress, setProgress] = useState<string | null>(null)
  const [last, setLast] = useState<{ sig: string; destTx?: string } | null>(null)

  const balances = useWalletBalances()
  const positions = useEarnPositions()

  if (!supplier) {
    return (
      <Screen>
        <Text style={appStyles.text}>{t('Proveedor no encontrado.', 'Supplier not found.')}</Text>
      </Screen>
    )
  }
  const s = supplier
  const route = getRoute(s.payoutRoute)
  const crossChain = !!route
  const warnings = checkDestination(s.address, '', kasa.suppliers.filter((x) => x.id !== s.id), { allowCrossChain: crossChain })
  const blocked = warnings.some((w) => w.level === 'block')
  const history = kasa.supplierPayments.filter((p) => p.supplierId === s.id)
  const walletUsdc = balances.usdcBalance
  const usdcInYield = positions.byMint(usdc.mint)

  async function getQuote(value: number) {
    if (!route) throw new Error(t('Sin ruta', 'No route'))
    if (!isMainnet) throw new Error(t('Los pagos cross-chain solo funcionan en Mainnet. Cambia la red en Mi plata.', 'Cross-chain payments only work on Mainnet. Switch the network in Money.'))
    const acc = account ?? (await connect())
    const q = await quotePayout(acc.publicKey.toBase58(), route, s.address, value)
    setQuote(q)
    return q
  }

  /** Adapters for the payment use case: MWA signing, Relay, Jupiter Lend, the .skr resolver, the store. */
  async function ports(): Promise<SupplierPaymentPorts> {
    const acc = account ?? (await connect())
    const signAndConfirm = async (built: { tx: VersionedTransaction; minContextSlot: number; blockhash: string; lastValidBlockHeight: number }) => {
      // On Seeker the wallet (Seed Vault) shows the transaction and asks for fingerprint/PIN.
      const signature = await signAndSendTransactions(built.tx, built.minContextSlot)
      await connection.confirmTransaction({ signature, blockhash: built.blockhash, lastValidBlockHeight: built.lastValidBlockHeight }, 'confirmed')
      return signature
    }
    return {
      isMainnet,
      walletUsdc,
      usdcInYield,
      resolveSkr,
      withdrawFromYield: async (pull) => {
        const tx = await buildEarnWithdraw(usdc.mint, acc.publicKey.toBase58(), pull)
        const { context, value } = await connection.getLatestBlockhashAndContext()
        await signAndConfirm({ tx, minContextSlot: context.slot, blockhash: value.blockhash, lastValidBlockHeight: value.lastValidBlockHeight })
        await Promise.all([balances.refetch(), positions.refetch()])
      },
      quoteCrossChain: (value) => quotePayout(acc.publicKey.toBase58(), route!, s.address, value).then((q) => (setQuote(q), q)),
      sendCrossChain: async (q) => signAndConfirm(await buildRelayTx(connection, acc.publicKey, q)),
      sendNative: async (value, memo) =>
        signAndConfirm(await buildStableTransfer(connection, acc.publicKey, new PublicKey(s.address), usdc, value, memo)),
      trackCrossChain: (requestId) => waitForRelay(requestId),
      record: (p) => kasa.recordSupplierPayment(p),
      update: (id, p) => kasa.updateSupplierPayment(id, p),
      progress: setProgress,
    }
  }

  async function pay(kind: 'test' | 'order') {
    setLast(null)
    try {
      const out = await paySupplier(
        {
          supplier: s,
          kind,
          amount: num(amount),
          invoice,
          docs,
          routeId: route?.id,
          routeLabel: route?.label,
        },
        await ports(),
      )
      setLast({ sig: out.signature, destTx: out.destTx })
      if (route && out.status === 'success') notify(
          t('Proveedor pagado', 'Supplier paid'),
          t('{name} recibió {n} {sym} en {route}', '{name} received {n} {sym} on {route}', { name: s.name, n: num(amount) || 1, sym: route.symbol, route: route.label }),
        )
    } finally {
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
        `${t('Comprobante de pago', 'Payment receipt')} — ${storeLabel(kasa.settings)}`,
        `${t('Proveedor', 'Supplier')}: ${s.name} (${s.country})`,
        `${t('Monto recibido por el proveedor', 'Amount received by supplier')}: ${p.amountUsd} ${r ? `${r.symbol} ${t('en', 'on')} ${r.label}` : t('USDC en Solana', 'USDC on Solana')} (${p.kind === 'test' ? t('pago de prueba', 'test payment') : t('pedido', 'order')})`,
        p.paidUsdc ? `${t('Pagado', 'Paid')}: ${p.paidUsdc} ${t('USDC desde Solana', 'USDC from Solana')}` : '',
        p.note ? `${t('Factura/Proforma', 'Invoice/Proforma')}: ${p.note}` : '',
        p.docs ? `${t('Documentos', 'Documents')}: ${p.docs}` : '',
        `${t('Fecha', 'Date')}: ${shortDate(p.ts)}`,
        `${t('Wallet destino', 'Destination wallet')}: ${s.address}`,
        `${t('Transacción Solana', 'Solana transaction')}: ${explorerTx(p.signature, selectedNetwork.id)}`,
        r && p.destTx ? `${t('Entrega', 'Delivery')}: ${destExplorer(r, p.destTx)}` : '',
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
            <Pill icon={s.verified ? 'shield-checkmark' : 'alert-circle'} text={s.verified ? t('Verificado', 'Verified') : t('Sin verificar', 'Unverified')} tone={s.verified ? 'success' : 'warn'} />
          </View>
        </View>
        <View style={{ gap: 4 }}>
          {s.skrName ? <Pill icon="at" text={t('{skr} · se confirma antes de cada pago', '{skr} · confirmed before every payment', { skr: s.skrName })} tone="brand" /> : null}
          <Eyebrow>{t('Recibe', 'Receives')}</Eyebrow>
          <Text style={{ fontFamily: F.b, fontSize: 20, color: '#FFF', letterSpacing: -0.4 }}>{destLabel}</Text>
          <Text style={{ fontFamily: 'monospace', fontSize: 13, color: colors.onDarkMuted }}>
            {shortAddress(s.address, 10)} · {networkLabel(detectNetwork(s.address))}
          </Text>
        </View>
        {crossChain ? <Pill icon="git-compare-outline" text={t('Cross-chain: tú pagas USDC en Solana', 'Cross-chain: you pay USDC on Solana')} tone="brand" /> : null}
        <Btn title={t('Editar proveedor', 'Edit supplier')} tone="glass" size="sm" icon="create-outline" onPress={() => router.push({ pathname: '/proveedor', params: { id: s.id } })} />
      </Hero>

      {warnings.map((w, i) => (
        <Notice key={i} tone={w.level === 'block' ? 'danger' : 'warn'}>
          {w.message}
        </Notice>
      ))}
      {crossChain && !isMainnet ? <Notice tone="warn">{t('Los pagos a otras redes solo funcionan en Mainnet. Cámbiala en Mi plata.', 'Payouts to other networks only work on Mainnet. Switch it in Money.')}</Notice> : null}

      <Card style={s.verified ? { opacity: 0.85 } : undefined}>
        <View style={appStyles.row}>
          <StepBadge n={1} done={s.verified} />
          <Text style={[appStyles.h2, { flex: 1 }]}>{t('Pago de prueba de $1', '$1 test payment')}</Text>
        </View>
        {s.verified ? (
          <Body muted>{t('Pago de prueba entregado. Confirma con el proveedor el monto exacto antes de enviar el pedido.', 'Test payment delivered. Confirm the exact amount with the supplier before sending the order.')}</Body>
        ) : (
          <>
            <Body muted>
              {t('Envía $1 y pide al proveedor que confirme el monto exacto. Así sabes que la wallet es suya.', 'Send $1 and ask the supplier to confirm the exact amount. That proves the wallet is theirs.')}
              {crossChain ? ' ' + t('En redes como Tron la comisión puede ser cercana a $1; Kasa te la muestra antes de firmar.', 'On networks like Tron the fee can be close to $1; Kasa shows it before you sign.') : ''}
            </Body>
            <Btn title={t('Enviar $1 de prueba', 'Send $1 test')} tone="ink" icon="flask-outline" disabled={blocked} onPress={() => pay('test')} />
          </>
        )}
      </Card>

      <Card>
        <View style={appStyles.row}>
          <StepBadge n={2} />
          <Text style={[appStyles.h2, { flex: 1 }]}>{t('Pagar el pedido', 'Pay the order')}</Text>
        </View>
        <Field
          label={t('Monto que recibe el proveedor ({sym})', 'Amount the supplier receives ({sym})', { sym: route?.symbol ?? 'USDC' })}
          value={amount}
          onChangeText={(v) => {
            setAmount(v)
            setQuote(null)
          }}
          keyboardType="decimal-pad"
          style={{ fontSize: 22, fontFamily: F.b }}
          hint={`${t('Fondo', 'Fund')}: ${usd(kasa.fundUsd)} · Wallet: ${usd(walletUsdc)}${usdcInYield > 0 ? ` · ${t('Rindiendo', 'Earning')}: ${usd(usdcInYield)}` : ''}`}
        />
        <View style={[appStyles.row, { alignItems: 'flex-start' }]}>
          <Field label={t('Nº factura / proforma', 'Invoice / proforma no.')} value={invoice} onChangeText={setInvoice} />
          <Field label={t('Documentos', 'Documents')} value={docs} onChangeText={setDocs} placeholder={t('BL, origen…', 'BL, origin…')} />
        </View>
        {crossChain ? <Btn title={t('Cotizar ruta', 'Quote route')} tone="ghost" icon="flash-outline" disabled={num(amount) <= 0} onPress={async () => { await getQuote(num(amount)) }} /> : null}
        {quote ? (
          <View style={{ backgroundColor: colors.mintSoft, borderRadius: 20, padding: 14, gap: 2 }}>
            <Text style={appStyles.eyebrow}>{t('Cotización Relay', 'Relay quote')}</Text>
            {[
              [t('Pagas', 'You pay'), `${quote.sendUi.toFixed(2)} USDC · Solana`],
              [t('Recibe', 'They receive'), `${quote.receiveUi} ${route?.symbol} · ${t('exacto', 'exact')}`],
              [t('Comisión', 'Fee'), `≈ ${usd(quote.feesUsd)}`],
              [t('Tiempo', 'Time'), quote.timeEstimateSec ? `~${quote.timeEstimateSec} s` : '—'],
            ].map(([k, v]) => (
              <View key={k} style={[appStyles.between, { paddingVertical: 5 }]}>
                <Text style={appStyles.muted}>{k}</Text>
                <Text style={{ fontFamily: F.b, fontSize: 15, color: colors.ink }}>{v}</Text>
              </View>
            ))}
          </View>
        ) : null}
        {num(amount) > walletUsdc && usdcInYield > 0 ? (
          <Notice tone="brand">{t('Falta USDC en la wallet: Kasa retirará la diferencia del rendimiento antes de pagar.', 'Not enough USDC in the wallet: Kasa will withdraw the difference from yield before paying.')}</Notice>
        ) : null}
        <Btn
          title={t('Pagar {n} con huella', 'Pay {n} with fingerprint', { n: amount ? usd(num(amount)) : '' }).replace('  ', ' ')}
          tone="primary"
          icon="finger-print"
          disabled={blocked || !s.verified || num(amount) <= 0 || (crossChain && !isMainnet)}
          onPress={() => pay('order')}
        />
        {!s.verified ? <Text style={appStyles.muted}>{t('Se activa después del pago de prueba.', 'Unlocks after the test payment.')}</Text> : null}
        {progress ? <Pill icon="time-outline" text={progress} tone="sun" /> : null}
      </Card>

      {last ? (
        <Card tint={colors.okSoft}>
          <Pill icon="checkmark-circle" text={route && !last.destTx ? t('Enviado · entregando', 'Sent · delivering') : t('Pago confirmado', 'Payment confirmed')} tone="success" />
          <Text style={appStyles.textSuccess} onPress={() => Linking.openURL(explorerTx(last.sig, selectedNetwork.id))}>
            {t('Ver transacción en Solana', 'View transaction on Solana')} ↗
          </Text>
          {route && last.destTx ? (
            <Text style={appStyles.textSuccess} onPress={() => Linking.openURL(destExplorer(route, last.destTx!))}>
              {t('Ver entrega en {route}', 'View delivery on {route}', { route: route.label })} ↗
            </Text>
          ) : null}
          <Btn title={t('Compartir comprobante', 'Share receipt')} tone="ghost" icon="share-outline" onPress={shareOrderFile} />
        </Card>
      ) : null}

      {history.length > 0 ? (
        <>
          <SectionHeader title={t('Historial', 'History')} />
          <Card style={{ paddingVertical: 6 }}>
            {history.map((p, i) => (
              <Row
                key={p.id}
                last={i === history.length - 1}
                onPress={() => Linking.openURL(explorerTx(p.signature, selectedNetwork.id))}
                left={<Avatar icon={p.kind === 'test' ? 'flask-outline' : 'cube-outline'} bg={p.kind === 'test' ? colors.sky : colors.peach} size={38} />}
                title={`${p.kind === 'test' ? t('Prueba', 'Test') : t('Pedido', 'Order')} · ${usd(p.amountUsd)}`}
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
