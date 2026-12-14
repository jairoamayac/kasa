import { VersionedTransaction } from '@solana/web3.js'
import { AppConfig } from '@/constants/app-config'
import { parseJupiterEarnTokens, Vault } from '@/shared/yield'
import { toBaseUnits } from '@/shared/crosschain'
import { t } from '@/shared/i18n'

/** Jupiter Lend Earn (mainnet). The lite host works without an API key. */
const LEND = process.env.EXPO_PUBLIC_JUPITER_LEND_API ?? 'https://lite-api.jup.ag/lend/v1'

async function getJson(url: string, init?: RequestInit): Promise<unknown> {
  const res = await fetch(url, { ...init, headers: { accept: 'application/json', 'content-type': 'application/json', ...(init?.headers ?? {}) } })
  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error((body as { error?: string; message?: string }).error ?? (body as { message?: string }).message ?? `HTTP ${res.status}`)
  return body
}

/** Executable vaults (Jupiter Lend) + read-only comparison (DefiLlama via the Kasa API, when configured). */
export async function fetchVaults(): Promise<Vault[]> {
  if (AppConfig.apiUrl) {
    try {
      const j = (await getJson(`${AppConfig.apiUrl}/yields`)) as { vaults?: Vault[] }
      if (j.vaults?.length) return j.vaults
    } catch {
      // fall back to direct
    }
  }
  return parseJupiterEarnTokens(await getJson(`${LEND}/earn/tokens`))
}

export interface EarnPosition {
  assetMint: string
  symbol: string
  underlyingUi: number
}

export async function fetchPositions(owner: string): Promise<EarnPosition[]> {
  const json = (await getJson(`${LEND}/earn/positions?users=${owner}`)) as {
    token?: { assetAddress?: string; asset?: { symbol?: string; decimals?: number }; decimals?: number }
    underlyingAssets?: string
  }[]
  return (Array.isArray(json) ? json : [])
    .map((p) => {
      const decimals = p.token?.asset?.decimals ?? p.token?.decimals ?? 6
      return {
        assetMint: p.token?.assetAddress ?? '',
        symbol: p.token?.asset?.symbol ?? '',
        underlyingUi: Number(p.underlyingAssets ?? 0) / 10 ** decimals,
      }
    })
    .filter((p) => p.assetMint && p.underlyingUi > 0)
}

async function earnTx(kind: 'deposit' | 'withdraw', asset: string, signer: string, amountUi: number, decimals = 6) {
  const json = (await getJson(`${LEND}/earn/${kind}`, {
    method: 'POST',
    body: JSON.stringify({ asset, signer, amount: toBaseUnits(amountUi.toFixed(decimals), decimals) }),
  })) as { transaction?: string }
  if (!json.transaction) throw new Error(t('Jupiter Lend no devolvió transacción', 'Jupiter Lend returned no transaction'))
  const bytes = Uint8Array.from(globalThis.atob(json.transaction), (c) => c.charCodeAt(0))
  return VersionedTransaction.deserialize(bytes)
}

export const buildEarnDeposit = (asset: string, signer: string, amountUi: number) => earnTx('deposit', asset, signer, amountUi)
export const buildEarnWithdraw = (asset: string, signer: string, amountUi: number) => earnTx('withdraw', asset, signer, amountUi)
