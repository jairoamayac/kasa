import { Pressable, Text, View } from 'react-native'
import { router } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { appStyles, colors, F, PASTELS } from '@/constants/app-styles'
import { useKasa } from '@/lib/store'
import { shortDate, usd } from '@/lib/format'
import { detectNetwork, NETWORK_LABEL, shortAddress } from '@/shared/address'
import { getRoute } from '@/shared/crosschain'
import { Avatar, Body, Btn, Card, Eyebrow, GlassTile, Hero, Num, Pill, Row, SectionHeader, Stat, TabScreen } from '@/components/ui'
import { t } from '@/shared/i18n'

export default function SuppliersScreen() {
  const { suppliers, supplierPayments } = useKasa()
  const paid = supplierPayments.filter((p) => p.kind === 'order').reduce((s, p) => s + p.amountUsd, 0)
  const nets = new Set(suppliers.map((s) => getRoute(s.payoutRoute)?.label.split(' · ')[1] ?? 'Solana'))

  return (
    <TabScreen title={t('Pagar', 'Pay')} subtitle={t('proveedores sin bancos', 'suppliers, no banks')}>
      <Hero art="shield" artSize={108}>
        <Eyebrow>{t('Pagado a proveedores', 'Paid to suppliers')}</Eyebrow>
        <Num size={50}>{usd(paid)}</Num>
        <Body muted>
          {t('Pagas en USDC desde Solana. Tu proveedor recibe en su red: Solana, Tron, BSC, Polygon, Base o Ethereum.', 'You pay in USDC from Solana. Your supplier receives on their network: Solana, Tron, BSC, Polygon, Base or Ethereum.')}
        </Body>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <GlassTile>
            <Stat label={t('Proveedores', 'Suppliers')} value={String(suppliers.length)} sub={t('{n} verificados', '{n} verified', { n: suppliers.filter((s) => s.verified).length })} size={20} />
          </GlassTile>
          <GlassTile>
            <Stat label={t('Redes', 'Networks')} value={String(nets.size || 0)} sub={[...nets].slice(0, 2).join(', ') || '—'} size={20} />
          </GlassTile>
        </View>
        <Btn title={t('Agregar proveedor', 'Add supplier')} tone="primary" icon="person-add" arrow onPress={() => router.push('/proveedor')} />
      </Hero>

      {suppliers.length === 0 ? (
        <Card tint={colors.mintSoft}>
          <Text style={appStyles.h2}>{t('Cómo funciona', 'How it works')}</Text>
          {[
            t('Guarda la wallet de tu proveedor una sola vez.', "Save your supplier's wallet once."),
            t('Verifícala con un pago de prueba de $1.', 'Verify it with a $1 test payment.'),
            t(
              'Paga el pedido con tu huella. Kasa te alerta de direcciones parecidas (estafa de envenenamiento).',
              'Pay the order with your fingerprint. Kasa warns you about look-alike addresses (address poisoning).',
            ),
          ].map((step, i) => (
            <View key={i} style={[appStyles.row, { alignItems: 'flex-start' }]}>
              <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ color: '#FFF', fontFamily: F.xb, fontSize: 12 }}>{i + 1}</Text>
              </View>
              <Text style={[appStyles.text, { flex: 1 }]}>{step}</Text>
            </View>
          ))}
        </Card>
      ) : (
        <SectionHeader title={t('Tus proveedores', 'Your suppliers')} />
      )}

      {suppliers.map((s, i) => {
        const r = getRoute(s.payoutRoute)
        return (
          <Pressable key={s.id} onPress={() => router.push({ pathname: '/pagar', params: { id: s.id } })}>
            {({ pressed }) => (
              <Card style={{ transform: [{ scale: pressed ? 0.98 : 1 }] }}>
                <View style={appStyles.row}>
                  <Avatar text={s.name} bg={PASTELS[(i + 2) % PASTELS.length]} size={46} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={appStyles.h2} numberOfLines={1}>
                      {s.name}
                    </Text>
                    <Text style={appStyles.muted} numberOfLines={1}>
                      {s.country} · {shortAddress(s.address, 5)}
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={20} color={colors.ink3} />
                </View>
                <View style={[appStyles.row, { flexWrap: 'wrap', gap: 6 }]}>
                  <Pill icon={s.verified ? 'shield-checkmark' : 'alert-circle'} text={s.verified ? t('Verificado', 'Verified') : t('Sin verificar', 'Unverified')} tone={s.verified ? 'success' : 'warn'} />
                  <Pill icon="git-network-outline" text={r ? r.label : `USDC · ${NETWORK_LABEL[detectNetwork(s.address)]}`} tone="brand" />
                  {s.lastPaidAt ? <Pill text={t('Último pago {d}', 'Last paid {d}', { d: shortDate(s.lastPaidAt) })} tone="ink" /> : null}
                </View>
              </Card>
            )}
          </Pressable>
        )
      })}

      {supplierPayments.length > 0 ? (
        <>
          <SectionHeader title={t('Pagos recientes', 'Recent payments')} />
          <Card style={{ paddingVertical: 6 }}>
            {supplierPayments.slice(0, 10).map((p, i, arr) => (
              <Row
                key={p.id}
                last={i === arr.length - 1}
                left={<Avatar icon={p.kind === 'test' ? 'flask-outline' : 'cube-outline'} bg={p.kind === 'test' ? colors.sky : colors.peach} size={38} />}
                title={suppliers.find((s) => s.id === p.supplierId)?.name ?? '—'}
                sub={`${p.kind === 'test' ? t('Prueba', 'Test') : t('Pedido', 'Order')} · ${shortDate(p.ts)}${p.status ? ` · ${p.status}` : ''}`}
                right={<Text style={{ fontFamily: F.b, fontSize: 16, color: colors.ink }}>−{usd(p.amountUsd)}</Text>}
              />
            ))}
          </Card>
        </>
      ) : null}
    </TabScreen>
  )
}
