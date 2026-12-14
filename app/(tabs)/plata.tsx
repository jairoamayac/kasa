import { useState } from 'react'
import { Alert, Linking, Text, View } from 'react-native'
import { useQuery } from '@tanstack/react-query'
import { useMobileWallet } from '@wallet-ui/react-native-web3js'
import { appStyles, colors, F } from '@/constants/app-styles'
import { SOL_MINT, STABLES, usdcFor } from '@/constants/app-config'
import { useNetwork } from '@/features/network/use-network'
import { useKasa } from '@/lib/store'
import { useRates } from '@/lib/use-rates'
import { fetchPrices } from '@/lib/api'
import { useSkrName, useWalletBalances } from '@/features/wallet/use-wallet-data'
import { SeekerCard } from '@/components/seeker-card'
import { buildSwapTx, quoteSwap } from '@/lib/jupiter'
import { num, pct, usd } from '@/lib/format'
import { COUNTRIES } from '@/shared/countries'
import { netByMethod } from '@/shared/pricing'
import { shortAddress } from '@/shared/address'
import { RateBanner } from '@/components/rate-banner'
import {
  Avatar,
  Body,
  Btn,
  Card,
  CoinGeckoAttribution,
  Eyebrow,
  Field,
  Hero,
  Num,
  Pill,
  Row,
  SectionHeader,
  Segmented,
  Stat,
  TabScreen,
} from '@/components/ui'

/** Max share of free (non-earmarked) USDC the app lets the merchant move into SOL. Guardrail, not advice. */
const INVEST_CAP = 0.1

