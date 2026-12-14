import { test } from 'node:test'
import assert from 'node:assert/strict'
import { paySupplier, PaymentError, SupplierPaymentPorts, testPaymentDelivered } from './supplier-payment'
import type { ParsedRelayQuote } from '../shared/crosschain'

const SUP = { id: 's1', name: 'Guangzhou Pumps', address: 'AddrA', verified: true }

function fakePorts(over: Partial<SupplierPaymentPorts> = {}) {
  const calls: string[] = []
  const records: Record<string, unknown>[] = []
  const quote = (sendUi: number, requestId: string | null = 'req1'): ParsedRelayQuote => ({
    requestId,
    instructions: [],
    addressLookupTableAddresses: [],
    sendUi,
    receiveUi: 150,
    feesUsd: 0.8,
    timeEstimateSec: 1,
    checkEndpoint: null,
  })
  const ports: SupplierPaymentPorts = {
    isMainnet: true,
    walletUsdc: 500,
    usdcInYield: 0,
    resolveSkr: async () => 'AddrA',
    withdrawFromYield: async (a) => void calls.push(`withdraw:${a}`),
    quoteCrossChain: async () => (calls.push('quote'), quote(150.77)),
    sendCrossChain: async () => (calls.push('sendCross'), 'sigX'),
    sendNative: async (a, memo) => (calls.push(`sendNative:${a}:${memo}`), 'sigN'),
    trackCrossChain: async () => (calls.push('track'), { status: 'success', destTx: '0xdest' }),
    record: (p) => (records.push(p as unknown as Record<string, unknown>), 'pay1'),
    update: (id, p) => void calls.push(`update:${id}:${p.status}`),
    progress: () => {},
    ...over,
  }
  return { ports, calls, records, quote }
}

test('native order pays from the wallet when it has enough USDC', async () => {
  const { ports, calls, records } = fakePorts()
  const out = await paySupplier({ supplier: SUP, kind: 'order', amount: 120, invoice: 'PI-77' }, ports)
  assert.equal(out.signature, 'sigN')
  assert.deepEqual(calls, ['sendNative:120:Kasa pedido PI-77'])
  assert.equal(records[0].amountUsd, 120)
})

test('pulls only the shortfall (+fee buffer) out of the yield before paying', async () => {
  const { ports, calls } = fakePorts({ walletUsdc: 50, usdcInYield: 1000 })
  await paySupplier({ supplier: SUP, kind: 'order', amount: 120 }, ports)
  assert.deepEqual(calls[0], 'withdraw:70.01')
  assert.match(calls[1], /^sendNative:120:/)
})

test('cross-chain: quote, withdraw if short, re-quote, sign, record pending, then track to success', async () => {
  const { ports, calls, records } = fakePorts({ walletUsdc: 100, usdcInYield: 500 })
  const out = await paySupplier({ supplier: SUP, kind: 'order', amount: 150, routeId: 'tron-usdt', routeLabel: 'USDT · Tron' }, ports)
  assert.deepEqual(calls, ['quote', 'withdraw:50.78', 'quote', 'sendCross', 'track', 'update:pay1:success'])
  assert.equal(records[0].status, 'pending')
  assert.equal(records[0].paidUsdc, 150.77)
  assert.equal(out.destTx, '0xdest')
})

test('cross-chain refund surfaces as an error after updating the record', async () => {
  const { ports, calls } = fakePorts({ trackCrossChain: async () => ({ status: 'refund' }) })
  await assert.rejects(paySupplier({ supplier: SUP, kind: 'order', amount: 150, routeId: 'tron-usdt' }, ports), PaymentError)
  assert.ok(calls.includes('update:pay1:refund'))
})

test('orders are blocked until the $1 test payment verified the supplier', async () => {
  const { ports, calls } = fakePorts()
  await assert.rejects(paySupplier({ supplier: { ...SUP, verified: false }, kind: 'order', amount: 10 }, ports), /pago de prueba/)
  assert.equal(calls.length, 0)
})

test('cross-chain is refused off mainnet before anything is signed', async () => {
  const { ports, calls } = fakePorts({ isMainnet: false })
  await assert.rejects(paySupplier({ supplier: SUP, kind: 'test', amount: 0, routeId: 'tron-usdt' }, ports), /Mainnet/)
  assert.equal(calls.length, 0)
})

test('.skr payee: blocks the payment if the name now points to another wallet', async () => {
  const { ports, calls } = fakePorts({ resolveSkr: async () => 'AddrEVIL' })
  await assert.rejects(paySupplier({ supplier: { ...SUP, skrName: 'pumps.skr' }, kind: 'order', amount: 10 }, ports), /otra wallet/)
  assert.equal(calls.length, 0)
})

test('.skr payee: re-resolves at send time and pays when it still matches', async () => {
  let resolved = 0
  const { ports } = fakePorts({ resolveSkr: async () => (resolved++, 'AddrA') })
  await paySupplier({ supplier: { ...SUP, skrName: 'pumps.skr' }, kind: 'test', amount: 0 }, ports)
  assert.equal(resolved, 1)
})

test('a test payment verifies the supplier only when delivered (refund or pending does not)', () => {
  assert.equal(testPaymentDelivered({ kind: 'test' }), true)
  assert.equal(testPaymentDelivered({ kind: 'test', status: 'success' }), true)
  assert.equal(testPaymentDelivered({ kind: 'test', status: 'pending' }), false)
  assert.equal(testPaymentDelivered({ kind: 'test', status: 'refund' }), false)
  assert.equal(testPaymentDelivered({ kind: 'order' }), false)
})
