import { test } from 'node:test'
import assert from 'node:assert/strict'
import { checkDestination, detectNetwork, extractAddress } from './address'
import {
  landedUnitCostUsd,
  marginToday,
  protectionForSale,
  remainingDue,
  reserveForSale,
  suggestedPriceUsd,
} from './pricing'
import { computeGap, median, modeForGap, parseCriptoYa, parseDolarApiVe, parseYadio } from './rates'
import { evaluateToken } from './token-check'

const SOL_A = '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU'
const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'

test('landed cost converts CNY invoice, adds freight, duty on CIF and other costs', () => {
  // ¥12,000 at 6 CNY/USD = $2,000 FOB; + $500 freight = $2,500 CIF; 15% duty = $375; + $125 other = $3,000 / 100 units
  const c = landedUnitCostUsd(
    { fobAmount: 12000, fobCurrency: 'cny', freightUsd: 500, dutyPct: 15, otherUsd: 125, units: 100 },
    { cny: 6 },
  )
  assert.equal(c, 30)
  assert.equal(suggestedPriceUsd(30, 40), 42)
})

test('landed cost returns null without FX or units', () => {
  assert.equal(
    landedUnitCostUsd({ fobAmount: 1, fobCurrency: 'eur', freightUsd: 0, dutyPct: 0, otherUsd: 0, units: 1 }, {}),
    null,
  )
  assert.equal(
    landedUnitCostUsd({ fobAmount: 1, fobCurrency: 'usd', freightUsd: 0, dutyPct: 0, otherUsd: 0, units: 0 }, {}),
    null,
  )
})

test('margin today shows the loss of selling in local currency at the official rate', () => {
  // price $40, cost $30; official 940, market 1080
  const m = marginToday(40, 30, 940, 1080)
  assert.ok(Math.abs(m.marginIfUsd - 1 / 3) < 1e-9)
  assert.ok(m.marginIfLocal < m.marginIfUsd)
  assert.ok(Math.abs(m.lossPerUnitIfLocal - (40 - (40 * 940) / 1080)) < 1e-9)
})

test('protection: USD payments avoid the gap loss, local payments incur it', () => {
  const r = protectionForSale(
    [
      { method: 'usdc', amountUsd: 100 },
      { method: 'local', amountUsd: 50 },
    ],
    900,
    1000,
  )
  assert.ok(Math.abs(r.avoidedUsd - 10) < 1e-9)
  assert.ok(Math.abs(r.incurredUsd - 5) < 1e-9)
  assert.deepEqual(protectionForSale([{ method: 'usdc', amountUsd: 100 }], 1000, 1000), {
    avoidedUsd: 0,
    incurredUsd: 0,
  })
})

test('mixed payment remaining and change', () => {
  assert.deepEqual(remainingDue(10, [{ method: 'cash_usd', amountUsd: 5 }]), { dueUsd: 5, changeUsd: 0 })
  assert.deepEqual(remainingDue(9.6, [{ method: 'cash_usd', amountUsd: 10 }]), { dueUsd: 0, changeUsd: 0.4 })
})

test('reserve earmarks replacement cost of goods sold', () => {
  assert.equal(
    reserveForSale(
      [
        { qty: 2, unitCostUsd: 30 },
        { qty: 1, unitCostUsd: 10 },
      ],
      100,
    ),
    70,
  )
  assert.equal(reserveForSale([{ qty: 1, unitCostUsd: 10 }], 50), 5)
})

test('rate parsers and gap mode', () => {
  assert.equal(median([3, 1, 2]), 2)
  assert.equal(parseCriptoYa({ a: { totalAsk: 1090 }, b: { ask: 1100 }, c: { totalAsk: 1080 } }), 1090)
  assert.equal(parseYadio({ USD: { VES: 1082.5 } }, 'ves'), 1082.5)
  assert.equal(
    parseDolarApiVe(
      [
        { fuente: 'oficial', promedio: 939.3 },
        { fuente: 'paralelo', promedio: 1079.7 },
      ],
      'paralelo',
    ),
    1079.7,
  )
  const gap = computeGap(940, 1080)!
  assert.ok(gap > 0.14 && gap < 0.15)
  assert.equal(modeForGap(gap), 'dual')
  assert.equal(modeForGap(0.01), 'inflation')
  assert.equal(modeForGap(null), 'inflation')
})

