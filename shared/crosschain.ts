/**
 * Cross-chain supplier payouts: the merchant pays from Solana USDC and the supplier receives
 * the *exact* invoice amount in the stablecoin and network they ask for (most often USDT on Tron or BNB Chain).
 * Routing via Relay (https://docs.relay.link), EXACT_OUTPUT so the supplier never gets short-paid.
 */
import type { AddressNetwork } from './address'
import { t } from './i18n'

export const RELAY_SOLANA_CHAIN_ID = 792703809

export interface PayoutRoute {
  id: string
  label: string
  network: AddressNetwork
  chainId: number
  currency: string
  symbol: 'USDT' | 'USDC'
  decimals: number
}

/** Verified with live Relay quotes on 2026-12-11 (Solana USDC → each). */
export const PAYOUT_ROUTES: PayoutRoute[] = [
  { id: 'tron-usdt', label: 'USDT · Tron (TRC20)', network: 'tron', chainId: 728126428, currency: 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t', symbol: 'USDT', decimals: 6 },
  { id: 'bsc-usdt', label: 'USDT · BNB Chain (BEP20)', network: 'evm', chainId: 56, currency: '0x55d398326f99059ff775485246999027b3197955', symbol: 'USDT', decimals: 18 },
  { id: 'polygon-usdt', label: 'USDT · Polygon', network: 'evm', chainId: 137, currency: '0xc2132D05D31c914a87C6611C10748AEb04B58e8F', symbol: 'USDT', decimals: 6 },
  { id: 'base-usdc', label: 'USDC · Base', network: 'evm', chainId: 8453, currency: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913', symbol: 'USDC', decimals: 6 },
  { id: 'ethereum-usdt', label: 'USDT · Ethereum (ERC20)', network: 'evm', chainId: 1, currency: '0xdAC17F958D2ee523a2206206994597C13D831ec7', symbol: 'USDT', decimals: 6 },
]

export function routesFor(network: AddressNetwork): PayoutRoute[] {
  return PAYOUT_ROUTES.filter((r) => r.network === network)
}

export function getRoute(id?: string): PayoutRoute | undefined {
  return PAYOUT_ROUTES.find((r) => r.id === id)
}

/** Decimal string/number → integer base-unit string, without float error (handles 18 decimals). */
export function toBaseUnits(amount: number | string, decimals: number): string {
  const s = typeof amount === 'number' ? amount.toFixed(Math.min(decimals, 12)) : amount.trim()
  if (!/^\d+(\.\d+)?$/.test(s)) throw new Error(t('Monto inválido: {s}', 'Invalid amount: {s}', { s }))
  const [int, frac = ''] = s.split('.')
  const padded = (frac + '0'.repeat(decimals)).slice(0, decimals)
  const joined = (int + padded).replace(/^0+(?=\d)/, '')
  return joined === '' ? '0' : joined
}

export interface RelayInstruction {
  programId: string
  keys: { pubkey: string; isSigner: boolean; isWritable: boolean }[]
  /** Hex-encoded instruction data. */
  data: string
}

export interface ParsedRelayQuote {
  requestId: string | null
  instructions: RelayInstruction[]
  addressLookupTableAddresses: string[]
  /** USDC the merchant sends (UI units). */
  sendUi: number
  /** Amount the supplier receives (UI units). */
  receiveUi: number
  feesUsd: number
  timeEstimateSec: number | null
  checkEndpoint: string | null
}

const n = (v: unknown) => {
  const x = typeof v === 'string' ? parseFloat(v) : typeof v === 'number' ? v : NaN
  return Number.isFinite(x) ? x : 0
}

interface RelayQuoteJson {
  message?: string
  errorCode?: string
  steps?: {
    id?: string
    kind?: string
    requestId?: string
    items?: { data?: { instructions?: RelayInstruction[]; addressLookupTableAddresses?: string[] }; check?: { endpoint?: string } }[]
  }[]
  fees?: Record<string, { amountUsd?: string } | undefined>
  details?: {
    currencyIn?: { amountFormatted?: string }
    currencyOut?: { amountFormatted?: string }
    timeEstimate?: number
  }
}

/** Extracts the single Solana transaction step of a Relay quote. Throws with Relay's message on errors. */
export function parseRelayQuote(json: unknown): ParsedRelayQuote {
  const q = json as RelayQuoteJson
  if (!q?.steps?.length) throw new Error(q?.message ?? t('Relay no devolvió una ruta', 'Relay returned no route'))
  const txSteps = q.steps.filter((s) => s.kind === 'transaction')
  if (txSteps.length !== 1 || (txSteps[0].items?.length ?? 0) !== 1) {
    throw new Error(t('Ruta con varios pasos: no soportada en Kasa todavía', 'Multi-step route: not supported in Kasa yet'))
  }
  const step = txSteps[0]
  const item = step.items![0]
  const instructions = item.data?.instructions ?? []
  if (!instructions.length) throw new Error(t('La ruta no trae instrucciones de Solana', 'The route has no Solana instructions'))
  const feesUsd = ['gas', 'relayer', 'app'].reduce((s, k) => s + n(q.fees?.[k]?.amountUsd), 0)
  return {
    requestId: step.requestId ?? null,
    instructions,
    addressLookupTableAddresses: item.data?.addressLookupTableAddresses ?? [],
    sendUi: n(q.details?.currencyIn?.amountFormatted),
    receiveUi: n(q.details?.currencyOut?.amountFormatted),
    feesUsd,
    timeEstimateSec: q.details?.timeEstimate ?? null,
    checkEndpoint: item.check?.endpoint ?? null,
  }
}

export function hexToBytes(hex: string): Uint8Array {
  const clean = hex.startsWith('0x') ? hex.slice(2) : hex
  if (clean.length % 2 !== 0 || /[^0-9a-fA-F]/.test(clean)) throw new Error(t('hex inválido', 'invalid hex'))
  const out = new Uint8Array(clean.length / 2)
  for (let i = 0; i < out.length; i++) out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16)
  return out
}
