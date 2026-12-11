import { Pressable, ScrollView, Text, View } from 'react-native'
import { router } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { appStyles, colors } from '@/constants/app-styles'
import { useKasa } from '@/lib/store'
import { shortDate, usd } from '@/lib/format'
import { shortAddress } from '@/shared/address'
import { Btn, Card, Notice, Pill } from '@/components/ui'

export default function SuppliersScreen() {
  const { suppliers, supplierPayments } = useKasa()
  return (
    <ScrollView style={appStyles.screen} contentContainerStyle={appStyles.scroll}>
      <Btn
        title="Agregar proveedor"
        icon={<Ionicons name="person-add-outline" size={20} color="#FFF" />}
        onPress={() => router.push('/proveedor')}
      />
      {suppliers.length === 0 ? (
        <Notice tone="brand">
          Guarda la wallet de tu proveedor una vez, verifícala con un pago de prueba de $1 y págale en USDC sin pasar por bancos.
          Kasa detecta la red y te alerta de direcciones parecidas (estafa de envenenamiento).
        </Notice>
      ) : null}
      {suppliers.map((s) => (
        <Pressable key={s.id} onPress={() => router.push({ pathname: '/pagar', params: { id: s.id } })}>
          <Card>
            <View style={appStyles.between}>
              <Text style={appStyles.h2}>{s.name}</Text>
              <Pill text={s.verified ? 'Verificado' : 'Sin verificar'} tone={s.verified ? 'success' : 'warn'} />
            </View>
            <Text style={appStyles.muted}>
              {s.country} · {shortAddress(s.address, 6)}
            </Text>
            {s.lastPaidAt ? <Text style={appStyles.muted}>Último pago: {shortDate(s.lastPaidAt)}</Text> : null}
          </Card>
        </Pressable>
      ))}
      {supplierPayments.length > 0 ? (
        <Card>
          <Text style={appStyles.h2}>Pagos recientes</Text>
          {supplierPayments.slice(0, 10).map((p) => (
            <View key={p.id} style={appStyles.between}>
              <Text style={appStyles.text}>
                {suppliers.find((s) => s.id === p.supplierId)?.name ?? '—'} · {p.kind === 'test' ? 'prueba' : 'pedido'}
              </Text>
              <Text style={[appStyles.text, { color: colors.brand, fontWeight: '700' }]}>{usd(p.amountUsd)}</Text>
            </View>
          ))}
        </Card>
      ) : null}
    </ScrollView>
  )
}
