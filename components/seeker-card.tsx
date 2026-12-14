import { Linking, Text, View } from 'react-native'
import { useMobileWallet } from '@wallet-ui/react-native-web3js'
import { appStyles, colors, F } from '@/constants/app-styles'
import { useKasa } from '@/lib/store'
import { seekerChallenge, seekerVerify } from '@/lib/api'
import { useSkrName } from '@/features/wallet/use-wallet-data'
import { shortDate } from '@/lib/format'
import { Art, Body, Btn, Card, Pill } from '@/components/ui'

/**
 * Seeker ecosystem card: the store's Seeker ID (.skr) and a server-verified
 * "operates from a Seeker" badge (Sign-in-with-Solana + Seeker Genesis Token).
 */
export function SeekerCard() {
  const { settings, updateSettings } = useKasa()
  const { account, connect, signIn } = useMobileWallet()
  const owner = account?.publicKey.toBase58()
  const skr = useSkrName(owner)
  const badge = settings.seeker && settings.seeker.address === owner ? settings.seeker : undefined

  async function verify() {
    const acc = account ?? (await connect())
    const address = acc.publicKey.toBase58()
    // The server issues the whole SIWS payload (domain, nonce, expiry, mainnet chain); the wallet signs it.
    const { payload, token } = await seekerChallenge()
    const out = await signIn({ ...payload, address })
    const res = await seekerVerify({
      address,
      token,
      signature: Array.from(out.signature),
      signedMessage: Array.from(out.signedMessage),
    })
    if (!res.verified) throw new Error('Esta wallet no tiene un Seeker Genesis Token. Conecta la wallet de tu Seeker.')
    updateSettings({ seeker: { address, verifiedAt: Date.now(), devices: res.devices } })
  }

  return (
    <Card tint={badge ? colors.mintSoft : undefined}>
      <View style={appStyles.row}>
        <Art name={badge ? 'trophy' : 'lock'} size={56} />
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={appStyles.h2}>Tienda en Seeker</Text>
          {badge ? (
            <Pill icon="shield-checkmark" text={`Verificada · ${shortDate(badge.verifiedAt)}`} tone="success" />
          ) : (
            <Pill icon="phone-portrait-outline" text="Sin verificar" tone="ink" />
          )}
        </View>
      </View>
      <View style={[appStyles.row, { backgroundColor: badge ? 'rgba(255,255,255,0.7)' : colors.paper, borderRadius: 16, padding: 12 }]}>
        <Text style={[appStyles.eyebrow, { flex: 0 }]}>Seeker ID</Text>
        <Text style={{ flex: 1, textAlign: 'right', fontFamily: F.b, fontSize: 15, color: colors.ink }} numberOfLines={1}>
          {!owner ? 'Conecta tu wallet' : skr.isLoading ? 'Buscando…' : skr.isError ? 'No disponible ahora' : (skr.data ?? 'Sin nombre .skr principal')}
        </Text>
      </View>
      <Body muted>
        {badge
          ? 'Tu wallet de cobro tiene un Seeker Genesis Token: tus recibos muestran que la tienda opera desde un Seeker, con llaves en Seed Vault.'
          : 'Firma un mensaje (no mueve fondos) y Kasa comprueba en el servidor que tu wallet tiene el Seeker Genesis Token. Tus recibos mostrarán tu Seeker ID.'}
      </Body>
      {!badge ? <Btn title="Verificar mi Seeker" tone="ink" icon="finger-print" arrow onPress={verify} /> : null}
      {skr.isSuccess && !skr.data ? (
        <Text style={[appStyles.muted, { textDecorationLine: 'underline' }]} onPress={() => Linking.openURL('https://alldomains.id')}>
          ¿Sin .skr? Tu Seeker trae uno; también puedes registrarlo en AllDomains ↗
        </Text>
      ) : null}
    </Card>
  )
}
