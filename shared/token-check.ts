import type { CoinGeckoFetcher } from './rates'

/** Stablecoins the merchant can always accept at par (mainnet mints). */
export const STABLE_ALLOWLIST: Record<string, string> = {
  EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v: 'USDC',
  Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB: 'USDT',
  '2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo': 'PYUSD',
}

export type Verdict = 'accept' | 'accept_with_discount' | 'reject' | 'unknown'

export interface TokenFacts {
  mint: string
  name?: string
  symbol?: string
  priceUsd?: number | null
  liquidityUsd?: number | null
  volume24hUsd?: number | null
  gtScore?: number | null
  mintAuthority?: string | null
  freezeAuthority?: string | null
  top10Pct?: number | null
  holders?: number | null
}

export interface TokenCheckResult extends TokenFacts {
  verdict: Verdict
  /** Discount to apply to the token's USD value when accepting it, in percent. */
  haircutPct: number
  /** Value the merchant should credit for `amountUsd`, after the haircut. */
  creditUsd: number | null
  reasons: string[]
  attribution: string
}

const isSet = (v: string | null | undefined) => !!v && v !== 'no' && v !== 'null' && v !== '0'

/**
 * Pure rule engine. Merchant-protection rules, not trading signals:
 * - liquidity must be deep enough to convert the payment to USDC
 * - freeze authority can lock the merchant's funds
 * - mint authority / holder concentration / low GT score increase risk
 */
export function evaluateToken(facts: TokenFacts, amountUsd = 0): TokenCheckResult {
  const reasons: string[] = []
  const stable = STABLE_ALLOWLIST[facts.mint]
  if (stable) {
    return {
      ...facts,
      symbol: facts.symbol ?? stable,
      verdict: 'accept',
      haircutPct: 0,
      creditUsd: amountUsd || null,
      reasons: [`${stable} es una stablecoin reconocida: se acepta a la par.`],
      attribution: 'Data by CoinGecko',
    }
  }

  if (!facts.priceUsd || !facts.liquidityUsd) {
    return {
      ...facts,
      verdict: 'unknown',
      haircutPct: 0,
      creditUsd: null,
      reasons: ['CoinGecko no tiene precio o liquidez para este token. No lo aceptes.'],
      attribution: 'Data by CoinGecko',
    }
  }

  let verdict: Verdict = 'accept'
  let haircut = 0.5 // swap fee + small slippage buffer
  const liq = facts.liquidityUsd

  if (liq < 10_000) {
    verdict = 'reject'
    reasons.push(`Liquidez muy baja ($${Math.round(liq).toLocaleString('en-US')}): no podrás convertirlo a USDC.`)
  } else if (liq < 100_000) {
    haircut += 2.5
    reasons.push(`Liquidez moderada ($${Math.round(liq).toLocaleString('en-US')}): aplica descuento.`)
  }

  // Price impact estimate: roughly proportional to payment size vs pool depth (constant-product, both sides).
  if (amountUsd > 0) {
    const impactPct = (amountUsd / liq) * 100 * 2
    if (impactPct > 10) {
      verdict = 'reject'
      reasons.push(`El pago movería el precio ~${impactPct.toFixed(1)}%.`)
    } else if (impactPct > 0.5) {
      haircut += impactPct
      reasons.push(`Impacto estimado en precio: ~${impactPct.toFixed(1)}%.`)
    }
  }

  if (isSet(facts.freezeAuthority)) {
    verdict = 'reject'
    reasons.push('El emisor puede congelar este token (freeze authority).')
  }
  if (isSet(facts.mintAuthority)) {
    haircut += 2
    reasons.push('El emisor puede crear más tokens (mint authority).')
  }
  if (typeof facts.top10Pct === 'number' && facts.top10Pct > 80) {
    haircut += 2
    reasons.push(`Los 10 mayores holders tienen ${facts.top10Pct.toFixed(0)}% del suministro.`)
  }
  if (typeof facts.gtScore === 'number' && facts.gtScore < 30) {
    haircut += 2
    reasons.push(`GT Score bajo (${facts.gtScore.toFixed(0)}/100).`)
  }

  if (verdict !== 'reject' && haircut > 1) verdict = 'accept_with_discount'
  if (verdict !== 'reject' && haircut >= 15) {
    verdict = 'reject'
    reasons.push('Demasiados factores de riesgo juntos.')
  }
  if (reasons.length === 0) reasons.push('Liquidez profunda y sin señales de riesgo.')

  const haircutPct = verdict === 'reject' ? 100 : Math.round(haircut * 10) / 10
  return {
    ...facts,
    verdict,
    haircutPct,
    creditUsd: amountUsd > 0 && verdict !== 'reject' ? amountUsd * (1 - haircutPct / 100) : null,
    reasons,
    attribution: 'Data by CoinGecko',
  }
}

const num = (v: unknown): number | null => {
  const n = typeof v === 'string' ? parseFloat(v) : typeof v === 'number' ? v : NaN
  return Number.isFinite(n) ? n : null
}

/** Pulls token facts from CoinGecko on-chain endpoints (requires an API key). */
export async function fetchTokenFacts(mint: string, cg: CoinGeckoFetcher): Promise<TokenFacts> {
  const facts: TokenFacts = { mint }
  const [token, info] = await Promise.all([
    cg(`/onchain/networks/solana/tokens/${mint}`).catch(() => null),
    cg(`/onchain/networks/solana/tokens/${mint}/info`).catch(() => null),
  ])
  const ta = (token as { data?: { attributes?: Record<string, unknown> } } | null)?.data?.attributes
  if (ta) {
    facts.name = (ta.name as string) ?? undefined
    facts.symbol = (ta.symbol as string) ?? undefined
    facts.priceUsd = num(ta.price_usd)
    facts.liquidityUsd = num(ta.total_reserve_in_usd)
    facts.volume24hUsd = num((ta.volume_usd as Record<string, unknown> | undefined)?.h24)
  }
  const ia = (info as { data?: { attributes?: Record<string, unknown> } } | null)?.data?.attributes
  if (ia) {
    facts.gtScore = num(ia.gt_score)
    facts.mintAuthority = (ia.mint_authority as string) ?? null
    facts.freezeAuthority = (ia.freeze_authority as string) ?? null
    const holders = ia.holders as { count?: unknown; distribution_percentage?: Record<string, unknown> } | undefined
    facts.holders = num(holders?.count)
    facts.top10Pct = num(holders?.distribution_percentage?.top_10)
    if (!facts.name) facts.name = (ia.name as string) ?? undefined
    if (!facts.symbol) facts.symbol = (ia.symbol as string) ?? undefined
  }
  return facts
}

/** Batch on-chain prices (USD) for Solana mints. */
export async function fetchOnchainPrices(mints: string[], cg: CoinGeckoFetcher): Promise<Record<string, number>> {
  if (mints.length === 0) return {}
  const json = (await cg(`/onchain/simple/networks/solana/token_price/${mints.slice(0, 30).join(',')}`)) as {
    data?: { attributes?: { token_prices?: Record<string, string> } }
  }
  const out: Record<string, number> = {}
  for (const [k, v] of Object.entries(json?.data?.attributes?.token_prices ?? {})) {
    const n = parseFloat(v)
    if (Number.isFinite(n)) out[k] = n
  }
  return out
}
