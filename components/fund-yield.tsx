import { useMemo } from 'react'
import { Text, View } from 'react-native'
import { useQuery } from '@tanstack/react-query'
import { useMobileWallet } from '@wallet-ui/react-native-web3js'
import { appStyles, colors, F } from '@/constants/app-styles'
import { STABLES } from '@/constants/app-config'
import { useNetwork } from '@/features/network/use-network'
import { useKasa } from '@/lib/store'
import { getBalances } from '@/lib/solana'
import { buildEarnDeposit, buildEarnWithdraw, fetchPositions, fetchVaults } from '@/lib/earn'
import { usd } from '@/lib/format'
import { planFundYield } from '@/shared/yield'
import { Art, Btn, Card, Field, Notice, Pill } from '@/components/ui'

/**
 * "Fondo que rinde": the restock fund earns lending yield until the supplier is paid,
 * with a liquid buffer and liquidity checks. Mainnet only (Jupiter Lend).
 */
export function FundYield() {
  const { fundUsd, settings, updateSettings } = useKasa()
  const { account, connect, connection, signAndSendTransactions } = useMobileWallet()
  const { selectedNetwork } = useNetwork()
  const isMainnet = selectedNetwork.id === 'solana:mainnet'
  const owner = account?.publicKey.toBase58()

  const vaults = useQuery({ queryKey: ['vaults'], queryFn: fetchVaults, staleTime: 5 * 60_000 })
  const positions = useQuery({
    queryKey: ['earn-positions', owner],
    queryFn: () => fetchPositions(owner!),
    enabled: !!owner && isMainnet,
    refetchInterval: 60_000,
  })
  const balances = useQuery({
    queryKey: ['balances', selectedNetwork.id, owner],
    queryFn: () => getBalances(connection, account!.publicKey),
    enabled: !!owner,
  })

  const stables = STABLES['solana:mainnet']
  const walletStables = Object.fromEntries(
    stables.map((s) => [s.mint, balances.data?.tokens.find((t) => t.mint === s.mint)?.amount ?? 0]),
  )
  const depositedByMint = Object.fromEntries((positions.data ?? []).map((p) => [p.assetMint, p.underlyingUi]))
  const deposited = Object.values(depositedByMint).reduce((s, v) => s + v, 0)

  const plan = useMemo(
    () =>
      planFundYield({
        fundUsd,
        walletStables,
        depositedByMint,
        liquidBufferPct: settings.liquidBufferPct,
        daysToOrder: settings.daysToOrder,
        vaults: vaults.data ?? [],
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [fundUsd, JSON.stringify(walletStables), JSON.stringify(depositedByMint), settings.liquidBufferPct, settings.daysToOrder, vaults.data],
  )

  async function signAll(build: (signer: string) => Promise<import('@solana/web3.js').VersionedTransaction[]>) {
    if (!isMainnet) throw new Error('El rendimiento usa Jupiter Lend y solo funciona en Mainnet. Cambia la red en Mi plata.')
    const acc = account ?? (await connect())
    const txs = await build(acc.publicKey.toBase58())
    if (!txs.length) return
    const { context } = await connection.getLatestBlockhashAndContext()
    await signAndSendTransactions(txs, context.slot)
    await new Promise((r) => setTimeout(r, 2500))
    await Promise.all([positions.refetch(), balances.refetch()])
  }

  const deploy = () => signAll((signer) => Promise.all(plan.moves.map((m) => buildEarnDeposit(m.vault.assetMint, signer, m.depositUi))))
  const withdrawAll = () =>
    signAll((signer) => Promise.all((positions.data ?? []).map((p) => buildEarnWithdraw(p.assetMint, signer, Math.floor(p.underlyingUi * 1e6) / 1e6))))

  // Vaults Kasa can actually use come first, then the market comparison.
  const best = (vaults.data ?? []).slice().sort((a, b) => Number(b.executable) - Number(a.executable) || b.apyPct - a.apyPct)
  const top = best.find((v) => v.executable)

  return (
    <Card>
      <View style={appStyles.row}>
        <Art name="piggy" size={58} />
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={appStyles.h2}>Fondo que rinde</Text>
          <Pill text={deposited > 0 ? `${usd(deposited)} rindiendo` : top ? `Hasta ${top.apyPct.toFixed(2)}% al año` : 'Sin rendir'} tone={deposited > 0 ? 'success' : 'sun'} />
        </View>
      </View>
      <Text style={appStyles.muted}>
        Mientras llega la fecha del pedido, la plata apartada gana intereses prestando stablecoins. Kasa deja un colchón líquido y
        retira sola lo necesario cuando pagas al proveedor.
      </Text>

      <View style={[appStyles.row, { alignItems: 'flex-start' }]}>
        <Field
          label="Días hasta pagar"
          value={String(settings.daysToOrder)}
          onChangeText={(v) => updateSettings({ daysToOrder: Math.max(0, Math.min(365, Number(v) || 0)) })}
          keyboardType="number-pad"
        />
        <Field
          label="Colchón líquido %"
          value={String(settings.liquidBufferPct)}
          onChangeText={(v) => updateSettings({ liquidBufferPct: Math.max(0, Math.min(100, Number(v) || 0)) })}
          keyboardType="number-pad"
        />
      </View>

      <Text style={[appStyles.eyebrow, { marginTop: 4 }]}>Rendimientos en vivo · USDC / USDT en Solana</Text>
      {vaults.isLoading ? <Text style={appStyles.muted}>Cargando…</Text> : null}
      <View style={{ gap: 6 }}>
        {best.slice(0, 6).map((v) => (
          <View
            key={v.id}
            style={[
              appStyles.row,
              {
                padding: 12,
                borderRadius: 16,
                backgroundColor: v.executable ? colors.mintSoft : colors.paper,
              },
            ]}
          >
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: F.b, fontSize: 14, color: colors.ink }} numberOfLines={1}>
                {v.protocol} {v.symbol}
              </Text>
              <Text style={appStyles.muted} numberOfLines={1}>
                {v.executable ? 'Depositas desde Kasa' : v.note ?? 'Solo comparación'}
              </Text>
            </View>
            <Text style={{ fontFamily: F.b, fontSize: 18, letterSpacing: -0.5, color: colors.ink }}>{v.apyPct.toFixed(2)}%</Text>
          </View>
        ))}
      </View>
      <Text style={appStyles.muted}>Fuentes: Jupiter Lend (depósitos) y DefiLlama (comparación, APY base sin incentivos).</Text>

      {!isMainnet ? (
        <Notice tone="brand">Para poner el fondo a rendir cambia a Mainnet en Mi plata. En Devnet no existen estos mercados.</Notice>
      ) : !account ? (
        <Btn title="Conectar wallet" icon="wallet-outline" onPress={async () => { await connect() }} />
      ) : (
        <>
          {plan.moves.map((m) => (
            <Text key={m.vault.id} style={appStyles.text}>
              → {usd(m.depositUi)} {m.vault.symbol} a {m.vault.protocol} ({m.vault.apyPct.toFixed(2)}%)
            </Text>
          ))}
          {plan.moves.length > 0 ? (
            <Notice tone="success" title={`+${usd(plan.expectedEarnUsd)} estimados`}>
              Ganancia en {settings.daysToOrder} días con la tasa de hoy.
            </Notice>
          ) : null}
          {plan.warnings.map((w, i) => (
            <Notice key={i} tone="warn">
              {w}
            </Notice>
          ))}
          <Btn title="Poner a rendir" tone="primary" arrow disabled={plan.moves.length === 0} onPress={deploy} />
          {deposited > 0 ? <Btn title="Retirar todo a la wallet" tone="ghost" onPress={withdrawAll} /> : null}
          <Text style={appStyles.muted}>
            Las tasas cambian y prestar tiene riesgo de protocolo. Kasa no custodia: firmas cada movimiento en tu wallet. No es asesoría
            financiera.
          </Text>
        </>
      )}
    </Card>
  )
}
