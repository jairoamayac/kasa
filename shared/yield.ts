import { t } from './i18n'
/**
 * "Fondo que rinde": the earmarked restock fund earns lending yield until the supplier is paid.
 * Not a generic yield app: the plan is constrained by *when* the merchant needs the money back.
 *  - only vaults where Kasa can build the deposit/withdraw transaction are executable (Jupiter Lend Earn)
 *  - other protocols are shown as a read-only APY comparison (DefiLlama), so the merchant sees the market
 *  - a liquid buffer always stays in the wallet; vaults must have withdrawable liquidity >> the deposit
 */

export interface Vault {
  id: string
  protocol: string
  /** Underlying asset mint (Solana). */
  assetMint: string
  symbol: string
  apyPct: number
  tvlUsd: number | null
  /** Underlying units withdrawable right now (UI units), when known. */
  withdrawableUi: number | null
  /** True when Kasa can build deposit/withdraw transactions for it. */
  executable: boolean
  /** Short note such as the curator/strategy name. */
  note?: string
}

export const STABLE_SYMBOLS = ['USDC', 'USDT'] as const

interface JupEarnToken {
  address?: string
  symbol?: string
  decimals?: number
  assetAddress?: string
  asset?: { symbol?: string; price?: string; decimals?: number }
  totalAssets?: string
  supplyRate?: string | number
  totalRate?: string | number
  liquiditySupplyData?: { withdrawable?: string }
}

/** Jupiter Lend `/earn/tokens`. Rates are expressed in 1e4 (e.g. 322 = 3.22%). */
export function parseJupiterEarnTokens(json: unknown): Vault[] {
  if (!Array.isArray(json)) return []
  const out: Vault[] = []
  for (const t of json as JupEarnToken[]) {
    const symbol = t.asset?.symbol ?? (t.symbol ?? '').replace(/^jl/, '')
    if (!t.assetAddress || !(STABLE_SYMBOLS as readonly string[]).includes(symbol)) continue
    const decimals = t.asset?.decimals ?? t.decimals ?? 6
    const rate = Number(t.totalRate ?? t.supplyRate ?? 0)
    const price = Number(t.asset?.price ?? 1) || 1
    const totalAssets = Number(t.totalAssets ?? 0) / 10 ** decimals
    const withdrawable = t.liquiditySupplyData?.withdrawable
    out.push({
      id: `jupiter-lend:${t.assetAddress}`,
      protocol: 'Jupiter Lend',
      assetMint: t.assetAddress,
      symbol,
      apyPct: rate / 100,
      tvlUsd: totalAssets ? totalAssets * price : null,
      withdrawableUi: withdrawable ? Number(withdrawable) / 10 ** decimals : null,
      executable: true,
    })
  }
  return out
}

interface LlamaPool {
  chain?: string
  project?: string
  symbol?: string
  tvlUsd?: number
  apy?: number | null
  apyBase?: number | null
  pool?: string
  poolMeta?: string | null
  ilRisk?: string
  exposure?: string
  underlyingTokens?: string[] | null
}

const PROTOCOL_LABEL: Record<string, string> = {
  'kamino-lend': 'Kamino',
  'jupiter-lend': 'Jupiter Lend',
  'marginfi-lending': 'marginfi',
  'save': 'Save',
  'drift-staked-sol': 'Drift',
  'drift': 'Drift',
  'lulo': 'Lulo',
}

/**
 * DefiLlama yields: Solana single-asset stablecoin lending pools with real TVL. Read-only comparison.
 * Uses base APY (no token-incentive rewards) so the comparison is not inflated by emissions.
 */
export function parseLlamaPools(json: unknown, minTvlUsd = 5_000_000, limit = 8): Vault[] {
  const data = (json as { data?: LlamaPool[] })?.data
  if (!Array.isArray(data)) return []
  return data
    .filter(
      (p) =>
        p.chain === 'Solana' &&
        (STABLE_SYMBOLS as readonly string[]).includes(p.symbol ?? '') &&
        p.exposure === 'single' &&
        p.ilRisk === 'no' &&
        (p.tvlUsd ?? 0) >= minTvlUsd &&
        (p.apyBase ?? 0) > 0,
    )
    .sort((a, b) => (b.tvlUsd ?? 0) - (a.tvlUsd ?? 0))
    .slice(0, limit)
    .map((p) => ({
      id: `llama:${p.pool}`,
      protocol: PROTOCOL_LABEL[p.project ?? ''] ?? p.project ?? '—',
      assetMint: p.underlyingTokens?.[0] ?? '',
      symbol: p.symbol ?? '',
      apyPct: p.apyBase ?? 0,
      tvlUsd: p.tvlUsd ?? null,
      withdrawableUi: null,
      executable: false,
      note: p.poolMeta ?? undefined,
    }))
}

