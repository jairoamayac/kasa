import { useEffect, useMemo, useRef, useState } from 'react'
import { ActivityIndicator, Linking, Share, Text, View } from 'react-native'
import { router } from 'expo-router'
import QRCode from 'react-native-qrcode-svg'
import { PublicKey } from '@solana/web3.js'
import { useMobileWallet } from '@wallet-ui/react-native-web3js'
import { appStyles, colors, F } from '@/constants/app-styles'
import { usdcFor } from '@/constants/app-config'
import { useNetwork } from '@/features/network/use-network'
import { Sale, SalePayment, useKasa } from '@/lib/store'
import { useRates } from '@/lib/use-rates'
import { local, num, usd } from '@/lib/format'
import { buildSolanaPayUrl, buildStableTransfer, explorerTx, findPayment, isValidSolanaAddress, newReference } from '@/lib/solana'
import { checkToken } from '@/lib/api'
import { useSkrName } from '@/features/wallet/use-wallet-data'
import { notify } from '@/lib/notify'
import { scan } from '@/lib/scan'
import { extractAddress } from '@/shared/address'
import { protectionForSale, remainingDue, reserveForSale, round2 } from '@/shared/pricing'
import type { TokenCheckResult } from '@/shared/token-check'
import { Art, Avatar, Body, Btn, Card, CoinGeckoAttribution, Eyebrow, Field, GlassTile, Hero, Notice, Num, Pill, Screen, Stat } from '@/components/ui'

interface ActiveQr {
  url: string
  reference: PublicKey
  mint: string
  symbol: string
  amountUi: number
  creditUsd: number
  method: 'usdc' | 'token'
}

const METHOD_LABEL: Record<string, string> = {
  usdc: 'USDC (QR)',
  token: 'Otro token (QR)',
  cash_usd: 'Efectivo USD',
  local: 'Moneda local',
}

