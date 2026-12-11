import { AppConfig } from '@/constants/app-config'
import { buildRatesSnapshot, RatesSnapshot } from '@/shared/rates'
import type { TokenCheckResult } from '@/shared/token-check'

async function getJson(url: string): Promise<unknown> {
  const res = await fetch(url, { headers: { accept: 'application/json' } })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return res.json()
}

/**
 * Rates come from the Kasa API (CoinGecko key stays server-side).
 * If the API is not configured or unreachable, fall back to keyless public endpoints
 * so the app still works offline-of-backend (no API key ever ships in the APK).
 */
export async function fetchRates(country: string): Promise<RatesSnapshot & { via: 'api' | 'public' }> {
  if (AppConfig.apiUrl) {
    try {
      const snap = (await getJson(`${AppConfig.apiUrl}/rates?cc=${country}`)) as RatesSnapshot
      return { ...snap, via: 'api' }
    } catch {
      // fall through to public mode
    }
  }
  const snap = await buildRatesSnapshot(country, {
    cg: (path) => getJson(`https://api.coingecko.com/api/v3${path}`),
    fetchJson: (url) => getJson(url),
  })
  return { ...snap, via: 'public' }
}

export async function checkToken(mint: string, amountUsd: number): Promise<TokenCheckResult> {
  if (!AppConfig.apiUrl) {
    throw new Error('El escáner de tokens necesita la Kasa API (CoinGecko on-chain requiere clave). Configura EXPO_PUBLIC_KASA_API_URL.')
  }
  const json = (await getJson(
    `${AppConfig.apiUrl}/token-check?mint=${encodeURIComponent(mint)}&amount=${amountUsd}`,
  )) as TokenCheckResult & { error?: string }
  if (json.error) throw new Error(json.error)
  return json
}

export async function fetchPrices(mints: string[]): Promise<Record<string, number>> {
  if (!AppConfig.apiUrl || mints.length === 0) return {}
  try {
    const json = (await getJson(`${AppConfig.apiUrl}/prices?mints=${mints.join(',')}`)) as {
      prices?: Record<string, number>
    }
    return json.prices ?? {}
  } catch {
    return {}
  }
}
