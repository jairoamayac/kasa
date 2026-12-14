import { Linking, Text, View } from 'react-native'
import { useMobileWallet } from '@wallet-ui/react-native-web3js'
import { appStyles, colors, F } from '@/constants/app-styles'
import { useKasa } from '@/lib/store'
import { seekerChallenge, seekerVerify } from '@/lib/api'
import { listToken2022Accounts } from '@/lib/solana'
import { normalizeSignature, normalizeSignedMessage } from '@/shared/sign-in-bytes'
import { useSkrName } from '@/features/wallet/use-wallet-data'
import { shortDate } from '@/lib/format'
import { Art, Body, Btn, Card, Pill } from '@/components/ui'
import { t } from '@/shared/i18n'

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
    // 1. The server issues the whole SIWS payload (domain, nonce, expiry, mainnet chain).
    const [{ payload, token }, tokenAccounts] = await Promise.all([seekerChallenge(), listToken2022Accounts(acc.publicKey)])
    // 2. The wallet (Seed Vault on Seeker) signs it. No transaction, no funds move.
    const out = await signIn({ ...payload, address: acc.publicKey.toBase58() })
    const address = out.account.publicKey.toBase58()
    // 3. The server checks the signature and, for that same address, the Seeker Genesis Token.
    const res = await seekerVerify({
      address,
      token,
      signature: Array.from(normalizeSignature(out.signature)),
      signedMessage: Array.from(normalizeSignedMessage(out.signedMessage)),
      tokenAccounts: address === acc.publicKey.toBase58() ? tokenAccounts : await listToken2022Accounts(out.account.publicKey),
    })
    if (!res.verified) throw new Error(
        t(
          'Firma válida, pero esta wallet no tiene un Seeker Genesis Token. Conecta la wallet de tu Seeker.',
          "Valid signature, but this wallet holds no Seeker Genesis Token. Connect your Seeker's wallet.",
        ),
      )
    updateSettings({ seeker: { address, verifiedAt: Date.now(), devices: res.devices } })
  }

  return (
    <Card tint={badge ? colors.mintSoft : undefined}>
      <View style={appStyles.row}>
        <Art name={badge ? 'trophy' : 'lock'} size={56} />
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={appStyles.h2}>{t('Tienda en Seeker', 'Seeker store')}</Text>
          {badge ? (
            <Pill icon="shield-checkmark" text={t('Verificada · {d}', 'Verified · {d}', { d: shortDate(badge.verifiedAt) })} tone="success" />
          ) : (
            <Pill icon="phone-portrait-outline" text={t('Sin verificar', 'Unverified')} tone="ink" />
          )}
        </View>
      </View>
      <View style={[appStyles.row, { backgroundColor: badge ? 'rgba(255,255,255,0.7)' : colors.paper, borderRadius: 16, padding: 12 }]}>
        <Text style={[appStyles.eyebrow, { flex: 0 }]}>Seeker ID</Text>
        <Text style={{ flex: 1, textAlign: 'right', fontFamily: F.b, fontSize: 15, color: colors.ink }} numberOfLines={1}>
          {!owner
            ? t('Conecta tu wallet', 'Connect your wallet')
            : skr.isLoading
              ? t('Buscando…', 'Looking up…')
              : skr.isError
                ? t('No disponible ahora', 'Unavailable right now')
                : (skr.data ?? t('Sin nombre .skr principal', 'No primary .skr name'))}
        </Text>
      </View>
      <Body muted>
        {badge
          ? t(
              'Tu wallet de cobro tiene un Seeker Genesis Token: tus recibos muestran que la tienda opera desde un Seeker, con llaves en Seed Vault.',
              'Your payout wallet holds a Seeker Genesis Token: receipts show the store runs on a Seeker, with keys in Seed Vault.',
            )
          : t(
              'Firma un mensaje (no mueve fondos) y Kasa comprueba en el servidor que tu wallet tiene el Seeker Genesis Token. Tus recibos mostrarán tu Seeker ID.',
              'Sign a message (no funds move) and Kasa checks on the server that your wallet holds the Seeker Genesis Token. Your receipts will show your Seeker ID.',
            )}
      </Body>
      {!badge ? <Btn title={t('Verificar mi Seeker', 'Verify my Seeker')} tone="ink" icon="finger-print" arrow onPress={verify} /> : null}
      {skr.isSuccess && !skr.data ? (
        <Text style={[appStyles.muted, { textDecorationLine: 'underline' }]} onPress={() => Linking.openURL('https://alldomains.id')}>
          {t('¿Sin .skr? Tu Seeker trae uno; también puedes registrarlo en AllDomains', 'No .skr? Your Seeker comes with one; you can also register it on AllDomains')} ↗
        </Text>
      ) : null}
    </Card>
  )
}
