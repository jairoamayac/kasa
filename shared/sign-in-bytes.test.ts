import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Buffer } from 'buffer'
import { normalizeSignature, normalizeSignedMessage } from './sign-in-bytes'

const sig = new Uint8Array(64).map((_, i) => (i * 37 + 11) & 0xff)
const msg = 'kasa-api.jairoamayac.workers.dev wants you to sign in with your Solana account:\n83Vjx...\n\nNonce: 7906b72e'

// What @wallet-ui/core hands back: the UTF-8 bytes of the base64 text MWA sent.
const asText = (b: Uint8Array) => new TextEncoder().encode(Buffer.from(b).toString('base64'))

test('base64-text signature from MWA is decoded to 64 raw bytes', () => {
  const wrapped = asText(sig)
  assert.equal(wrapped.length, 88)
  assert.deepEqual(normalizeSignature(wrapped), sig)
})

test('raw 64-byte signature passes through untouched', () => {
  assert.equal(normalizeSignature(sig), sig)
})

test('signed message: base64 text is decoded, raw SIWS text is kept', () => {
  const raw = new TextEncoder().encode(msg)
  assert.equal(Buffer.from(normalizeSignedMessage(asText(raw))).toString('utf8'), msg)
  assert.equal(normalizeSignedMessage(raw), raw)
})
