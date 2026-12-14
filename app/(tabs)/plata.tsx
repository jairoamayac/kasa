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
import { t } from '@/shared/i18n'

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
    if (!isMainnet) throw new Error(t('Los swaps usan Jupiter y solo funcionan en Mainnet. Cambia la red abajo.', 'Swaps use Jupiter and only work on Mainnet. Switch the network below.'))
    const acc = account ?? (await connect())
    const quote = await quoteSwap(inputMint, outputMint, amountRaw)
    const impact = Number(quote.priceImpactPct) * 100
    await new Promise<void>((resolve, reject) =>
      Alert.alert(label, t('Impacto en precio: {p}%. Tu wallet te pedirá confirmar.', 'Price impact: {p}%. Your wallet will ask you to confirm.', { p: impact.toFixed(2) }), [
        { text: t('Cancelar', 'Cancel'), style: 'cancel', onPress: () => reject(new Error(t('Cancelado', 'Cancelled'))) },
        { text: t('Continuar', 'Continue'), onPress: () => resolve() },
      ]),
    )
    const tx = await buildSwapTx(quote, acc.publicKey.toBase58())
    const { context } = await connection.getLatestBlockhashAndContext()
    await signAndSendTransactions(tx, context.slot)
    await bal.refetch()
  }

  const METHOD: Record<string, [string, string, keyof typeof import('@expo/vector-icons').Ionicons.glyphMap]> = {
    usdc: ['USDC', colors.mintSoft, 'qr-code-outline'],
    token: [t('Otros tokens', 'Other tokens'), colors.lilac, 'swap-horizontal'],
    cash_usd: [t('Efectivo USD', 'Cash USD'), colors.butter, 'cash-outline'],
    local: [country.currency, colors.peach, 'business-outline'],
  }
  const todayTotal = todaySales.reduce((s, x) => s + x.totalUsd, 0)

  return (
    <TabScreen title={t('Mi plata', 'Money')} subtitle={t('solo para ti', 'only for you')}>
      <Hero tone="sun" art="shield" artSize={100}>
        <Eyebrow style={{ color: 'rgba(26,11,0,0.6)' }}>{t('Pérdida evitada hoy', 'Loss avoided today')}</Eyebrow>
        <Num size={54} style={{ color: colors.sunInk }}>{usd(avoidedToday)}</Num>
        <Text style={{ fontFamily: F.sb, fontSize: 14, lineHeight: 20, color: 'rgba(26,11,0,0.75)' }}>
          {t('Lo que habrías perdido cobrando en {cur} a tasa oficial y reponiendo a tasa de mercado.', 'What you would have lost charging in {cur} at the official rate and restocking at the market rate.', { cur: country.currency })}
        </Text>
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          <View style={{ backgroundColor: colors.sunInk, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 }}>
            <Text style={{ color: '#FFF', fontFamily: F.b, fontSize: 13 }}>{t('Desde que usas Kasa: {n}', 'Since you started with Kasa: {n}', { n: usd(avoidedAll) })}</Text>
          </View>
          {incurredAll > 0 ? (
            <View style={{ backgroundColor: 'rgba(255,255,255,0.55)', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 }}>
              <Text style={{ color: colors.sunInk, fontFamily: F.b, fontSize: 13 }}>{t('Perdido en moneda local: {n}', 'Lost in local currency: {n}', { n: usd(incurredAll) })}</Text>
            </View>
          ) : null}
        </View>
      </Hero>

      <RateBanner ownerView />

      <SectionHeader title={t('Cierre de caja de hoy', "Today's cash-up")} />
      <Card>
        <View style={appStyles.between}>
          <Stat label={todaySales.length === 1 ? t('1 venta hoy', '1 sale today') : t('{n} ventas hoy', '{n} sales today', { n: todaySales.length })} value={usd(todayTotal)} size={30} />
          <Pill icon="today-outline" text={new Date().toLocaleDateString(kasa.lang === 'en' ? 'en-US' : 'es')} tone="ink" />
        </View>
        {Object.entries(byMethod).length === 0 ? <Text style={appStyles.muted}>{t('Aún no hay ventas hoy.', 'No sales yet today.')}</Text> : null}
        {Object.entries(byMethod).map(([m, v], i, arr) => {
          const [label, bg, icon] = METHOD[m] ?? [m, colors.paper2, 'ellipse-outline']
          return (
            <Row
              key={m}
              last={i === arr.length - 1}
              left={<Avatar icon={icon} bg={bg} size={38} />}
              title={label}
              sub={todayTotal > 0 ? t('{p}% de lo cobrado', '{p}% of takings', { p: Math.round((v / todayTotal) * 100) }) : undefined}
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
              <Stat label="USDC" value={usd(usdcBalance)} sub={t('Libre: {n}', 'Free: {n}', { n: usd(freeUsdc) })} size={22} />
              <Stat label="SOL" value={bal.data ? bal.data.sol.toFixed(4) : '—'} sub={t('para comisiones', 'for fees')} size={22} />
            </View>
            <Btn title={t('Desconectar', 'Disconnect')} tone="ghost" size="sm" onPress={disconnect} />
          </>
        ) : (
          <Btn title={t('Conectar wallet', 'Connect wallet')} tone="ink" icon="finger-print" arrow onPress={async () => { await connect() }} />
        )}
        <Text style={appStyles.label}>{t('Red', 'Network')}</Text>
        <Segmented
          value={selectedNetwork.id}
          onChange={(v) => setSelectedNetwork(networks.find((n) => n.id === v)!)}
          options={networks.map((n) => ({ value: n.id, label: n.label }))}
        />
        {!isMainnet ? <Text style={appStyles.muted}>
            {t('Devnet usa dinero de prueba. Proteger, Invertir, rendimiento y pagos a otras redes requieren Mainnet.', 'Devnet uses test money. Protect, Invest, yield and payouts to other networks need Mainnet.')}
          </Text> : null}
      </Card>

      <SectionHeader title={t('Ecosistema Seeker', 'Seeker ecosystem')} />
      <SeekerCard />

      <SectionHeader title={t('Proteger', 'Protect')} />
      <Card>
        <Text style={appStyles.muted}>{t('Convierte a USDC los tokens volátiles que recibiste como pago.', 'Convert volatile tokens you were paid in to USDC.')}</Text>
        {volatile.length === 0 ? <Pill icon="checkmark-circle" text={t('No tienes tokens volátiles', 'No volatile tokens')} tone="success" /> : null}
        {volatile.slice(0, 8).map((tok, i, arr) => {
          const price = prices.data?.[tok.mint]
          return (
            <Row
              key={tok.mint}
              last={i === arr.length - 1}
              left={<Avatar text={shortAddress(tok.mint)} bg={colors.lilac} size={38} />}
              title={shortAddress(tok.mint)}
              sub={`${tok.amount}${price ? ` · ≈ ${usd(tok.amount * price)}` : ''}`}
              right={
                <Btn
                  title={t('A USDC', 'To USDC')}
                  size="sm"
                  onPress={() => swap(tok.mint, usdc.mint, BigInt(Math.floor(tok.amount * 10 ** tok.decimals)), t('Proteger en USDC', 'Protect in USDC'))}
                />
              }
            />
          )
        })}
        {volatile.length > 0 ? <CoinGeckoAttribution /> : null}
      </Card>

      <SectionHeader title={t('Invertir con límite', 'Invest, capped')} />
      <Card>
        <Body muted>
          {t(
            'Kasa solo deja mover hasta el {cap} de tu USDC libre (fuera del fondo de reposición): máx. {max}. No es asesoría financiera.',
            'Kasa only lets you move up to {cap} of your free USDC (outside the restock fund): max {max}. Not financial advice.',
            { cap: pct(INVEST_CAP, 0), max: usd(freeUsdc * INVEST_CAP) },
          )}
        </Body>
        <Field label={t('Monto USDC a SOL', 'USDC amount to SOL')} value={investAmt} onChangeText={setInvestAmt} keyboardType="decimal-pad" />
        <Btn
          title={t('Comprar SOL', 'Buy SOL')}
          tone="ink"
          disabled={num(investAmt) <= 0 || num(investAmt) > freeUsdc * INVEST_CAP}
          onPress={() => swap(usdc.mint, SOL_MINT, BigInt(Math.floor(num(investAmt) * 1e6)), t('Comprar SOL', 'Buy SOL'))}
        />
      </Card>

      <SectionHeader title={t('Salir a {cur}', 'Cash out to {cur}', { cur: country.currency })} />
      <Card>
        <Body muted>
          {t('Kasa no custodia ni cambia dinero. Para pasar USDC a {cur} usa un servicio P2P o de remesas.', 'Kasa does not hold or exchange money. To turn USDC into {cur}, use a P2P or remittance service.', { cur: country.currency })}
        </Body>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Btn title="P2P.me" tone="ghost" icon="open-outline" onPress={() => Linking.openURL('https://p2p.me')} style={{ flex: 1 }} />
          <Btn title="MoneyGram" tone="ghost" icon="open-outline" onPress={() => Linking.openURL('https://www.moneygram.com/')} style={{ flex: 1 }} />
        </View>
        {rates?.market ? (
          <Text style={appStyles.muted}>
            {t('Referencia de mercado: {r} {cur}/USD ({src}). Compara antes de vender.', 'Market reference: {r} {cur}/USD ({src}). Compare before you sell.', {
              r: rates.market.rate.toFixed(2),
              cur: country.currency,
              src: rates.market.source,
            })}
          </Text>
        ) : null}
      </Card>

      <SectionHeader title={t('Mi negocio', 'My shop')} />
      <Card>
        <Text style={appStyles.label}>{t('Idioma', 'Language')}</Text>
        <Segmented
          value={kasa.lang}
          onChange={(v) => kasa.updateSettings({ lang: v === 'en' ? 'en' : 'es' })}
          options={[
            { value: 'es', label: 'Español' },
            { value: 'en', label: 'English' },
          ]}
        />
        <Field
          label={t('Nombre de la tienda', 'Shop name')}
          placeholder={t('Mi negocio', 'My shop')}
          value={settings.storeName}
          onChangeText={(v) => kasa.updateSettings({ storeName: v })}
        />
        <Text style={appStyles.label}>{t('País', 'Country')}</Text>
        <Segmented
          value={settings.country}
          onChange={(v) => kasa.updateSettings({ country: v })}
          options={COUNTRIES.map((c) => ({ value: c.code, label: `${c.flag} ${c.code}` }))}
        />
        <Text style={appStyles.muted}>
          {t('Una brecha mayor a 5% activa el modo dos tasas. Al cliente siempre se le muestra la tasa oficial.', 'A gap above 5% turns on two-rate mode. Customers always see the official rate.')}
        </Text>
        <Text style={appStyles.muted}>
          {t('Fuente de tasas', 'Rate source')}: {rates?.via === 'api' ? 'Kasa API' : t('pública (sin backend)', 'public (no backend)')}
        </Text>
        <Btn
          title={t('Borrar datos locales', 'Delete local data')}
          tone="danger"
          size="sm"
          icon="trash-outline"
          onPress={() =>
            Alert.alert(t('Borrar todo', 'Delete everything'), t('Se borran productos, ventas y proveedores de este teléfono.', 'Products, sales and suppliers are deleted from this phone.'), [
              { text: t('Cancelar', 'Cancel'), style: 'cancel' },
              { text: t('Borrar', 'Delete'), style: 'destructive', onPress: kasa.resetAll },
            ])
          }
        />
      </Card>
    </TabScreen>
  )
}
