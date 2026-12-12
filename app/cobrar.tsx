import { useEffect, useMemo, useRef, useState } from 'react'
import { Linking, ScrollView, Share, Text, View } from 'react-native'
import { router } from 'expo-router'
import QRCode from 'react-native-qrcode-svg'
import { PublicKey } from '@solana/web3.js'
import { useMobileWallet } from '@wallet-ui/react-native-web3js'
import { appStyles, colors } from '@/constants/app-styles'
import { usdcFor } from '@/constants/app-config'
import { useNetwork } from '@/features/network/use-network'
import { Sale, SalePayment, useKasa } from '@/lib/store'
import { useRates } from '@/lib/use-rates'
import { local, num, usd } from '@/lib/format'
import { buildSolanaPayUrl, buildStableTransfer, explorerTx, findPayment, isValidSolanaAddress, newReference } from '@/lib/solana'
import { checkToken } from '@/lib/api'
import { notify } from '@/lib/notify'
import { scan } from '@/lib/scan'
import { extractAddress } from '@/shared/address'
import { protectionForSale, remainingDue, reserveForSale, round2 } from '@/shared/pricing'
import type { TokenCheckResult } from '@/shared/token-check'
import { Btn, Card, CoinGeckoAttribution, Field, Notice, Pill } from '@/components/ui'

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
      <ScrollView style={appStyles.screen} contentContainerStyle={appStyles.scroll}>
        <Card>
          <Pill text="Venta registrada" tone="success" />
          <Text style={appStyles.big}>{usd(sale.totalUsd)}</Text>
          <Text style={appStyles.text}>Al fondo de reposición: {usd(sale.reserveUsd)}</Text>
          {sale.avoidedUsd > 0 ? (
            <Notice tone="success">Cobrar en dólares digitales te evitó perder {usd(sale.avoidedUsd)} frente a vender en moneda local.</Notice>
          ) : null}
          {sale.incurredUsd > 0 ? (
            <Notice tone="warn">La parte cobrada en moneda local pierde {usd(sale.incurredUsd)} al reponer a tasa de mercado.</Notice>
          ) : null}
        </Card>
        {sale.changeUsd > 0 ? (
          <Card>
            <Text style={appStyles.h2}>Vuelto: {usd(sale.changeUsd)}</Text>
            {sale.changeSignature ? (
              <Text style={appStyles.textSuccess} onPress={() => Linking.openURL(explorerTx(sale.changeSignature!, selectedNetwork.id))}>
                Vuelto enviado en USDC ✓ (ver transacción)
              </Text>
            ) : (
              <>
                <Text style={appStyles.muted}>¿Sin billetes pequeños? Escanea la wallet del cliente y envíale el vuelto en USDC.</Text>
                <Btn title="Dar vuelto en USDC" onPress={giveChange} />
              </>
            )}
          </Card>
        ) : null}
        <Btn title="Compartir recibo" tone="ghost" onPress={shareReceipt} />
        <Btn title="Nueva venta" onPress={() => router.back()} />
      </ScrollView>
    )
  }

  return (
    <ScrollView style={appStyles.screen} contentContainerStyle={appStyles.scroll}>
      <Card>
        <Text style={appStyles.muted}>Total</Text>
        <Text style={appStyles.big}>{usd(total)}</Text>
        <Text style={appStyles.text}>{official ? `${local(total * official, country.currency)} a tasa oficial` : ''}</Text>
        <View style={appStyles.between}>
          <Text style={appStyles.h2}>Falta: {usd(dueUsd)}</Text>
          {changeUsd > 0 ? <Pill text={`Vuelto ${usd(changeUsd)}`} tone="warn" /> : null}
        </View>
        {payments.map((p, i) => (
          <Text key={i} style={appStyles.text}>
            ✓ {METHOD_LABEL[p.method]} · {usd(p.amountUsd)} {p.note ? `(${p.note})` : ''}
          </Text>
        ))}
      </Card>

      {qr ? (
        <Card style={{ alignItems: 'center' }}>
          <Text style={appStyles.h2}>
            Escanea para pagar {qr.amountUi} {qr.symbol}
          </Text>
          <View style={{ padding: 12, backgroundColor: '#FFF', borderRadius: 12 }}>
            <QRCode value={qr.url} size={240} />
          </View>
          <Text style={appStyles.muted}>Esperando el pago en {selectedNetwork.label}… te avisamos al recibirlo.</Text>
          <Btn title="Cancelar QR" tone="ghost" onPress={() => setQr(null)} />
        </Card>
      ) : null}

      {dueUsd > 0 && !qr ? (
        <>
          <Card>
            <Text style={appStyles.h2}>Dólares digitales</Text>
            <Btn title={`Cobrar ${usd(dueUsd)} en USDC con QR`} onPress={startUsdcQr} />
            <Text style={appStyles.muted}>El cliente paga desde cualquier wallet de Solana. El dinero llega a tu wallet, sin intermediarios.</Text>
          </Card>

          <Card>
            <Text style={appStyles.h2}>Otro token</Text>
            <Text style={appStyles.muted}>Antes de aceptar un token, Kasa revisa su liquidez y riesgo con CoinGecko.</Text>
            <View style={appStyles.row}>
              <Field label="Dirección del token (mint)" value={mint} onChangeText={setMint} autoCapitalize="none" />
            </View>
            <View style={appStyles.row}>
              <View style={{ flex: 1 }}>
                <Btn title="Escanear" tone="ghost" onPress={async () => { const v = await scan('token'); if (v) await runTokenCheck(v) }} />
              </View>
              <View style={{ flex: 1 }}>
                <Btn title="Revisar" disabled={!mint} onPress={() => runTokenCheck()} />
              </View>
            </View>
            {check ? <TokenVerdict check={check} dueUsd={dueUsd} onCharge={startTokenQr} /> : null}
          </Card>

          <Card>
            <Text style={appStyles.h2}>Efectivo y moneda local</Text>
            <View style={appStyles.row}>
              <Field label="Efectivo USD" value={cash} onChangeText={setCash} keyboardType="decimal-pad" />
              <View style={{ justifyContent: 'flex-end' }}>
                <Btn title="Agregar" tone="ghost" onPress={addCash} />
              </View>
            </View>
            <View style={appStyles.row}>
              <Field
                label={`${country.currency} (${country.localRails[0]}) a tasa oficial`}
                value={localAmt}
                onChangeText={setLocalAmt}
                keyboardType="decimal-pad"
                hint={official ? `Falta ${local(dueUsd * official, country.currency)}` : undefined}
              />
              <View style={{ justifyContent: 'flex-end', paddingBottom: official ? 20 : 0 }}>
                <Btn title="Agregar" tone="ghost" disabled={!official} onPress={addLocal} />
              </View>
            </View>
          </Card>
        </>
      ) : null}

      {!qr && dueUsd === 0 ? <Btn title="Finalizar venta" tone="accent" onPress={finish} /> : null}
      <Text style={[appStyles.muted, { color: colors.muted }]}>
        Al cliente siempre se le muestra la tasa oficial. La tasa de mercado solo aparece en tu panel privado.
      </Text>
    </ScrollView>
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
    <View style={{ gap: 6 }}>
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
        <Btn title={`Cobrar ${usd(dueUsd)} en ${check.symbol ?? 'token'}`} onPress={onCharge} />
      ) : null}
    </View>
  )
}
