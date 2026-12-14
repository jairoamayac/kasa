/**
 * Minimal SPL / Token-2022 token-account decoder (base layout is identical in both programs).
 * Pure and dependency-free so the Worker can verify client-supplied hints without trusting them.
 *
 * Layout: mint [0,32) · owner [32,64) · amount u64 LE [64,72) · … · state u8 @108 (1 = initialized, 2 = frozen)
 */
export interface TokenAccountInfo {
  mint: Uint8Array
  owner: Uint8Array
  amount: bigint
  state: number
}

export const TOKEN_ACCOUNT_LEN = 165

export function decodeTokenAccount(data: Uint8Array): TokenAccountInfo | null {
  if (data.length < TOKEN_ACCOUNT_LEN) return null
  // Token-2022 accounts with extensions carry AccountType = 2 right after the base layout.
  if (data.length > TOKEN_ACCOUNT_LEN && data[TOKEN_ACCOUNT_LEN] !== 2) return null
  const state = data[108]
  if (state !== 1 && state !== 2) return null
  let amount = 0n
  for (let i = 7; i >= 0; i--) amount = (amount << 8n) | BigInt(data[64 + i])
  return { mint: data.slice(0, 32), owner: data.slice(32, 64), amount, state }
}

export function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false
  return true
}
