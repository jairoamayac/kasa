import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseJupiterEarnTokens, parseLlamaPools, planFundYield, Vault, withdrawNeeded } from './yield'
import { getRoute, hexToBytes, parseRelayQuote, routesFor, toBaseUnits } from './crosschain'
import { checkDestination } from './address'

const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
const USDT = 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB'

const vault = (over: Partial<Vault>): Vault => ({
  id: 'v',
  protocol: 'Jupiter Lend',
  assetMint: USDC,
  symbol: 'USDC',
  apyPct: 3.2,
  tvlUsd: 400e6,
  withdrawableUi: 100e6,
  executable: true,
  ...over,
})

test('parses Jupiter Earn tokens (rates in 1e4) and keeps only USDC/USDT', () => {
  const v = parseJupiterEarnTokens([
    { assetAddress: USDC, symbol: 'jlUSDC', decimals: 6, asset: { symbol: 'USDC', price: '1', decimals: 6 }, totalAssets: '452000000000000', totalRate: '322', liquiditySupplyData: { withdrawable: '112128161551600' } },
    { assetAddress: 'So11111111111111111111111111111111111111112', symbol: 'jlWSOL', asset: { symbol: 'WSOL' }, totalRate: '386' },
  ])
  assert.equal(v.length, 1)
  assert.equal(v[0].apyPct, 3.22)
  assert.equal(v[0].executable, true)
  assert.ok(Math.abs(v[0].withdrawableUi! - 112128161.5516) < 1e-3)
})

test('parses DefiLlama pools as read-only comparisons using base APY', () => {
  const v = parseLlamaPools({
    data: [
      { chain: 'Solana', project: 'kamino-lend', symbol: 'USDC', tvlUsd: 12e6, apy: 8.5, apyBase: 4.9, exposure: 'single', ilRisk: 'no', pool: 'a', poolMeta: 'Steakhouse USDC' },
      { chain: 'Solana', project: 'x', symbol: 'USDC', tvlUsd: 1e6, apyBase: 20, exposure: 'single', ilRisk: 'no', pool: 'b' },
      { chain: 'Ethereum', project: 'aave', symbol: 'USDC', tvlUsd: 1e9, apyBase: 4, exposure: 'single', ilRisk: 'no', pool: 'c' },
      { chain: 'Solana', project: 'orca', symbol: 'USDC', tvlUsd: 9e6, apyBase: 30, exposure: 'multi', ilRisk: 'yes', pool: 'd' },
    ],
  })
  assert.equal(v.length, 1)
  assert.equal(v[0].protocol, 'Kamino')
  assert.equal(v[0].apyPct, 4.9)
  assert.equal(v[0].executable, false)
})

test('yield plan keeps a liquid buffer and picks the best executable vault per held stablecoin', () => {
  const plan = planFundYield({
    fundUsd: 1000,
    walletStables: { [USDC]: 700, [USDT]: 300 },
    depositedByMint: {},
    liquidBufferPct: 20,
    daysToOrder: 30,
    vaults: [
      vault({ id: 'usdc', apyPct: 3.2 }),
      vault({ id: 'usdt', assetMint: USDT, symbol: 'USDT', apyPct: 4.2 }),
      vault({ id: 'kamino', apyPct: 9, executable: false }),
    ],
  })
  assert.equal(plan.targetInVaultsUsd, 800)
  assert.deepEqual(plan.moves.map((m) => [m.vault.id, m.depositUi]), [['usdt', 300], ['usdc', 500]])
  const expected = (300 * 0.042 * 30) / 365 + (500 * 0.032 * 30) / 365
  assert.ok(Math.abs(plan.expectedEarnUsd - expected) < 1e-9)
})

