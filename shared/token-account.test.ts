import { test } from 'node:test'
import assert from 'node:assert/strict'
import { decodeTokenAccount, sameBytes, TOKEN_ACCOUNT_LEN } from './token-account'

function account({ amount = 1n, state = 1, ext = false }: { amount?: bigint; state?: number; ext?: boolean } = {}) {
  const d = new Uint8Array(ext ? TOKEN_ACCOUNT_LEN + 8 : TOKEN_ACCOUNT_LEN)
  d.fill(7, 0, 32) // mint
  d.fill(9, 32, 64) // owner
  let a = amount
  for (let i = 0; i < 8; i++) {
    d[64 + i] = Number(a & 0xffn)
    a >>= 8n
  }
  d[108] = state
  if (ext) d[TOKEN_ACCOUNT_LEN] = 2
  return d
}

test('decodes mint, owner and amount of a token account', () => {
  const t = decodeTokenAccount(account({ amount: 258n }))!
  assert.equal(t.amount, 258n)
  assert.ok(sameBytes(t.mint, new Uint8Array(32).fill(7)))
  assert.ok(sameBytes(t.owner, new Uint8Array(32).fill(9)))
})

test('accepts Token-2022 accounts with extensions, rejects other account types', () => {
  assert.ok(decodeTokenAccount(account({ ext: true })))
  const mintLike = account({ ext: true })
  mintLike[TOKEN_ACCOUNT_LEN] = 1
  assert.equal(decodeTokenAccount(mintLike), null)
})

test('rejects uninitialized and truncated accounts', () => {
  assert.equal(decodeTokenAccount(account({ state: 0 })), null)
  assert.equal(decodeTokenAccount(new Uint8Array(100)), null)
})
