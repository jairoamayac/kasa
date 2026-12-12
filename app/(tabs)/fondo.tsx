import { ScrollView, Text, View } from 'react-native'
import { useQuery } from '@tanstack/react-query'
import { useMobileWallet } from '@wallet-ui/react-native-web3js'
import { appStyles, colors } from '@/constants/app-styles'
import { usdcFor } from '@/constants/app-config'
import { useNetwork } from '@/features/network/use-network'
import { useKasa } from '@/lib/store'
import { useRates } from '@/lib/use-rates'
import { getBalances } from '@/lib/solana'
import { fetchPositions } from '@/lib/earn'
import { pct, usd } from '@/lib/format'
import { Card, CoinGeckoAttribution, Field, Notice, Pill, Stat } from '@/components/ui'
import { FundYield } from '@/components/fund-yield'

export default function FundScreen() {
  const { fundUsd, settings, updateSettings, sales } = useKasa()
  const { rates } = useRates()
  const { account, connection } = useMobileWallet()
  const { selectedNetwork } = useNetwork()
  const usdc = usdcFor(selectedNetwork.id)

  const bal = useQuery({
    queryKey: ['balances', selectedNetwork.id, account?.publicKey.toBase58()],
    queryFn: () => getBalances(connection, account!.publicKey),
    enabled: !!account,
    refetchInterval: 30_000,
  })
  const usdcBalance = bal.data?.tokens.find((t) => t.mint === usdc.mint)?.amount ?? 0
  const positions = useQuery({
    queryKey: ['earn-positions', account?.publicKey.toBase58()],
    queryFn: () => fetchPositions(account!.publicKey.toBase58()),
    enabled: !!account && selectedNetwork.id === 'solana:mainnet',
  })
  const inYield = (positions.data ?? []).reduce((s, p) => s + p.underlyingUi, 0)
  const progress = settings.fundGoalUsd > 0 ? Math.min(1, fundUsd / settings.fundGoalUsd) : 0
  const uncovered = account && fundUsd > usdcBalance + inYield + 0.01
  const peg = rates?.pegs.usdc
  const pegAlert = peg && Math.abs(peg.usd - 1) > 0.01

  const last30 = sales.filter((s) => s.ts > Date.now() - 30 * 86400_000)
  const reserved30 = last30.reduce((s, x) => s + x.reserveUsd, 0)

  return (
    <ScrollView style={appStyles.screen} contentContainerStyle={appStyles.scroll}>
      <Card>
        <Text style={appStyles.muted}>Apartado para: {settings.fundLabel}</Text>
        <Text style={appStyles.big}>{usd(fundUsd)}</Text>
        <View style={{ height: 12, backgroundColor: colors.line, borderRadius: 999, overflow: 'hidden' }}>
          <View style={{ width: `${progress * 100}%`, height: '100%', backgroundColor: colors.brand }} />
        </View>
        <Text style={appStyles.muted}>
          {pct(progress, 0)} de la meta de {usd(settings.fundGoalUsd, 0)}
        </Text>
        <Text style={appStyles.text}>
          Cada venta aparta automáticamente el {settings.reservePct}% del costo de lo vendido para volver a importar.
        </Text>
      </Card>

      <Card>
        <View style={appStyles.row}>
          <Stat label="USDC en tu wallet" value={account ? usd(usdcBalance) : '—'} sub={account ? selectedNetwork.label : 'Conecta en Mi plata'} />
          <Stat label="Apartado últimos 30 días" value={usd(reserved30)} sub={`${last30.length} ventas`} />
        </View>
        {uncovered ? (
          <Notice tone="warn">
            Tu fondo es {usd(fundUsd)} pero en USDC (wallet + rendimiento) tienes {usd(usdcBalance + inYield)}. Si cobraste en efectivo o
            en moneda local, pasa esa parte a USDC para protegerla; si la gastaste, repón antes de que llegue la factura.
          </Notice>
        ) : null}
      </Card>

      <FundYield />

      <Card>
        <View style={appStyles.between}>
          <Text style={appStyles.h2}>Salud del dólar digital</Text>
          {peg ? <Pill text={pegAlert ? 'Alerta' : 'Estable'} tone={pegAlert ? 'danger' : 'success'} /> : null}
        </View>
        <Text style={appStyles.text}>
          USDC: {peg ? `$${peg.usd.toFixed(4)}` : '—'} ({peg?.change24h?.toFixed(2) ?? '—'}% 24h) · USDT:{' '}
          {rates?.pegs.usdt ? `$${rates.pegs.usdt.usd.toFixed(4)}` : '—'}
        </Text>
        {pegAlert ? <Notice tone="danger">USDC se separó más de 1% del dólar. Considera no recibir más hasta que se estabilice.</Notice> : null}
        <CoinGeckoAttribution />
      </Card>

      <Card>
        <Text style={appStyles.h2}>Configurar fondo</Text>
        <Field label="Para qué es" value={settings.fundLabel} onChangeText={(v) => updateSettings({ fundLabel: v })} />
        <View style={appStyles.row}>
          <Field
            label="Meta (USD)"
            value={String(settings.fundGoalUsd)}
            onChangeText={(v) => updateSettings({ fundGoalUsd: Number(v) || 0 })}
            keyboardType="decimal-pad"
          />
          <Field
            label="% del costo a apartar"
            value={String(settings.reservePct)}
            onChangeText={(v) => updateSettings({ reservePct: Math.min(200, Number(v) || 0) })}
            keyboardType="decimal-pad"
            hint="100% = repones exactamente lo vendido"
          />
        </View>
      </Card>
    </ScrollView>
  )
}