test('yield plan does nothing when the order is due soon or liquidity is thin', () => {
  const base = { fundUsd: 1000, walletStables: { [USDC]: 1000 }, depositedByMint: {}, liquidBufferPct: 0, vaults: [vault({})] }
  assert.equal(planFundYield({ ...base, daysToOrder: 2 }).moves.length, 0)
  const thin = planFundYield({ ...base, daysToOrder: 30, vaults: [vault({ withdrawableUi: 5_000 })] })
  assert.equal(thin.moves.length, 0)
  assert.ok(thin.warnings.some((w) => w.includes('liquidez')))
  const partly = planFundYield({ ...base, daysToOrder: 30, depositedByMint: { [USDC]: 600 } })
  assert.equal(partly.moves[0].depositUi, 400)
})

test('withdraw-before-pay pulls only the shortfall', () => {
  assert.equal(withdrawNeeded(500, 600, 800), 0)
  assert.equal(withdrawNeeded(500, 200, 800), 300)
  assert.equal(withdrawNeeded(500, 200, 100), 100)
  assert.equal(withdrawNeeded(20.8, 0, 50, 0.01), 20.81)
})

test('base units conversion is exact, including 18 decimals', () => {
  assert.equal(toBaseUnits('20', 6), '20000000')
  assert.equal(toBaseUnits(20.5, 18), '20500000000000000000')
  assert.equal(toBaseUnits('0.000001', 6), '1')
  assert.equal(toBaseUnits('1234.5678919', 6), '1234567891')
  assert.throws(() => toBaseUnits('-1', 6))
})

test('payout routes by network', () => {
  assert.deepEqual(routesFor('tron').map((r) => r.id), ['tron-usdt'])
  assert.ok(routesFor('evm').some((r) => r.id === 'bsc-usdt'))
  assert.equal(routesFor('solana').length, 0)
  assert.equal(getRoute('bsc-usdt')?.decimals, 18)
})

test('parses a Relay Solana-origin quote', () => {
  const q = parseRelayQuote({
    steps: [
      {
        id: 'deposit',
        kind: 'transaction',
        requestId: '0xabc',
        items: [
          {
            data: {
              instructions: [{ programId: '99vQwtBwYtrqqD9YSXbdum3KBdxPAVxYTaQ3cfnJSrN2', keys: [], data: '0b9c' }],
              addressLookupTableAddresses: ['Hm9fUgcn7qwDaiNTFiGh6pNtVATgnaRcmK6Bbx6EMZfP'],
            },
            check: { endpoint: '/intents/status/v3?requestId=0xabc' },
          },
        ],
      },
    ],
    fees: { gas: { amountUsd: '0.000785' }, relayer: { amountUsd: '0.817074' }, app: { amountUsd: '0' } },
    details: { currencyIn: { amountFormatted: '20.804133' }, currencyOut: { amountFormatted: '20.0' }, timeEstimate: 1 },
  })
  assert.equal(q.requestId, '0xabc')
  assert.equal(q.sendUi, 20.804133)
  assert.equal(q.receiveUi, 20)
  assert.ok(Math.abs(q.feesUsd - 0.817859) < 1e-9)
  assert.throws(() => parseRelayQuote({ message: 'Invalid recipient', errorCode: 'INVALID_ADDRESS' }), /Invalid recipient/)
  assert.deepEqual(Array.from(hexToBytes('0b9c')), [11, 156])
})

test('cross-chain suppliers allowed only when routed; poisoning still caught across networks', () => {
  const tron = 'TV6MuMXfmLbBqPZvBHdwFsDnQeVfnmiuSi'
  assert.equal(checkDestination(tron, 'X', [])[0]?.level, 'block')
  assert.deepEqual(checkDestination(tron, 'X', [], { allowCrossChain: true }), [])
  const fake = 'TV6M' + 'xxxxxxxxxxxxxxxxxxxxxxxxxx' + 'miuSi'.slice(1)
  const w = checkDestination(fake, 'Otro', [{ name: 'Yiwu Toys', address: tron }], { allowCrossChain: true })
  assert.ok(w.some((x) => x.level === 'block'))
  assert.equal(checkDestination('bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq', 'X', [], { allowCrossChain: true })[0].level, 'block')
})