export default function CheckoutScreen() {
  const kasa = useKasa()
  const { cart, settings } = kasa
  const { rates, country } = useRates()
  const { selectedNetwork } = useNetwork()
  const { account, connect, connection, signAndSendTransactions } = useMobileWallet()
  const { data: storeSkr } = useSkrName(account?.publicKey.toBase58())
  const official = rates?.official?.rate ?? null
  const market = rates?.market?.rate ?? null
  const total = round2(cart.reduce((s, i) => s + i.qty * i.priceUsd, 0))

  const [payments, setPayments] = useState<SalePayment[]>([])
  const [qr, setQr] = useState<ActiveQr | null>(null)
  const [cash, setCash] = useState('')
  const [localAmt, setLocalAmt] = useState('')
  const [mint, setMint] = useState('')
  const [check, setCheck] = useState<TokenCheckResult | null>(null)
  const [sale, setSale] = useState<Sale | null>(null)
  const polling = useRef(false)

  const { dueUsd, changeUsd } = useMemo(() => remainingDue(total, payments), [total, payments])
  const usdc = usdcFor(selectedNetwork.id)

  // Poll the chain for the Solana Pay reference.
  useEffect(() => {
    if (!qr || !account) return
    let alive = true
    const tick = async () => {
      if (!alive || polling.current) return
      polling.current = true
      try {
        const found = await findPayment(connection, qr.reference, account.publicKey, qr.mint)
        if (found && alive) {
          const credit = qr.method === 'usdc' ? found.receivedUi : (found.receivedUi / qr.amountUi) * qr.creditUsd
          setPayments((p) => [...p, { method: qr.method, amountUsd: round2(credit), signature: found.signature }])
          setQr(null)
          notify('Pago recibido', `${found.receivedUi.toFixed(2)} ${qr.symbol} · ${settings.storeName}`)
        }
      } catch {
        // keep polling
      } finally {
        polling.current = false
      }
    }
    const id = setInterval(tick, 2500)
    return () => {
      alive = false
      clearInterval(id)
    }
  }, [qr, account, connection, settings.storeName])

  async function ensureAccount() {
    return account ?? (await connect())
  }

  async function startUsdcQr() {
    const acc = await ensureAccount()
    const reference = newReference()
    const amount = round2(dueUsd)
    setQr({
      url: buildSolanaPayUrl({
        recipient: acc.publicKey,
        amount,
        splToken: usdc.mint,
        reference,
        label: settings.storeName,
        message: `Kasa · ${cart.length} artículo(s)`,
      }),
      reference,
      mint: usdc.mint,
      symbol: 'USDC',
      amountUi: amount,
      creditUsd: amount,
      method: 'usdc',
    })
  }

  async function runTokenCheck(m?: string) {
    const target = extractAddress(m ?? mint)
    if (!isValidSolanaAddress(target)) throw new Error('Dirección de token inválida')
    setMint(target)
    setCheck(await checkToken(target, dueUsd))
  }

  async function startTokenQr() {
    if (!check || !check.priceUsd || check.verdict === 'reject' || check.verdict === 'unknown') return
    const acc = await ensureAccount()
    const reference = newReference()
    // Ask for enough tokens so that, after the haircut, the merchant is credited the amount due.
    const amountUi = dueUsd / (check.priceUsd * (1 - check.haircutPct / 100))
    setQr({
      url: buildSolanaPayUrl({
        recipient: acc.publicKey,
        amount: Number(amountUi.toFixed(6)),
        splToken: check.mint,
        reference,
        label: settings.storeName,
        message: `Kasa · pago en ${check.symbol ?? 'token'}`,
      }),
      reference,
      mint: check.mint,
      symbol: check.symbol ?? 'token',
      amountUi: Number(amountUi.toFixed(6)),
      creditUsd: dueUsd,
      method: 'token',
    })
  }

  function addCash() {
    const v = num(cash)
    if (v > 0) setPayments((p) => [...p, { method: 'cash_usd', amountUsd: round2(v) }])
    setCash('')
  }

  function addLocal() {
    const v = num(localAmt)
    if (v > 0 && official) setPayments((p) => [...p, { method: 'local', amountUsd: round2(v / official), note: `${country.currency} ${v}` }])
    setLocalAmt('')
  }

  function finish() {
    const prot = protectionForSale(payments, official, market, changeUsd)
    const s = kasa.recordSale({
      items: cart,
      totalUsd: total,
      payments,
      official,
      market,
      currency: country.currency,
      reserveUsd: reserveForSale(cart, settings.reservePct),
      avoidedUsd: round2(prot.avoidedUsd),
      incurredUsd: round2(prot.incurredUsd),
      changeUsd,
    })
    kasa.clearCart()
    setSale(s)
  }

  async function giveChange() {
    if (!sale) return
    const raw = await scan('wallet')
    if (!raw) return
    const to = extractAddress(raw)
    if (!isValidSolanaAddress(to)) throw new Error('Esa no es una wallet de Solana')
    const acc = await ensureAccount()
    const { tx, minContextSlot, blockhash, lastValidBlockHeight } = await buildStableTransfer(
      connection,
      acc.publicKey,
      new PublicKey(to),
      usdc,
      sale.changeUsd,
      `Kasa vuelto ${sale.id}`,
    )
    const signature = await signAndSendTransactions(tx, minContextSlot)
    await connection.confirmTransaction({ signature, blockhash, lastValidBlockHeight }, 'confirmed')
    kasa.attachChange(sale.id, signature)
    setSale({ ...sale, changeSignature: signature })
  }

  async function shareReceipt() {
    if (!sale) return
    const lines = [
      `${settings.storeName} — Recibo Kasa`,
      storeSkr ? `Cobra a: ${storeSkr}` : '',
      settings.seeker && settings.seeker.address === account?.publicKey.toBase58() ? 'Tienda verificada en Seeker' : '',
      new Date(sale.ts).toLocaleString(),
      ...sale.items.map((i) => `${i.qty} × ${i.name}  ${usd(i.qty * i.priceUsd)}`),
      `Total: ${usd(sale.totalUsd)}${sale.official ? ` (${local(sale.totalUsd * sale.official, sale.currency)} a tasa oficial)` : ''}`,
      ...sale.payments.map((p) => `• ${METHOD_LABEL[p.method]}: ${usd(p.amountUsd)}${p.signature ? `\n  ${explorerTx(p.signature, selectedNetwork.id)}` : ''}`),
      sale.changeUsd > 0 ? `Vuelto: ${usd(sale.changeUsd)}${sale.changeSignature ? ` (USDC) ${explorerTx(sale.changeSignature, selectedNetwork.id)}` : ''}` : '',
    ].filter(Boolean)
    await Share.share({ message: lines.join('\n') })
  }

  if (sale) {
    return (
      <Screen>
        <Hero tone="sun" art="trophy" artSize={104}>
          <Eyebrow style={{ color: 'rgba(26,11,0,0.6)' }}>Venta registrada</Eyebrow>
          <Num size={56} style={{ color: colors.sunInk }}>{usd(sale.totalUsd)}</Num>
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            <View style={{ backgroundColor: colors.sunInk, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 }}>
              <Text style={{ color: '#FFF', fontFamily: F.b, fontSize: 13 }}>Al fondo {usd(sale.reserveUsd)}</Text>
            </View>
            {sale.avoidedUsd > 0 ? (
              <View style={{ backgroundColor: 'rgba(255,255,255,0.6)', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 }}>
                <Text style={{ color: colors.sunInk, fontFamily: F.b, fontSize: 13 }}>+{usd(sale.avoidedUsd)} protegidos</Text>
              </View>
            ) : null}
          </View>
        </Hero>
        {sale.avoidedUsd > 0 ? (
          <Notice tone="success" title={`Te ahorraste ${usd(sale.avoidedUsd)}`}>
            Es lo que habrías perdido si esta venta se cobraba en moneda local y reponías a tasa de mercado.
          </Notice>
        ) : null}
        {sale.incurredUsd > 0 ? (
          <Notice tone="warn">La parte cobrada en moneda local pierde {usd(sale.incurredUsd)} al reponer a tasa de mercado.</Notice>
        ) : null}
        {sale.changeUsd > 0 ? (
          <Card>
            <View style={appStyles.row}>
              <Avatar icon="return-down-back" bg={colors.butter} size={44} />
              <View style={{ flex: 1 }}>
                <Text style={appStyles.eyebrow}>Vuelto</Text>
                <Text style={{ fontFamily: F.b, fontSize: 26, letterSpacing: -1, color: colors.ink }}>{usd(sale.changeUsd)}</Text>
              </View>
            </View>
            {sale.changeSignature ? (
              <Text style={appStyles.textSuccess} onPress={() => Linking.openURL(explorerTx(sale.changeSignature!, selectedNetwork.id))}>
                Vuelto enviado en USDC ✓ (ver transacción)
              </Text>
            ) : (
              <>
                <Body muted>¿Sin billetes pequeños? Escanea la wallet del cliente y envíale el vuelto en USDC.</Body>
                <Btn title="Dar vuelto en USDC" icon="qr-code-outline" onPress={giveChange} />
              </>
            )}
          </Card>
        ) : null}
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Btn title="Recibo" tone="ghost" icon="share-outline" onPress={shareReceipt} style={{ flex: 1 }} />
          <Btn title="Nueva venta" tone="primary" arrow onPress={() => router.back()} style={{ flex: 1.4 }} />
        </View>
      </Screen>
    )
  }

  const paid = total - dueUsd + changeUsd
  return (
    <Screen>
      <Hero art={dueUsd === 0 ? 'shield' : 'bag'} artSize={96}>
        <Eyebrow>{dueUsd === 0 ? 'Todo cobrado' : 'Falta por cobrar'}</Eyebrow>
        <Num size={56}>{usd(dueUsd)}</Num>
        <Body muted>
          Total {usd(total)}
          {official ? ` · ${local(total * official, country.currency)} a tasa oficial` : ''}
        </Body>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <GlassTile>
            <Stat label="Recibido" value={usd(paid)} size={18} />
          </GlassTile>
          <GlassTile>
            <Stat label="Vuelto" value={usd(changeUsd)} size={18} />
          </GlassTile>
        </View>
        {payments.map((p, i) => (
          <Pill key={i} icon="checkmark-circle" tone="success" text={`${METHOD_LABEL[p.method]} · ${usd(p.amountUsd)}${p.note ? ` (${p.note})` : ''}`} />
        ))}
        {!qr && dueUsd === 0 ? <Btn title="Finalizar venta" tone="primary" arrow onPress={finish} /> : null}
      </Hero>

      {qr ? (
        <Card style={{ alignItems: 'center', gap: 14, paddingVertical: 24 }}>
          <Text style={appStyles.eyebrow}>Escanea con cualquier wallet de Solana</Text>
          <Text style={{ fontFamily: F.b, fontSize: 30, letterSpacing: -1.2, color: colors.ink }}>
            {qr.amountUi} {qr.symbol}
          </Text>
          <View style={{ padding: 16, backgroundColor: '#FFF', borderRadius: 24, borderWidth: 1, borderColor: colors.line }}>
            <QRCode value={qr.url} size={232} color={colors.night} />
          </View>
          <View style={[appStyles.row, { backgroundColor: colors.mintSoft, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 }]}>
            <ActivityIndicator size="small" color={colors.mintInk} />
            <Text style={{ fontFamily: F.b, color: colors.mintInk, fontSize: 13 }}>Esperando el pago en {selectedNetwork.label}…</Text>
          </View>
          <Btn title="Cancelar QR" tone="ghost" size="sm" onPress={() => setQr(null)} />
        </Card>
      ) : null}

      {dueUsd > 0 && !qr ? (
        <>
          <Card tint={colors.mintSoft}>
            <View style={appStyles.row}>
              <Avatar icon="qr-code" bg="#FFFFFF" size={44} />
              <View style={{ flex: 1 }}>
                <Text style={appStyles.h2}>Dólares digitales</Text>
                <Text style={appStyles.muted}>USDC con Solana Pay · llega directo a tu wallet</Text>
              </View>
            </View>
            <Btn title={`Cobrar ${usd(dueUsd)} con QR`} tone="primary" arrow onPress={startUsdcQr} />
          </Card>

          <Card>
            <View style={appStyles.row}>
              <Avatar icon="cash-outline" bg={colors.butter} size={44} />
              <View style={{ flex: 1 }}>
                <Text style={appStyles.h2}>Efectivo y moneda local</Text>
                <Text style={appStyles.muted}>Se suma al cobro; el vuelto se calcula solo</Text>
              </View>
            </View>
            <View style={[appStyles.row, { alignItems: 'flex-end' }]}>
              <Field label="Efectivo USD" value={cash} onChangeText={setCash} keyboardType="decimal-pad" placeholder={dueUsd.toFixed(2)} />
              <Btn title="Agregar" tone="ink" onPress={addCash} />
            </View>
            <View style={[appStyles.row, { alignItems: 'flex-end' }]}>
              <Field
                label={`${country.currency} · ${country.localRails[0]} a tasa oficial`}
                value={localAmt}
                onChangeText={setLocalAmt}
                keyboardType="decimal-pad"
                placeholder={official ? (dueUsd * official).toFixed(2) : ''}
              />
              <Btn title="Agregar" tone="ink" disabled={!official} onPress={addLocal} />
            </View>
          </Card>

          <Card>
            <View style={appStyles.row}>
              <Avatar icon="swap-horizontal" bg={colors.lilac} size={44} />
              <View style={{ flex: 1 }}>
                <Text style={appStyles.h2}>Otro token</Text>
                <Text style={appStyles.muted}>Kasa revisa liquidez y riesgo con CoinGecko antes de aceptar</Text>
              </View>
            </View>
            <Field label="Dirección del token (mint)" value={mint} onChangeText={setMint} autoCapitalize="none" />
            <View style={appStyles.row}>
              <Btn title="Escanear" tone="ghost" icon="scan-outline" style={{ flex: 1 }} onPress={async () => { const v = await scan('token'); if (v) await runTokenCheck(v) }} />
              <Btn title="Revisar" tone="ink" style={{ flex: 1 }} disabled={!mint} onPress={() => runTokenCheck()} />
            </View>
            {check ? <TokenVerdict check={check} dueUsd={dueUsd} onCharge={startTokenQr} /> : null}
          </Card>
        </>
      ) : null}

      <View style={[appStyles.row, { paddingHorizontal: 6, alignItems: 'flex-start' }]}>
        <Art name="lock" size={28} />
        <Text style={[appStyles.muted, { flex: 1 }]}>
          Al cliente siempre se le muestra la tasa oficial. La tasa de mercado solo aparece en tu panel privado.
        </Text>
      </View>
    </Screen>
  )
}