export interface YieldPlanInput {
  /** Earmarked fund (USD). */
  fundUsd: number
  /** Stablecoin balances in the wallet by mint (UI units). */
  walletStables: Record<string, number>
  /** Already deposited per mint (UI units). */
  depositedByMint: Record<string, number>
  /** Share of the fund that always stays liquid in the wallet (0–100). */
  liquidBufferPct: number
  /** Days until the next supplier payment. */
  daysToOrder: number
  vaults: Vault[]
  /** Require vault withdrawable liquidity to be at least this multiple of our position. */
  liquidityMultiple?: number
}

export interface YieldMove {
  vault: Vault
  depositUi: number
  expectedEarnUsd: number
}

export interface YieldPlan {
  targetInVaultsUsd: number
  alreadyInVaultsUsd: number
  moves: YieldMove[]
  expectedEarnUsd: number
  warnings: string[]
}

/** Decide how much of the fund to put to work and where. Pure and deterministic. */
export function planFundYield(input: YieldPlanInput): YieldPlan {
  const warnings: string[] = []
  const multiple = input.liquidityMultiple ?? 20
  const buffer = Math.min(100, Math.max(0, input.liquidBufferPct)) / 100
  const alreadyIn = Object.values(input.depositedByMint).reduce((s, v) => s + v, 0)
  const target = Math.max(0, input.fundUsd * (1 - buffer))
  let remaining = Math.max(0, target - alreadyIn)
  const moves: YieldMove[] = []

  if (input.daysToOrder < 3) {
    warnings.push(t('El pedido se paga en menos de 3 días: no vale la pena mover el fondo.', 'The order is due in under 3 days: not worth moving the fund.'))
    remaining = 0
  }

  // Best executable vault per stablecoin the merchant actually holds, highest APY first.
  const candidates = input.vaults
    .filter((v) => v.executable && (input.walletStables[v.assetMint] ?? 0) > 0.01)
    .sort((a, b) => b.apyPct - a.apyPct)

  for (const v of candidates) {
    if (remaining <= 0.01) break
    const free = input.walletStables[v.assetMint] ?? 0
    const amount = Math.min(remaining, free)
    if (amount <= 0.01) continue
    const position = (input.depositedByMint[v.assetMint] ?? 0) + amount
    if (v.withdrawableUi !== null && v.withdrawableUi < position * multiple) {
      warnings.push(t('{p} {s}: poca liquidez de retiro ahora mismo; se omite.', '{p} {s}: thin withdrawal liquidity right now; skipped.', { p: v.protocol, s: v.symbol }))
      continue
    }
    moves.push({
      vault: v,
      depositUi: round2(amount),
      expectedEarnUsd: (amount * (v.apyPct / 100) * input.daysToOrder) / 365,
    })
    remaining -= amount
  }
  if (remaining > 0.01 && input.daysToOrder >= 3 && candidates.length === 0) {
    warnings.push(t('No tienes USDC/USDT en la wallet para poner a rendir.', 'You have no USDC/USDT in the wallet to put to work.'))
  }
  const expected = moves.reduce((s, m) => s + m.expectedEarnUsd, 0)
  return {
    targetInVaultsUsd: round2(target),
    alreadyInVaultsUsd: round2(alreadyIn),
    moves,
    expectedEarnUsd: expected,
    warnings,
  }
}

/** How much to pull out of vaults before paying `neededUi` when the wallet only has `walletUi`. */
export function withdrawNeeded(neededUi: number, walletUi: number, depositedUi: number, feeBufferUi = 0): number {
  const short = neededUi + feeBufferUi - walletUi
  if (short <= 0) return 0
  // toFixed strips float noise (120.01 - 50 = 70.0099999…) before rounding up to the cent.
  return round2(Math.min(depositedUi, Math.ceil(Number((short * 100).toFixed(6))) / 100))
}

function round2(n: number) {
  return Math.round(n * 100) / 100
}
