import { Buffer } from 'buffer'
import {
  AddressLookupTableAccount,
  Connection,
  PublicKey,
  TransactionInstruction,
  TransactionMessage,
  VersionedTransaction,
} from '@solana/web3.js'
import {
  hexToBytes,
  parseRelayQuote,
  ParsedRelayQuote,
  PayoutRoute,
  RELAY_SOLANA_CHAIN_ID,
  toBaseUnits,
} from '@/shared/crosschain'

const RELAY = process.env.EXPO_PUBLIC_RELAY_API ?? 'https://api.relay.link'
const MAINNET_USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'

/** Quote: supplier receives exactly `amountUi` of the route's stablecoin; merchant pays in Solana USDC. */
export async function quotePayout(user: string, route: PayoutRoute, recipient: string, amountUi: number): Promise<ParsedRelayQuote> {
  const res = await fetch(`${RELAY}/quote/v2`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      user,
      recipient,
      originChainId: RELAY_SOLANA_CHAIN_ID,
      destinationChainId: route.chainId,
      originCurrency: MAINNET_USDC,
      destinationCurrency: route.currency,
      amount: toBaseUnits(amountUi.toFixed(6), route.decimals),
      tradeType: 'EXACT_OUTPUT',
    }),
  })
  return parseRelayQuote(await res.json())
}

export async function buildRelayTx(
  connection: Connection,
  payer: PublicKey,
  quote: ParsedRelayQuote,
): Promise<{ tx: VersionedTransaction; minContextSlot: number; blockhash: string; lastValidBlockHeight: number }> {
  const instructions = quote.instructions.map(
    (ix) =>
      new TransactionInstruction({
        programId: new PublicKey(ix.programId),
        keys: ix.keys.map((k) => ({ pubkey: new PublicKey(k.pubkey), isSigner: k.isSigner, isWritable: k.isWritable })),
        data: Buffer.from(hexToBytes(ix.data)),
      }),
  )
  const tables = (
    await Promise.all(quote.addressLookupTableAddresses.map((a) => connection.getAddressLookupTable(new PublicKey(a))))
  )
    .map((r) => r.value)
    .filter((v): v is AddressLookupTableAccount => !!v)
  const {
    context: { slot: minContextSlot },
    value: { blockhash, lastValidBlockHeight },
  } = await connection.getLatestBlockhashAndContext()
  const message = new TransactionMessage({ payerKey: payer, recentBlockhash: blockhash, instructions }).compileToV0Message(tables)
  return { tx: new VersionedTransaction(message), minContextSlot, blockhash, lastValidBlockHeight }
}

export type RelayStatus = 'waiting' | 'depositing' | 'pending' | 'submitted' | 'success' | 'failure' | 'refund' | 'unknown'

export async function relayStatus(requestId: string): Promise<{ status: RelayStatus; destTx?: string }> {
  const res = await fetch(`${RELAY}/intents/status/v3?requestId=${encodeURIComponent(requestId)}`)
  if (!res.ok) return { status: 'unknown' }
  const j = (await res.json()) as { status?: RelayStatus; txHashes?: string[] }
  return { status: j.status ?? 'unknown', destTx: j.txHashes?.[j.txHashes.length - 1] }
}

/** Polls until settled (success/refund) or timeout. */
export async function waitForRelay(requestId: string, timeoutMs = 120_000): Promise<{ status: RelayStatus; destTx?: string }> {
  const start = Date.now()
  let last: { status: RelayStatus; destTx?: string } = { status: 'unknown' }
  while (Date.now() - start < timeoutMs) {
    last = await relayStatus(requestId).catch(() => last)
    if (last.status === 'success' || last.status === 'refund') return last
    await new Promise((r) => setTimeout(r, 3000))
  }
  return last
}

export function destExplorer(route: PayoutRoute, tx: string): string {
  switch (route.chainId) {
    case 728126428:
      return `https://tronscan.org/#/transaction/${tx.replace(/^0x/, '')}`
    case 56:
      return `https://bscscan.com/tx/${tx}`
    case 137:
      return `https://polygonscan.com/tx/${tx}`
    case 8453:
      return `https://basescan.org/tx/${tx}`
    default:
      return `https://etherscan.io/tx/${tx}`
  }
}
