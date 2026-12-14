import { test } from 'node:test'
import assert from 'node:assert/strict'
import { formatError } from './format-error'

test('network failures become a plain-language retry message', () => {
  const m = formatError(new Error('fetch failed: java.net.UnknownHostException: Unable to resolve host "kasa-api.jairoamayac.workers.dev"'))
  assert.match(m, /Sin conexión/)
  assert.match(formatError(new TypeError('Network request failed')), /Sin conexión/)
})

test('wallet cancellation and missing wallet are explained', () => {
  assert.match(formatError(new Error('User rejected the request')), /Cancelaste/)
  assert.match(formatError(new Error('Found no installed wallet that supports the mobile wallet protocol.')), /Seed Vault/)
})

test('insufficient funds is explained without jargon', () => {
  assert.match(formatError(new Error('Transaction simulation failed: Attempt to debit an account but found no record of a prior credit.')), /Saldo insuficiente/)
})

test("Kasa's own Spanish errors pass through unchanged", () => {
  const own = 'Firma válida, pero esta wallet no tiene un Seeker Genesis Token. Conecta la wallet de tu Seeker.'
  assert.equal(formatError(new Error(own)), own)
})

test('internal diagnostics and empty values get a generic sentence', () => {
  assert.equal(formatError(new Error("TypeError: Cannot read property 'x' of undefined")), 'Algo salió mal. Inténtalo de nuevo.')
  assert.equal(formatError(new Error('HTTP 500')), 'Algo salió mal. Inténtalo de nuevo.')
  assert.equal(formatError(undefined), 'Algo salió mal. Inténtalo de nuevo.')
})