export default function MoneyScreen() {
  const kasa = useKasa()
  const { settings, sales, fundUsd } = kasa
  const { rates, country } = useRates()
  const { account, connect, disconnect, connection, signAndSendTransactions } = useMobileWallet()
  const { selectedNetwork, networks, setSelectedNetwork } = useNetwork()
  const isMainnet = selectedNetwork.id === 'solana:mainnet'
  const usdc = usdcFor(selectedNetwork.id)
  const stableMints = new Set((STABLES[selectedNetwork.id] ?? []).map((s) => s.mint))

  const bal = useWalletBalances()
  const { data: skrName } = useSkrName(account?.publicKey.toBase58())
  const volatile = (bal.data?.tokens ?? []).filter((t) => !stableMints.has(t.mint))
  const prices = useQuery({
    queryKey: ['prices', volatile.map((t) => t.mint).join(',')],
    queryFn: () => fetchPrices(volatile.map((t) => t.mint)),
    enabled: isMainnet && volatile.length > 0,
  })
  const usdcBalance = bal.usdcBalance
  const freeUsdc = Math.max(0, usdcBalance - fundUsd)

  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const todaySales = sales.filter((s) => s.ts >= today.getTime())
  const byMethod = todaySales
    .map((s) => netByMethod(s.payments, s.changeSignature ? 0 : s.changeUsd))
    .reduce<Record<string, number>>((m, n) => {
      for (const [k, v] of Object.entries(n)) m[k] = (m[k] ?? 0) + v
      return m
    }, {})
  const avoidedAll = sales.reduce((s, x) => s + x.avoidedUsd, 0)
  const incurredAll = sales.reduce((s, x) => s + x.incurredUsd, 0)
  const avoidedToday = todaySales.reduce((s, x) => s + x.avoidedUsd, 0)

  const [investAmt, setInvestAmt] = useState('')

  async function swap(inputMint: string, outputMint: string, amountRaw: bigint, label: string) {
    if (!isMainnet) throw new Error('Los swaps usan Jupiter y solo funcionan en Mainnet. Cambia la red abajo.')
    const acc = account ?? (await connect())
    const quote = await quoteSwap(inputMint, outputMint, amountRaw)
    const impact = Number(quote.priceImpactPct) * 100
    await new Promise<void>((resolve, reject) =>
      Alert.alert(label, `Impacto en precio: ${impact.toFixed(2)}%. Tu wallet te pedirá confirmar.`, [
        { text: 'Cancelar', style: 'cancel', onPress: () => reject(new Error('Cancelado')) },
        { text: 'Continuar', onPress: () => resolve() },
      ]),
    )
    const tx = await buildSwapTx(quote, acc.publicKey.toBase58())
    const { context } = await connection.getLatestBlockhashAndContext()
    await signAndSendTransactions(tx, context.slot)
    await bal.refetch()
  }

  const METHOD: Record<string, [string, string, keyof typeof import('@expo/vector-icons').Ionicons.glyphMap]> = {
    usdc: ['USDC', colors.mintSoft, 'qr-code-outline'],
    token: ['Otros tokens', colors.lilac, 'swap-horizontal'],
    cash_usd: ['Efectivo USD', colors.butter, 'cash-outline'],
    local: [country.currency, colors.peach, 'business-outline'],
  }
  const todayTotal = todaySales.reduce((s, x) => s + x.totalUsd, 0)

  return (
    <TabScreen title="Mi plata" subtitle="solo para ti">
      <Hero tone="sun" art="shield" artSize={100}>
        <Eyebrow style={{ color: 'rgba(26,11,0,0.6)' }}>Pérdida evitada hoy</Eyebrow>
        <Num size={54} style={{ color: colors.sunInk }}>{usd(avoidedToday)}</Num>
        <Text style={{ fontFamily: F.sb, fontSize: 14, lineHeight: 20, color: 'rgba(26,11,0,0.75)' }}>
          Lo que habrías perdido cobrando en {country.currency} a tasa oficial y reponiendo a tasa de mercado.
        </Text>
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          <View style={{ backgroundColor: colors.sunInk, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 }}>
            <Text style={{ color: '#FFF', fontFamily: F.b, fontSize: 13 }}>Desde que usas Kasa: {usd(avoidedAll)}</Text>
          </View>
          {incurredAll > 0 ? (
            <View style={{ backgroundColor: 'rgba(255,255,255,0.55)', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 }}>
              <Text style={{ color: colors.sunInk, fontFamily: F.b, fontSize: 13 }}>Perdido en moneda local: {usd(incurredAll)}</Text>
            </View>
          ) : null}
        </View>
      </Hero>

      <RateBanner ownerView />

      <SectionHeader title="Cierre de caja de hoy" />
      <Card>
        <View style={appStyles.between}>
          <Stat label={`${todaySales.length} ${todaySales.length === 1 ? 'venta' : 'ventas'} hoy`} value={usd(todayTotal)} size={30} />
          <Pill icon="today-outline" text={new Date().toLocaleDateString()} tone="ink" />
        </View>
        {Object.entries(byMethod).length === 0 ? <Text style={appStyles.muted}>Aún no hay ventas hoy.</Text> : null}
        {Object.entries(byMethod).map(([m, v], i, arr) => {
          const [label, bg, icon] = METHOD[m] ?? [m, colors.paper2, 'ellipse-outline']
          return (
            <Row
              key={m}
              last={i === arr.length - 1}
              left={<Avatar icon={icon} bg={bg} size={38} />}
              title={label}
              sub={todayTotal > 0 ? `${Math.round((v / todayTotal) * 100)}% de lo cobrado` : undefined}
              right={<Text style={{ fontFamily: F.b, fontSize: 16, color: colors.ink }}>{usd(v)}</Text>}
            />
          )
        })}
      </Card>

      <SectionHeader title="Wallet" />
      <Card>
        {account ? (
          <>
            <View style={appStyles.row}>
              <Avatar icon="wallet" bg={colors.mintSoft} size={44} />
              <View style={{ flex: 1 }}>
                <Text style={appStyles.h2}>{shortAddress(account.publicKey.toBase58(), 6)}</Text>
                <Text style={appStyles.muted}>{skrName ? `${skrName} · ` : ''}Mobile Wallet Adapter</Text>
              </View>
              <Pill text={selectedNetwork.label} tone={isMainnet ? 'success' : 'warn'} />
            </View>
            <View style={[appStyles.row, { alignItems: 'flex-start', backgroundColor: colors.paper, borderRadius: 18, padding: 14 }]}>
              <Stat label="USDC" value={usd(usdcBalance)} sub={`Libre: ${usd(freeUsdc)}`} size={22} />
              <Stat label="SOL" value={bal.data ? bal.data.sol.toFixed(4) : '—'} sub="para comisiones" size={22} />
            </View>
            <Btn title="Desconectar" tone="ghost" size="sm" onPress={disconnect} />
          </>
        ) : (
          <Btn title="Conectar wallet" tone="ink" icon="finger-print" arrow onPress={async () => { await connect() }} />
        )}
        <Text style={appStyles.label}>Red</Text>
        <Segmented
          value={selectedNetwork.id}
          onChange={(v) => setSelectedNetwork(networks.find((n) => n.id === v)!)}
          options={networks.map((n) => ({ value: n.id, label: n.label }))}
        />
        {!isMainnet ? <Text style={appStyles.muted}>Devnet usa dinero de prueba. Proteger, Invertir, rendimiento y pagos a otras redes requieren Mainnet.</Text> : null}
      </Card>

      <SectionHeader title="Ecosistema Seeker" />
      <SeekerCard />

      <SectionHeader title="Proteger" />
      <Card>
        <Text style={appStyles.muted}>Convierte a USDC los tokens volátiles que recibiste como pago.</Text>
        {volatile.length === 0 ? <Pill icon="checkmark-circle" text="No tienes tokens volátiles" tone="success" /> : null}
        {volatile.slice(0, 8).map((t, i, arr) => {
          const price = prices.data?.[t.mint]
          return (
            <Row
              key={t.mint}
              last={i === arr.length - 1}
              left={<Avatar text={shortAddress(t.mint)} bg={colors.lilac} size={38} />}
              title={shortAddress(t.mint)}
              sub={`${t.amount}${price ? ` · ≈ ${usd(t.amount * price)}` : ''}`}
              right={
                <Btn
                  title="A USDC"
                  size="sm"
                  onPress={() => swap(t.mint, usdc.mint, BigInt(Math.floor(t.amount * 10 ** t.decimals)), 'Proteger en USDC')}
                />
              }
            />
          )
        })}
        {volatile.length > 0 ? <CoinGeckoAttribution /> : null}
      </Card>

      <SectionHeader title="Invertir con límite" />
      <Card>
        <Body muted>
          Kasa solo deja mover hasta el {pct(INVEST_CAP, 0)} de tu USDC libre (fuera del fondo de reposición): máx. {usd(freeUsdc * INVEST_CAP)}. No es
          asesoría financiera.
        </Body>
        <Field label="Monto USDC a SOL" value={investAmt} onChangeText={setInvestAmt} keyboardType="decimal-pad" />
        <Btn
          title="Comprar SOL"
          tone="ink"
          disabled={num(investAmt) <= 0 || num(investAmt) > freeUsdc * INVEST_CAP}
          onPress={() => swap(usdc.mint, SOL_MINT, BigInt(Math.floor(num(investAmt) * 1e6)), 'Comprar SOL')}
        />
      </Card>

      <SectionHeader title={`Salir a ${country.currency}`} />
      <Card>
        <Body muted>Kasa no custodia ni cambia dinero. Para pasar USDC a {country.currency} usa un servicio P2P o de remesas.</Body>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Btn title="P2P.me" tone="ghost" icon="open-outline" onPress={() => Linking.openURL('https://p2p.me')} style={{ flex: 1 }} />
          <Btn title="MoneyGram" tone="ghost" icon="open-outline" onPress={() => Linking.openURL('https://www.moneygram.com/')} style={{ flex: 1 }} />
        </View>
        {rates?.market ? (
          <Text style={appStyles.muted}>
            Referencia de mercado: {rates.market.rate.toFixed(2)} {country.currency}/USD ({rates.market.source}). Compara antes de vender.
          </Text>
        ) : null}
      </Card>

      <SectionHeader title="Mi negocio" />
      <Card>
        <Field label="Nombre de la tienda" value={settings.storeName} onChangeText={(v) => kasa.updateSettings({ storeName: v })} />
        <Text style={appStyles.label}>País</Text>
        <Segmented
          value={settings.country}
          onChange={(v) => kasa.updateSettings({ country: v })}
          options={COUNTRIES.map((c) => ({ value: c.code, label: `${c.flag} ${c.code}` }))}
        />
        <Text style={appStyles.muted}>Una brecha mayor a 5% activa el modo dos tasas. Al cliente siempre se le muestra la tasa oficial.</Text>
        <Text style={appStyles.muted}>Fuente de tasas: {rates?.via === 'api' ? 'Kasa API' : 'pública (sin backend)'}</Text>
        <Btn
          title="Borrar datos locales"
          tone="danger"
          size="sm"
          icon="trash-outline"
          onPress={() =>
            Alert.alert('Borrar todo', 'Se borran productos, ventas y proveedores de este teléfono.', [
              { text: 'Cancelar', style: 'cancel' },
              { text: 'Borrar', style: 'destructive', onPress: kasa.resetAll },
            ])
          }
        />
      </Card>
    </TabScreen>
  )
}
