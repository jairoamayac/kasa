import { useMemo } from 'react'
import { Text, View } from 'react-native'
import { useQuery } from '@tanstack/react-query'
import { useMobileWallet } from '@wallet-ui/react-native-web3js'
import { appStyles, colors, F } from '@/constants/app-styles'
import { STABLES } from '@/constants/app-config'
import { useNetwork } from '@/features/network/use-network'
import { useKasa } from '@/lib/store'
import { buildEarnDeposit, buildEarnWithdraw, fetchVaults } from '@/lib/earn'
import { useEarnPositions, useWalletBalances } from '@/features/wallet/use-wallet-data'
import { usd } from '@/lib/format'
import { planFundYield } from '@/shared/yield'
import { Art, Btn, Card, Field, Notice, Pill } from '@/components/ui'
import { t } from '@/shared/i18n'

/**
 * "Fondo que rinde": the restock fund earns lending yield until the supplier is paid,
 * with a liquid buffer and liquidity checks. Mainnet only (Jupiter Lend).
 */
export function FundYield() {
  const { fundUsd, settings, updateSettings } = useKasa()
  const { account, connect, connection, signAndSendTransactions } = useMobileWallet()
  const { selectedNetwork } = useNetwork()
  const isMainnet = selectedNetwork.id === 'solana:mainnet'

  const vaults = useQuery({ queryKey: ['vaults'], queryFn: fetchVaults, staleTime: 5 * 60_000 })
  const positions = useEarnPositions()
  const balances = useWalletBalances()

  const stables = STABLES['solana:mainnet']
  const walletStables = Object.fromEntries(
    stables.map((s) => [s.mint, balances.data?.tokens.find((t) => t.mint === s.mint)?.amount ?? 0]),
  )
  const depositedByMint = Object.fromEntries((positions.data ?? []).map((p) => [p.assetMint, p.underlyingUi]))
  const deposited = Object.values(depositedByMint).reduce((s, v) => s + v, 0)

  const walletKey = JSON.stringify(walletStables)
  const depositedKey = JSON.stringify(depositedByMint)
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
    [fundUsd, walletKey, depositedKey, settings.liquidBufferPct, settings.daysToOrder, vaults.data],
  )

  async function signAll(build: (signer: string) => Promise<import('@solana/web3.js').VersionedTransaction[]>) {
    if (!isMainnet) throw new Error(t('El rendimiento usa Jupiter Lend y solo funciona en Mainnet. Cambia la red en Mi plata.', 'Yield uses Jupiter Lend and only works on Mainnet. Switch the network in Money.'))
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
          <Text style={appStyles.h2}>{t('Fondo que rinde', 'Yielding fund')}</Text>
          <Pill text={
              deposited > 0
                ? t('{n} rindiendo', '{n} earning', { n: usd(deposited) })
                : top
                  ? t('Hasta {p}% al año', 'Up to {p}% a year', { p: top.apyPct.toFixed(2) })
                  : t('Sin rendir', 'Not earning')
            } tone={deposited > 0 ? 'success' : 'sun'} />
        </View>
      </View>
      <Text style={appStyles.muted}>
        {t(
          'Mientras llega la fecha del pedido, la plata apartada gana intereses prestando stablecoins. Kasa deja un colchón líquido y retira sola lo necesario cuando pagas al proveedor.',
          'Until the order is due, the money set aside earns interest lending stablecoins. Kasa keeps a liquid buffer and withdraws what it needs when you pay the supplier.',
        )}
      </Text>

      <View style={[appStyles.row, { alignItems: 'flex-start' }]}>
        <Field
          label={t('Días hasta pagar', 'Days until payment')}
          value={String(settings.daysToOrder)}
          onChangeText={(v) => updateSettings({ daysToOrder: Math.max(0, Math.min(365, Number(v) || 0)) })}
          keyboardType="number-pad"
        />
        <Field
          label={t('Colchón líquido %', 'Liquid buffer %')}
          value={String(settings.liquidBufferPct)}
          onChangeText={(v) => updateSettings({ liquidBufferPct: Math.max(0, Math.min(100, Number(v) || 0)) })}
          keyboardType="number-pad"
        />
      </View>

      <Text style={[appStyles.eyebrow, { marginTop: 4 }]}>{t('Rendimientos en vivo · USDC / USDT en Solana', 'Live yields · USDC / USDT on Solana')}</Text>
      {vaults.isLoading ? <Text style={appStyles.muted}>{t('Cargando…', 'Loading…')}</Text> : null}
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
                {v.executable ? t('Depositas desde Kasa', 'Deposit from Kasa') : v.note ?? t('Solo comparación', 'Comparison only')}
              </Text>
            </View>
            <Text style={{ fontFamily: F.b, fontSize: 18, letterSpacing: -0.5, color: colors.ink }}>{v.apyPct.toFixed(2)}%</Text>
          </View>
        ))}
      </View>
      <Text style={appStyles.muted}>
        {t('Fuentes: Jupiter Lend (depósitos) y DefiLlama (comparación, APY base sin incentivos).', 'Sources: Jupiter Lend (deposits) and DefiLlama (comparison, base APY without incentives).')}
      </Text>

      {!isMainnet ? (
        <Notice tone="brand">
          {t('Para poner el fondo a rendir cambia a Mainnet en Mi plata. En Devnet no existen estos mercados.', 'To put the fund to work, switch to Mainnet in Money. These markets do not exist on Devnet.')}
        </Notice>
      ) : !account ? (
        <Btn title={t('Conectar wallet', 'Connect wallet')} icon="wallet-outline" onPress={async () => { await connect() }} />
      ) : (
        <>
          {plan.moves.map((m) => (
            <Text key={m.vault.id} style={appStyles.text}>
              → {usd(m.depositUi)} {m.vault.symbol} {t('a', 'to')} {m.vault.protocol} ({m.vault.apyPct.toFixed(2)}%)
            </Text>
          ))}
          {plan.moves.length > 0 ? (
            <Notice tone="success" title={t('+{n} estimados', '+{n} estimated', { n: usd(plan.expectedEarnUsd) })}>
              {t('Ganancia en {d} días con la tasa de hoy.', "Earnings over {d} days at today's rate.", { d: settings.daysToOrder })}
            </Notice>
          ) : null}
          {plan.warnings.map((w, i) => (
            <Notice key={i} tone="warn">
              {w}
            </Notice>
          ))}
          <Btn title={t('Poner a rendir', 'Put to work')} tone="primary" arrow disabled={plan.moves.length === 0} onPress={deploy} />
          {deposited > 0 ? <Btn title={t('Retirar todo a la wallet', 'Withdraw all to wallet')} tone="ghost" onPress={withdrawAll} /> : null}
          <Text style={appStyles.muted}>
            {t(
              'Las tasas cambian y prestar tiene riesgo de protocolo. Kasa no custodia: firmas cada movimiento en tu wallet. No es asesoría financiera.',
              'Rates change and lending carries protocol risk. Kasa is non-custodial: you sign every move in your wallet. Not financial advice.',
            )}
          </Text>
        </>
      )}
    </Card>
  )
}