test('address network detection and URI stripping', () => {
  assert.equal(detectNetwork(SOL_A), 'solana')
  assert.equal(detectNetwork(`solana:${SOL_A}?amount=1`), 'solana')
  assert.equal(detectNetwork('TJYeasTPa6gpEEfYqhkxp8mUj1yT1dCmVZ'), 'tron')
  assert.equal(detectNetwork('0x52908400098527886E0F7030069857D2E4169EE7'), 'evm')
  assert.equal(detectNetwork('hello'), 'unknown')
  assert.equal(extractAddress(`solana:${SOL_A}?label=x`), SOL_A)
})

test('destination check blocks wrong network and look-alike addresses', () => {
  const tron = checkDestination('TJYeasTPa6gpEEfYqhkxp8mUj1yT1dCmVZ', 'Proveedor', [])
  assert.equal(tron[0].level, 'block')

  const lookalike = SOL_A.slice(0, 4) + 'Zz9QWERTYuiopASDFGHJKLzxcvbnmQWERTYu' + SOL_A.slice(-4)
  const w = checkDestination(lookalike, 'Otro', [{ name: 'Guangzhou Parts', address: SOL_A }])
  assert.ok(w.some((x) => x.level === 'block' && x.message.includes('envenenamiento')))

  const changed = checkDestination('9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM', 'guangzhou parts', [
    { name: 'Guangzhou Parts', address: SOL_A },
  ])
  assert.ok(changed.some((x) => x.level === 'warn'))
  assert.deepEqual(checkDestination(SOL_A, 'Guangzhou Parts', [{ name: 'Guangzhou Parts', address: SOL_A }]), [])
})

test('token check: stablecoins at par, illiquid rejected, risky discounted', () => {
  assert.equal(evaluateToken({ mint: USDC }, 10).verdict, 'accept')
  assert.equal(evaluateToken({ mint: SOL_A, priceUsd: 1, liquidityUsd: 5_000 }, 10).verdict, 'reject')
  assert.equal(evaluateToken({ mint: SOL_A }, 10).verdict, 'unknown')

  const deep = evaluateToken({ mint: SOL_A, priceUsd: 150, liquidityUsd: 50_000_000, gtScore: 90 }, 20)
  assert.equal(deep.verdict, 'accept')

  const mid = evaluateToken({ mint: SOL_A, priceUsd: 0.01, liquidityUsd: 60_000, mintAuthority: 'abc' }, 20)
  assert.equal(mid.verdict, 'accept_with_discount')
  assert.ok(mid.haircutPct > 3 && mid.creditUsd! < 20)

  const frozen = evaluateToken({ mint: SOL_A, priceUsd: 1, liquidityUsd: 5_000_000, freezeAuthority: 'xyz' }, 20)
  assert.equal(frozen.verdict, 'reject')
})

test('change handed back is not counted as protected or as cash kept', async () => {
  const { protectionForSale: p, netByMethod } = await import('./pricing')
  // $37.34 sale paid with $40 cash, $2.66 change; official 939.32, market 1092.43
  const r = p([{ method: 'cash_usd', amountUsd: 40 }], 939.32, 1092.43, 2.66)
  assert.ok(Math.abs(r.avoidedUsd - 37.34 * (1 - 939.32 / 1092.43)) < 1e-9)
  assert.equal(r.incurredUsd, 0)
  const n = netByMethod([{ method: 'cash_usd', amountUsd: 40 }, { method: 'usdc', amountUsd: 5 }], 2.66)
  assert.ok(Math.abs(n.cash_usd - 37.34) < 1e-9)
  assert.equal(n.usdc, 5)
})
