import { useState } from 'react'
import { Text, View } from 'react-native'
import { useMobileWallet } from '@wallet-ui/react-native-web3js'
import { appStyles, colors } from '@/constants/app-styles'
import { useNetwork } from '@/features/network/use-network'
import { fundLabel, useKasa } from '@/lib/store'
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
import { t } from '@/shared/i18n'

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
    <TabScreen title={t('Reponer', 'Restock')} subtitle={t('fondo para el próximo pedido', 'fund for the next order')}>
      <Hero art="coins" artSize={112}>
        <Eyebrow>{t('Apartado', 'Set aside')} · {fundLabel(settings)}</Eyebrow>
        <Num size={54}>{usd(fundUsd)}</Num>
        <View style={{ gap: 8 }}>
          <ProgressBar value={progress} />
          <Body muted>
            {t('{p} de la meta de {goal} · cada venta aparta el {r}% del costo', '{p} of the {goal} goal · each sale sets aside {r}% of cost', { p: pct(progress, 0), goal: usd(settings.fundGoalUsd, 0), r: settings.reservePct })}
          </Body>
        </View>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <GlassTile>
            <Stat label={t('USDC en wallet', 'USDC in wallet')} value={account ? usd(usdcBalance) : '—'} sub={account ? selectedNetwork.label : t('Sin conectar', 'Not connected')} size={18} />
          </GlassTile>
          <GlassTile>
            <Stat label={t('Rindiendo', 'Earning')} value={usd(inYield)} sub="Jupiter Lend" size={18} />
          </GlassTile>
        </View>
      </Hero>

      {uncovered ? (
        <Notice tone="warn" title={t('Tu fondo no está todo en USDC', 'Your fund is not all in USDC')}>
          {t(
            'El fondo es {fund} pero en USDC (wallet + rendimiento) tienes {usdc}. Si cobraste en efectivo o en moneda local, pasa esa parte a USDC para protegerla; si la gastaste, repón antes de que llegue la factura.',
            'The fund is {fund} but you hold {usdc} in USDC (wallet + yield). If you were paid in cash or local currency, move that part to USDC to protect it; if you spent it, top it up before the invoice is due.',
            { fund: usd(fundUsd), usdc: usd(usdcBalance + inYield) },
          )}
        </Notice>
      ) : null}

      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Card tint={colors.butter} style={{ flex: 1 }}>
          <Stat label={t('Apartado 30 días', 'Set aside, 30 days')} value={usd(reserved30)} sub={`${last30.length} ${last30.length === 1 ? t('venta', 'sale') : t('ventas', 'sales')}`} size={22} />
        </Card>
        <Card tint={pegAlert ? colors.badSoft : colors.mintSoft} style={{ flex: 1 }}>
          <Stat label={t('Precio de USDC', 'USDC price')} value={peg ? `$${peg.usd.toFixed(4)}` : '—'} sub={pegAlert ? t('Alerta de paridad', 'Peg alert') : t('Paridad estable', 'Stable peg')} size={22} />
        </Card>
      </View>
      {pegAlert ? <Notice tone="danger">{t('USDC se separó más de 1% del dólar. Considera no recibir más hasta que se estabilice.', 'USDC moved more than 1% away from the dollar. Consider not accepting more until it settles.')}</Notice> : null}
      <View style={{ paddingHorizontal: 4, gap: 4 }}>
        <Text style={appStyles.muted}>USDT: {rates?.pegs.usdt ? `$${rates.pegs.usdt.usd.toFixed(4)}` : '—'} · USDC 24h: {peg?.change24h?.toFixed(2) ?? '—'}%</Text>
        <CoinGeckoAttribution />
      </View>

      <FundYield />

      <SectionHeader title={t('Configurar fondo', 'Fund settings')} />
      <Card>
        <Field label={t('Para qué es', 'What it is for')} placeholder={t('Próximo pedido', 'Next order')} value={settings.fundLabel} onChangeText={(v) => updateSettings({ fundLabel: v })} />
        <View style={[appStyles.row, { alignItems: 'flex-start' }]}>
          <Field
            label={t('Meta (USD)', 'Goal (USD)')}
            value={String(settings.fundGoalUsd)}
            onChangeText={(v) => updateSettings({ fundGoalUsd: Number(v) || 0 })}
            keyboardType="decimal-pad"
          />
          <Field
            label={t('% del costo a apartar', '% of cost to set aside')}
            value={String(settings.reservePct)}
            onChangeText={(v) => updateSettings({ reservePct: Math.min(200, Number(v) || 0) })}
            keyboardType="decimal-pad"
            hint={t('100% = repones lo vendido', '100% = you restock what you sold')}
          />
        </View>
        <Pill icon="lock-closed" text={t('Kasa no custodia: el fondo vive en tu wallet', 'Non-custodial: the fund lives in your wallet')} tone="brand" />
      </Card>
    </TabScreen>
  )
}
