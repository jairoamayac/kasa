import { useState } from 'react'
import { Alert, Linking, ScrollView, Text, View } from 'react-native'
import { useQuery } from '@tanstack/react-query'
import { useMobileWallet } from '@wallet-ui/react-native-web3js'
import { appStyles, colors } from '@/constants/app-styles'
import { SOL_MINT, STABLES, usdcFor } from '@/constants/app-config'
import { useNetwork } from '@/features/network/use-network'
import { useKasa } from '@/lib/store'
import { useRates } from '@/lib/use-rates'
import { fetchPrices } from '@/lib/api'
import { getBalances } from '@/lib/solana'
import { buildSwapTx, quoteSwap } from '@/lib/jupiter'
import { num, pct, usd } from '@/lib/format'
import { COUNTRIES } from '@/shared/countries'
import { netByMethod } from '@/shared/pricing'
import { shortAddress } from '@/shared/address'
import { RateBanner } from '@/components/rate-banner'
import { Btn, Card, CoinGeckoAttribution, Field, Notice, Segmented, Stat } from '@/components/ui'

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

  const bal = useQuery({
    queryKey: ['balances', selectedNetwork.id, account?.publicKey.toBase58()],
    queryFn: () => getBalances(connection, account!.publicKey),
    enabled: !!account,
    refetchInterval: 30_000,
  })
  const volatile = (bal.data?.tokens ?? []).filter((t) => !stableMints.has(t.mint))
  const prices = useQuery({
    queryKey: ['prices', volatile.map((t) => t.mint).join(',')],
    queryFn: () => fetchPrices(volatile.map((t) => t.mint)),
    enabled: isMainnet && volatile.length > 0,
  })
  const usdcBalance = bal.data?.tokens.find((t) => t.mint === usdc.mint)?.amount ?? 0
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

  return (
    <ScrollView style={appStyles.screen} contentContainerStyle={appStyles.scroll}>
      <RateBanner ownerView />

      <Card>
        <Text style={appStyles.h2}>Tu margen protegido</Text>
        <View style={appStyles.row}>
          <Stat label="Pérdida evitada hoy" value={usd(avoidedToday)} />
          <Stat label="Desde que usas Kasa" value={usd(avoidedAll)} />
        </View>
        <Text style={appStyles.muted}>
          Lo que habrías perdido si esas ventas se cobraban en {country.currency} a tasa oficial y reponías a tasa de mercado.
        </Text>
        {incurredAll > 0 ? <Notice tone="warn">Perdido por cobros en moneda local: {usd(incurredAll)}</Notice> : null}
      </Card>

      <Card>
        <Text style={appStyles.h2}>Cierre de caja de hoy</Text>
        <Text style={appStyles.text}>
          {todaySales.length} ventas · {usd(todaySales.reduce((s, x) => s + x.totalUsd, 0))}
        </Text>
        {Object.entries(byMethod).map(([m, v]) => (
          <Text key={m} style={appStyles.muted}>
            {{ usdc: 'USDC', token: 'Otros tokens', cash_usd: 'Efectivo USD', local: country.currency }[m] ?? m}: {usd(v)}
          </Text>
        ))}
      </Card>

      <Card>
        <Text style={appStyles.h2}>Wallet</Text>
        {account ? (
          <>
            <Text style={appStyles.text}>{shortAddress(account.publicKey.toBase58(), 6)}</Text>
            <View style={appStyles.row}>
              <Stat label="USDC" value={usd(usdcBalance)} sub={`Libre: ${usd(freeUsdc)}`} />
              <Stat label="SOL" value={bal.data ? bal.data.sol.toFixed(4) : '—'} sub={selectedNetwork.label} />
            </View>
            <Btn title="Desconectar" tone="ghost" onPress={disconnect} />
          </>
        ) : (
          <Btn title="Conectar wallet (Seed Vault / MWA)" onPress={async () => { await connect() }} />
        )}
        <Segmented
          value={selectedNetwork.id}
          onChange={(v) => setSelectedNetwork(networks.find((n) => n.id === v)!)}
          options={networks.map((n) => ({ value: n.id, label: n.label }))}
        />
        {!isMainnet ? <Text style={appStyles.muted}>Devnet: dinero de prueba. Proteger e Invertir requieren Mainnet.</Text> : null}
      </Card>

      <Card>
        <Text style={appStyles.h2}>Proteger</Text>
        <Text style={appStyles.muted}>Convierte a USDC los tokens volátiles que recibiste como pago.</Text>
        {volatile.length === 0 ? <Text style={appStyles.muted}>No tienes tokens volátiles.</Text> : null}
        {volatile.slice(0, 8).map((t) => {
          const price = prices.data?.[t.mint]
          return (
            <View key={t.mint} style={appStyles.between}>
              <View style={{ flex: 1 }}>
                <Text style={appStyles.text}>{shortAddress(t.mint)}</Text>
                <Text style={appStyles.muted}>
                  {t.amount} {price ? `· ≈ ${usd(t.amount * price)}` : ''}
                </Text>
              </View>
              <Btn
                title="A USDC"
                tone="ghost"
                onPress={() => swap(t.mint, usdc.mint, BigInt(Math.floor(t.amount * 10 ** t.decimals)), 'Proteger en USDC')}
              />
            </View>
          )
        })}
        {volatile.length > 0 ? <CoinGeckoAttribution /> : null}
      </Card>

      <Card>
        <Text style={appStyles.h2}>Invertir (con límite)</Text>
        <Text style={appStyles.muted}>
          Kasa solo permite mover hasta el {pct(INVEST_CAP, 0)} de tu USDC libre (fuera del fondo de reposición): máx.{' '}
          {usd(freeUsdc * INVEST_CAP)}. No es asesoría financiera.
        </Text>
        <Field label="Monto USDC a SOL" value={investAmt} onChangeText={setInvestAmt} keyboardType="decimal-pad" />
        <Btn
          title="Comprar SOL"
          tone="ghost"
          disabled={num(investAmt) <= 0 || num(investAmt) > freeUsdc * INVEST_CAP}
          onPress={() => swap(usdc.mint, SOL_MINT, BigInt(Math.floor(num(investAmt) * 1e6)), 'Comprar SOL')}
        />
      </Card>

      <Card>
        <Text style={appStyles.h2}>Salir a {country.currency}</Text>
        <Text style={appStyles.muted}>
          Kasa no custodia ni cambia dinero. Para pasar USDC a {country.currency} usa un servicio P2P o de remesas:
        </Text>
        <Btn title="P2P.me" tone="ghost" onPress={() => Linking.openURL('https://p2p.me')} />
        <Btn title="MoneyGram (USDC a efectivo)" tone="ghost" onPress={() => Linking.openURL('https://www.moneygram.com/')} />
        {rates?.market ? (
          <Text style={appStyles.muted}>
            Referencia de mercado: {rates.market.rate.toFixed(2)} {country.currency}/USD ({rates.market.source}). Compara antes de vender.
          </Text>
        ) : null}
      </Card>

      <Card>
        <Text style={appStyles.h2}>Mi negocio</Text>
        <Field label="Nombre" value={settings.storeName} onChangeText={(v) => kasa.updateSettings({ storeName: v })} />
        <Text style={appStyles.label}>País</Text>
        <Segmented
          value={settings.country}
          onChange={(v) => kasa.updateSettings({ country: v })}
          options={COUNTRIES.map((c) => ({ value: c.code, label: `${c.flag} ${c.code}` }))}
        />
        <Text style={appStyles.muted}>
          Brecha &gt; 5% activa el modo dos tasas. Al cliente siempre se le muestra la tasa oficial.
        </Text>
        <Btn
          title="Borrar datos locales"
          tone="ghost"
          onPress={() =>
            Alert.alert('Borrar todo', 'Se borran productos, ventas y proveedores de este teléfono.', [
              { text: 'Cancelar', style: 'cancel' },
              { text: 'Borrar', style: 'destructive', onPress: kasa.resetAll },
            ])
          }
        />
        <Text style={[appStyles.muted, { color: colors.muted }]}>Fuente de tasas: {rates?.via === 'api' ? 'Kasa API' : 'pública (sin backend)'}</Text>
      </Card>
    </ScrollView>
  )
}
