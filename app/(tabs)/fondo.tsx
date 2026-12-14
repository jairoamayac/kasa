import { useState } from 'react'
import { Text, View } from 'react-native'
import { useMobileWallet } from '@wallet-ui/react-native-web3js'
import { appStyles, colors } from '@/constants/app-styles'
import { useNetwork } from '@/features/network/use-network'
import { useKasa } from '@/lib/store'
import { useRates } from '@/lib/use-rates'
import { useEarnPositions, useWalletBalances } from '@/features/wallet/use-wallet-data'
import { pct, usd } from '@/lib/format'
import {
  Body,
  Card,
  CoinGeckoAttribution,
  Eyebrow,
  Field,
  GlassTile,
  Hero,
  Notice,
  Num,
  Pill,
  ProgressBar,
  SectionHeader,
  Stat,
  TabScreen,
} from '@/components/ui'
import { FundYield } from '@/components/fund-yield'

export default function FundScreen() {
  const { fundUsd, settings, updateSettings, sales } = useKasa()
  const { rates } = useRates()
  const { account } = useMobileWallet()
  const { selectedNetwork } = useNetwork()
  const { usdcBalance } = useWalletBalances()
  const { total: inYield } = useEarnPositions()
  const progress = settings.fundGoalUsd > 0 ? Math.min(1, fundUsd / settings.fundGoalUsd) : 0
  const [openedAt] = useState(() => Date.now()) // clock read once, keeps render pure
  const uncovered = account && fundUsd > usdcBalance + inYield + 0.01
  const peg = rates?.pegs.usdc
  const pegAlert = peg && Math.abs(peg.usd - 1) > 0.01

  const last30 = sales.filter((s) => s.ts > openedAt - 30 * 86400_000)
  const reserved30 = last30.reduce((s, x) => s + x.reserveUsd, 0)

  return (
    <TabScreen title="Reponer" subtitle="fondo para el próximo pedido">
      <Hero art="coins" artSize={112}>
        <Eyebrow>Apartado · {settings.fundLabel}</Eyebrow>
        <Num size={54}>{usd(fundUsd)}</Num>
        <View style={{ gap: 8 }}>
          <ProgressBar value={progress} />
          <Body muted>
            {pct(progress, 0)} de la meta de {usd(settings.fundGoalUsd, 0)} · cada venta aparta el {settings.reservePct}% del costo
          </Body>
        </View>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <GlassTile>
            <Stat label="USDC en wallet" value={account ? usd(usdcBalance) : '—'} sub={account ? selectedNetwork.label : 'Sin conectar'} size={18} />
          </GlassTile>
          <GlassTile>
            <Stat label="Rindiendo" value={usd(inYield)} sub="Jupiter Lend" size={18} />
          </GlassTile>
        </View>
      </Hero>

      {uncovered ? (
        <Notice tone="warn" title="Tu fondo no está todo en USDC">
          El fondo es {usd(fundUsd)} pero en USDC (wallet + rendimiento) tienes {usd(usdcBalance + inYield)}. Si cobraste en efectivo o en
          moneda local, pasa esa parte a USDC para protegerla; si la gastaste, repón antes de que llegue la factura.
        </Notice>
      ) : null}

      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Card tint={colors.butter} style={{ flex: 1 }}>
          <Stat label="Apartado 30 días" value={usd(reserved30)} sub={`${last30.length} ${last30.length === 1 ? 'venta' : 'ventas'}`} size={22} />
        </Card>
        <Card tint={pegAlert ? colors.badSoft : colors.mintSoft} style={{ flex: 1 }}>
          <Stat label="Precio de USDC" value={peg ? `$${peg.usd.toFixed(4)}` : '—'} sub={pegAlert ? 'Alerta de paridad' : 'Paridad estable'} size={22} />
        </Card>
      </View>
      {pegAlert ? <Notice tone="danger">USDC se separó más de 1% del dólar. Considera no recibir más hasta que se estabilice.</Notice> : null}
      <View style={{ paddingHorizontal: 4, gap: 4 }}>
        <Text style={appStyles.muted}>USDT: {rates?.pegs.usdt ? `$${rates.pegs.usdt.usd.toFixed(4)}` : '—'} · USDC 24h: {peg?.change24h?.toFixed(2) ?? '—'}%</Text>
        <CoinGeckoAttribution />
      </View>

      <FundYield />

      <SectionHeader title="Configurar fondo" />
      <Card>
        <Field label="Para qué es" value={settings.fundLabel} onChangeText={(v) => updateSettings({ fundLabel: v })} />
        <View style={[appStyles.row, { alignItems: 'flex-start' }]}>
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
            hint="100% = repones lo vendido"
          />
        </View>
        <Pill icon="lock-closed" text="Kasa no custodia: el fondo vive en tu wallet" tone="brand" />
      </Card>
    </TabScreen>
  )
}
