import { DUAL_MODE_THRESHOLD, getCountry, RateSource, SUPPLIER_CURRENCIES } from './countries'

export type JsonFetcher = (url: string, init?: { headers?: Record<string, string> }) => Promise<unknown>

/** Fetches CoinGecko paths (e.g. "/simple/price?..."); the implementation decides base URL and API key. */
export type CoinGeckoFetcher = (path: string) => Promise<unknown>

export interface RatePoint {
  rate: number // units of local currency per 1 USD
  source: string
  ts: string
}

export interface StablePeg {
  usd: number
  change24h: number
}

export interface RatesSnapshot {
  country: string
  currency: string
  official: RatePoint | null
  market: RatePoint | null
  gap: number | null // market / official - 1
  mode: 'dual' | 'inflation'
  /** USD -> supplier currency (units of currency per 1 USD), from CoinGecko. */
  fx: Record<string, number>
  pegs: { usdc: StablePeg | null; usdt: StablePeg | null }
  attribution: string
  fetchedAt: string
}

const SOURCE_LABELS: Record<RateSource, string> = {
  coingecko: 'CoinGecko',
  'dolarapi-ve-oficial': 'BCV (vía DolarApi)',
  'dolarapi-ve-paralelo': 'Paralelo (vía DolarApi)',
  criptoya: 'CriptoYa (mediana P2P)',
  yadio: 'Yadio (P2P)',
}

export function median(values: number[]): number | null {
  const v = values.filter((x) => Number.isFinite(x) && x > 0).sort((a, b) => a - b)
  if (v.length === 0) return null
  const mid = Math.floor(v.length / 2)
  return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2
}

export function computeGap(official: number | null | undefined, market: number | null | undefined): number | null {
  if (!official || !market) return null
  return market / official - 1
}

export function modeForGap(gap: number | null): 'dual' | 'inflation' {
  return gap !== null && gap > DUAL_MODE_THRESHOLD ? 'dual' : 'inflation'
}

/** Parses CriptoYa `/api/usdt/{fiat}/1` -> median of totalAsk across venues. */
export function parseCriptoYa(json: unknown): number | null {
  if (!json || typeof json !== 'object') return null
  const asks: number[] = []
  for (const venue of Object.values(json as Record<string, unknown>)) {
    if (venue && typeof venue === 'object') {
      const v = venue as Record<string, unknown>
      const ask = Number(v.totalAsk ?? v.ask)
      if (Number.isFinite(ask) && ask > 0) asks.push(ask)
    }
  }
  return median(asks)
}

/** Parses Yadio `/exrates/USD` -> rate for currency. */
export function parseYadio(json: unknown, currency: string): number | null {
  const usd = (json as { USD?: Record<string, unknown> } | null)?.USD
  const r = Number(usd?.[currency.toUpperCase()])
  return Number.isFinite(r) && r > 0 ? r : null
}

/** Parses DolarApi Venezuela `/v1/dolares` -> promedio for a fuente. */
export function parseDolarApiVe(json: unknown, fuente: 'oficial' | 'paralelo'): number | null {
  if (!Array.isArray(json)) return null
  const row = json.find((r) => r && (r as { fuente?: string }).fuente === fuente) as { promedio?: number } | undefined
  const r = Number(row?.promedio)
  return Number.isFinite(r) && r > 0 ? r : null
}

async function safe<T>(p: Promise<T>): Promise<T | null> {
  try {
    return await p
  } catch {
    return null
  }
}

export interface RatesDeps {
  cg: CoinGeckoFetcher
  fetchJson: JsonFetcher
}

/**
 * Builds a full rates snapshot for a country:
 * - official/reference rate (CoinGecko USDC price in local fiat, or BCV for Venezuela)
 * - market rate (P2P: CriptoYa / Yadio / DolarApi paralelo)
 * - supplier FX (CNY, EUR, TRY, AED, INR, HKD) and stablecoin pegs, all from CoinGecko
 */
export async function buildRatesSnapshot(countryCode: string, deps: RatesDeps): Promise<RatesSnapshot> {
  const country = getCountry(countryCode)
  const now = new Date().toISOString()
  const vs = Array.from(new Set(['usd', country.fiat, ...SUPPLIER_CURRENCIES])).join(',')

  const [cgSimple, dolarVe, criptoya, yadio] = await Promise.all([
    safe(deps.cg(`/simple/price?ids=usd-coin,tether&vs_currencies=${vs}&include_24hr_change=true`)),
    country.official.startsWith('dolarapi') || country.market.startsWith('dolarapi')
      ? safe(deps.fetchJson('https://ve.dolarapi.com/v1/dolares'))
      : Promise.resolve(null),
    country.market === 'criptoya'
      ? safe(deps.fetchJson(`https://criptoya.com/api/usdt/${country.fiat}/1`))
      : Promise.resolve(null),
    country.market === 'yadio' ? safe(deps.fetchJson('https://api.yadio.io/exrates/USD')) : Promise.resolve(null),
  ])

  const usdc = (cgSimple as Record<string, Record<string, number>> | null)?.['usd-coin'] ?? null
  const usdt = (cgSimple as Record<string, Record<string, number>> | null)?.['tether'] ?? null

  const pick = (src: RateSource): number | null => {
    switch (src) {
      case 'coingecko': {
        const r = usdc?.[country.fiat]
        return typeof r === 'number' && r > 0 ? r : null
      }
      case 'dolarapi-ve-oficial':
        return parseDolarApiVe(dolarVe, 'oficial')
      case 'dolarapi-ve-paralelo':
        return parseDolarApiVe(dolarVe, 'paralelo')
      case 'criptoya':
        return parseCriptoYa(criptoya)
      case 'yadio':
        return parseYadio(yadio, country.currency)
    }
  }

  const officialRate = pick(country.official)
  let marketRate = pick(country.market)
  let marketSource: RateSource = country.market
  // Fallback: if the preferred market source failed, try Yadio for non-Yadio countries.
  if (!marketRate && country.market !== 'yadio') {
    const y = await safe(deps.fetchJson('https://api.yadio.io/exrates/USD'))
    marketRate = parseYadio(y, country.currency)
    if (marketRate) marketSource = 'yadio'
  }

  const fx: Record<string, number> = { usd: 1 }
  for (const c of SUPPLIER_CURRENCIES) {
    const r = usdc?.[c]
    if (typeof r === 'number' && r > 0) fx[c] = c === 'usd' ? 1 : r / (usdc?.usd || 1)
  }

  const gap = computeGap(officialRate, marketRate)
  const peg = (row: Record<string, number> | null): StablePeg | null =>
    row && typeof row.usd === 'number' ? { usd: row.usd, change24h: Number(row.usd_24h_change ?? 0) } : null

  return {
    country: country.code,
    currency: country.currency,
    official: officialRate ? { rate: officialRate, source: SOURCE_LABELS[country.official], ts: now } : null,
    market: marketRate ? { rate: marketRate, source: SOURCE_LABELS[marketSource], ts: now } : null,
    gap,
    mode: modeForGap(gap),
    fx,
    pegs: { usdc: peg(usdc), usdt: peg(usdt) },
    attribution: 'Price data by CoinGecko',
    fetchedAt: now,
  }
}
