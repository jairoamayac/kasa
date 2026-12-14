import { Buffer } from 'buffer'

/**
 * Mobile Wallet Adapter returns `signature` and `signed_message` as base64
 * strings. @wallet-ui/core's `stringToUint8Array` UTF-8-encodes them instead of
 * decoding them, so a 64-byte ed25519 signature arrives as the 88 ASCII bytes
 * of its base64 text. This undoes that (and is a no-op for wallets/libraries
 * that already hand over raw bytes), so the server receives what was signed.
 */
const B64 = /^[A-Za-z0-9+/]+={0,2}$/

function fromBase64Text(bytes: Uint8Array): Uint8Array | null {
  const text = Buffer.from(bytes).toString('latin1')
  if (text.length % 4 !== 0 || !B64.test(text)) return null
  return new Uint8Array(Buffer.from(text, 'base64'))
}

export function normalizeSignature(sig: Uint8Array): Uint8Array {
  if (sig.length === 64) return sig
  const decoded = fromBase64Text(sig)
  return decoded && decoded.length === 64 ? decoded : sig
}

/** A raw SIWS message is human-readable text with spaces and newlines, so it can never pass the base64 test. */
export function normalizeSignedMessage(msg: Uint8Array): Uint8Array {
  return fromBase64Text(msg) ?? msg
}
