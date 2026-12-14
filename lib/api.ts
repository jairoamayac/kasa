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

/* ---------- Seeker ecosystem (.skr names, Seeker Genesis Token badge) ---------- */

async function apiJson(path: string, init?: RequestInit): Promise<{ status: number; body: Record<string, unknown> }> {
  if (!AppConfig.apiUrl) throw new Error('Kasa API no configurada')
  const res = await fetch(`${AppConfig.apiUrl}${path}`, {
    ...init,
    headers: { accept: 'application/json', 'content-type': 'application/json', ...(init?.headers ?? {}) },
  })
  let body: Record<string, unknown> = {}
  try {
    body = (await res.json()) as Record<string, unknown>
  } catch {
    // empty body
  }
  return { status: res.status, body }
}

export const isSkrName = (v: string) => /^[^\s./]{1,63}\.skr$/i.test(v.trim())

/**
 * Forward .skr resolution for PAYMENTS. Never cached: callers resolve again right before signing.
 * Returns null when the name is not registered; throws when the lookup itself failed.
 */
export async function resolveSkr(name: string): Promise<string | null> {
  const { status, body } = await apiJson(`/skr/resolve?name=${encodeURIComponent(name.trim().toLowerCase())}`, { cache: 'no-store' })
  if (status === 200 && typeof body.address === 'string') return body.address
  if (status === 404 && body.error === 'not registered') return null
  if (status === 400) throw new Error('Nombre .skr inválido')
  throw new Error('No se pudo consultar el nombre .skr. Intenta de nuevo.')
}

/** Reverse lookup for DISPLAY only: the wallet's own primary .skr name, or null. */
export async function reverseSkr(address: string): Promise<string | null> {
  const { status, body } = await apiJson(`/skr/reverse?address=${address}`)
  if (status !== 200) throw new Error('Seeker ID no disponible')
  return typeof body.domain === 'string' ? body.domain : null
}

export interface SeekerChallenge {
  payload: {
    chainId: 'solana:mainnet'
    domain: string
    expirationTime: string
    issuedAt: string
    nonce: string
    statement: string
    uri: string
    version: '1'
  }
  token: string
}

export async function seekerChallenge(): Promise<SeekerChallenge> {
  const { status, body } = await apiJson('/seeker/challenge', { method: 'POST' })
  if (status !== 200) throw new Error(String(body.error ?? 'Verificación Seeker no disponible'))
  return body as unknown as SeekerChallenge
}

export async function seekerVerify(input: {
  address: string
  token: string
  signature: number[]
  signedMessage: number[]
}): Promise<{ verified: boolean; devices: number }> {
  const { status, body } = await apiJson('/seeker/verify', { method: 'POST', body: JSON.stringify(input) })
  if (status === 503) throw new Error('La verificación Seeker todavía no está activa en el servidor.')
  if (status !== 200) throw new Error(String(body.error ?? 'No se pudo verificar'))
  return { verified: !!body.verified, devices: Number(body.devices ?? 0) }
}
