import { t } from '@/shared/i18n'
/**
 * Turns any thrown value into a sentence a shop owner can act on.
 * Kasa's own errors are already translated and pass through; low-level
 * failures from fetch, Android or the wallet are mapped to plain language so a
 * merchant never sees a Java stack message.
 */
const RULES: { test: RegExp; message: () => string }[] = [
  {
    test: /fetch failed|network request failed|unknownhost|unable to resolve host|failed to connect|timed? ?out|econn|socket/i,
    message: () => t('Sin conexión. Revisa tu internet e inténtalo de nuevo; no se movió dinero.', 'No connection. Check your internet and try again; no money moved.'),
  },
  {
    test: /user (rejected|declined|cancel)|request (was )?declined|cancellationexception|authorization request failed|not authorized|cancelled|canceled/i,
    message: () => t('Cancelaste en la wallet. No se firmó ni se movió nada.', 'You cancelled in the wallet. Nothing was signed or moved.'),
  },
  {
    test: /no installed wallet|activitynotfound|no wallet found|wallet not found/i,
    message: () => t('No encontramos una wallet de Solana en este teléfono. En Seeker ya viene Seed Vault.', 'No Solana wallet found on this phone. On a Seeker, Seed Vault is built in.'),
  },
  {
    test: /insufficient (funds|lamports)|attempt to debit an account but found no record|custom program error: 0x1\b/i,
    message: () => t('Saldo insuficiente: necesitas USDC para el pago y un poco de SOL para la comisión.', 'Insufficient balance: you need USDC for the payment and a little SOL for the fee.'),
  },
  {
    test: /blockhash not found|block height exceeded|transaction expired/i,
    message: () => t('La red tardó demasiado y la operación expiró. Inténtalo de nuevo; no se cobró nada.', 'The network took too long and the request expired. Try again; nothing was charged.'),
  },
]

const fallback = () => t('Algo salió mal. Inténtalo de nuevo.', 'Something went wrong. Please try again.')

function rawMessage(error: unknown): string {
  if (error instanceof Error) return error.message
  if (error && typeof error === 'object' && 'message' in error) return String((error as { message: unknown }).message)
  if (typeof error === 'string') return error
  return ''
}

export function formatError(error: unknown): string {
  const raw = rawMessage(error).trim()
  if (!raw) return fallback()
  const rule = RULES.find((r) => r.test.test(raw))
  if (rule) return rule.message()
  // Anything else that reads like an internal/English diagnostic gets the generic sentence.
  if (/exception|java\.|undefined|null|stack|^\w+Error\b|HTTP \d{3}/i.test(raw) || raw.length > 220) return fallback()
  return raw
}
