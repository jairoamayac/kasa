import {
  Connection,
  Keypair,
  LAMPORTS_PER_SOL,
  PublicKey,
  TransactionInstruction,
  TransactionMessage,
  VersionedTransaction,
} from '@solana/web3.js'
import {
  createAssociatedTokenAccountIdempotentInstruction,
  createTransferCheckedInstruction,
  getAssociatedTokenAddressSync,
  TOKEN_2022_PROGRAM_ID,
} from '@solana/spl-token'
import { createMemoInstruction } from '@solana/spl-memo'
import { AppConfig, type StableMint } from '@/constants/app-config'

/** Solana Pay transfer-request URL (spec: https://docs.solanapay.com/spec). */
export function buildSolanaPayUrl(params: {
  recipient: PublicKey
  amount: number
  splToken: string
  reference: PublicKey
  label: string
  message: string
  memo?: string
}): string {
  const q = new URLSearchParams()
  q.set('amount', params.amount.toFixed(6).replace(/\.?0+$/, ''))
  q.set('spl-token', params.splToken)
  q.set('reference', params.reference.toBase58())
  q.set('label', params.label)
  q.set('message', params.message)
  if (params.memo) q.set('memo', params.memo)
  return `solana:${params.recipient.toBase58()}?${q.toString()}`
}

export function newReference(): PublicKey {
  return Keypair.generate().publicKey
}

export interface FoundPayment {
  signature: string
  receivedUi: number
}

/**
 * Looks for a confirmed transaction that includes `reference` and credited `recipient`'s token account.
 * Returns null while not found. Validates the received amount from token balance deltas.
 */
export async function findPayment(
  connection: Connection,
  reference: PublicKey,
  recipient: PublicKey,
  mint: string,
): Promise<FoundPayment | null> {
  const sigs = await connection.getSignaturesForAddress(reference, { limit: 5 }, 'confirmed')
  for (const s of sigs) {
    if (s.err) continue
    const tx = await connection.getParsedTransaction(s.signature, {
      commitment: 'confirmed',
      maxSupportedTransactionVersion: 0,
    })
    if (!tx?.meta) continue
    const owner = recipient.toBase58()
    const pre = tx.meta.preTokenBalances?.find((b) => b.mint === mint && b.owner === owner)
    const post = tx.meta.postTokenBalances?.find((b) => b.mint === mint && b.owner === owner)
    const before = pre?.uiTokenAmount.uiAmount ?? 0
    const after = post?.uiTokenAmount.uiAmount ?? 0
    const received = after - before
    if (received > 0) return { signature: s.signature, receivedUi: received }
  }
  return null
}

/** Builds an SPL stablecoin transfer (creates the recipient ATA if needed) with an optional memo. */
export async function buildStableTransfer(
  connection: Connection,
  from: PublicKey,
  to: PublicKey,
  stable: StableMint,
  amountUi: number,
  memo?: string,
): Promise<{ tx: VersionedTransaction; minContextSlot: number; blockhash: string; lastValidBlockHeight: number }> {
  const mint = new PublicKey(stable.mint)
  const fromAta = getAssociatedTokenAddressSync(mint, from, true)
  const toAta = getAssociatedTokenAddressSync(mint, to, true)
  const raw = BigInt(Math.round(amountUi * 10 ** stable.decimals))
  const ixs: TransactionInstruction[] = [
    createAssociatedTokenAccountIdempotentInstruction(from, toAta, to, mint),
    createTransferCheckedInstruction(fromAta, mint, toAta, from, raw, stable.decimals),
  ]
  if (memo) ixs.push(createMemoInstruction(memo, [from]))
  const {
    context: { slot: minContextSlot },
    value: { blockhash, lastValidBlockHeight },
  } = await connection.getLatestBlockhashAndContext()
  const message = new TransactionMessage({ payerKey: from, recentBlockhash: blockhash, instructions: ixs }).compileToV0Message()
  return { tx: new VersionedTransaction(message), minContextSlot, blockhash, lastValidBlockHeight }
}

export interface WalletBalances {
  sol: number
  tokens: { mint: string; amount: number; decimals: number }[]
}

export async function getBalances(connection: Connection, owner: PublicKey): Promise<WalletBalances> {
  const [lamports, parsed] = await Promise.all([
    connection.getBalance(owner, 'confirmed'),
    connection.getParsedTokenAccountsByOwner(owner, {
      programId: new PublicKey('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'),
    }),
  ])
  const tokens = parsed.value
    .map((a) => {
      const info = a.account.data.parsed?.info
      return {
        mint: String(info?.mint ?? ''),
        amount: Number(info?.tokenAmount?.uiAmount ?? 0),
        decimals: Number(info?.tokenAmount?.decimals ?? 0),
      }
    })
    .filter((t) => t.amount > 0)
  return { sol: lamports / LAMPORTS_PER_SOL, tokens }
}

export function explorerTx(signature: string, networkId: string): string {
  const cluster = networkId === 'solana:devnet' ? '?cluster=devnet' : ''
  return `https://explorer.solana.com/tx/${signature}${cluster}`
}

export function isValidSolanaAddress(a: string): boolean {
  try {
    return new PublicKey(a).toBytes().length === 32
  } catch {
    return false
  }
}

/**
 * The wallet's Token-2022 accounts on MAINNET (Seeker Genesis Tokens live only there), whatever
 * network the app is on. Sent to the Kasa API as an untrusted hint: the server re-reads each one.
 */
export async function listToken2022Accounts(owner: PublicKey): Promise<string[]> {
  const mainnet = AppConfig.networks.find((n) => n.id === 'solana:mainnet')!
  const conn = new Connection(mainnet.url, 'confirmed')
  // The public mainnet RPC drops or rate-limits requests often enough to matter on a phone; a
  // failure here is a flaky network, not a verdict, so retry briefly before giving up.
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await conn.getTokenAccountsByOwner(owner, { programId: TOKEN_2022_PROGRAM_ID })
      return res.value.map((a) => a.pubkey.toBase58()).slice(0, 40)
    } catch (e) {
      if (attempt >= 2) throw e
      await new Promise((r) => setTimeout(r, 600 * (attempt + 1)))
    }
  }
}