function TokenVerdict({ check, dueUsd, onCharge }: { check: TokenCheckResult; dueUsd: number; onCharge: () => Promise<void> }) {
  const tone = check.verdict === 'accept' ? 'success' : check.verdict === 'accept_with_discount' ? 'warn' : 'danger'
  const label = {
    accept: 'Aceptar',
    accept_with_discount: `Aceptar con ${check.haircutPct}% de descuento`,
    reject: 'No aceptar',
    unknown: 'Sin datos: no aceptar',
  }[check.verdict]
  return (
    <View style={{ gap: 8, backgroundColor: colors.paper, borderRadius: 18, padding: 14 }}>
      <View style={appStyles.between}>
        <Text style={appStyles.h2}>
          {check.symbol ?? 'Token'} {check.priceUsd ? `· ${usd(check.priceUsd, 4)}` : ''}
        </Text>
        <Pill text={label} tone={tone} />
      </View>
      {check.liquidityUsd ? <Text style={appStyles.muted}>Liquidez en pools: {usd(check.liquidityUsd, 0)}</Text> : null}
      {check.reasons.map((r, i) => (
        <Text key={i} style={appStyles.text}>
          • {r}
        </Text>
      ))}
      <CoinGeckoAttribution />
      {check.verdict === 'accept' || check.verdict === 'accept_with_discount' ? (
        <Btn title={`Cobrar ${usd(dueUsd)} en ${check.symbol ?? 'token'}`} tone="primary" arrow onPress={onCharge} />
      ) : null}
    </View>
  )
}
