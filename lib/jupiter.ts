import { VersionedTransaction } from '@solana/web3.js'
import { t } from '@/shared/i18n'

/**
 * "Proteger" / "Invertir": swaps through Jupiter (mainnet only; Jupiter does not route on devnet).
 * Uses the public lite endpoint (no key). Returns an unsigned transaction for the wallet to sign via MWA.
 */
const JUP = process.env.EXPO_PUBLIC_JUPITER_API ?? 'https://lite-api.jup.ag/swap/v1'

export interface SwapQuote {
  inAmount: string
  outAmount: string
  priceImpactPct: string
  raw: unknown
}

export async function quoteSwap(
  inputMint: string,
  outputMint: string,
  amountRaw: bigint,
  slippageBps = 50,
): Promise<SwapQuote> {
  const url = `${JUP}/quote?inputMint=${inputMint}&outputMint=${outputMint}&amount=${amountRaw.toString()}&slippageBps=${slippageBps}`
  const res = await fetch(url)
  if (!res.ok) throw new Error(`Jupiter quote ${res.status}`)
  const json = (await res.json()) as { inAmount: string; outAmount: string; priceImpactPct: string; error?: string }
  if (json.error) throw new Error(json.error)
  return { inAmount: json.inAmount, outAmount: json.outAmount, priceImpactPct: json.priceImpactPct, raw: json }
}

export async function buildSwapTx(quote: SwapQuote, userPublicKey: string): Promise<VersionedTransaction> {
  const res = await fetch(`${JUP}/swap`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      quoteResponse: quote.raw,
      userPublicKey,
      wrapAndUnwrapSol: true,
      dynamicComputeUnitLimit: true,
    }),
  })
  if (!res.ok) throw new Error(`Jupiter swap ${res.status}`)
  const json = (await res.json()) as { swapTransaction?: string; error?: string }
  if (!json.swapTransaction) throw new Error(json.error ?? t('Jupiter no devolvió transacción', 'Jupiter returned no transaction'))
  const bytes = Uint8Array.from(globalThis.atob(json.swapTransaction), (c) => c.charCodeAt(0))
  return VersionedTransaction.deserialize(bytes)
}
