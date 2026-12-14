/**
 * Seeker Genesis Token lookup that works from a Cloudflare Worker.
 *
 * Public RPCs refuse indexed calls (getTokenAccountsByOwner) from Cloudflare, so the phone, which
 * can make that call from its own IP, sends the addresses of its Token-2022 accounts as a HINT.
 * The hint is never trusted: this module re-reads every account with plain getMultipleAccounts and
 * keeps one only if (1) it is owned by the Token-2022 program, (2) it decodes as an initialized
 * token account whose owner is the verified address and whose balance is > 0, and (3) its mint
 * decodes as a Seeker Genesis Token mint (@solana-mobile/skr-genesis-token). A forged hint can only
 * make the answer "false", never "true".
 *
 * With a keyed RPC (SOLANA_RPC_URL_SECRET) the hint is unnecessary and the package's own indexed
 * lookup is used.
 */
import { getSeekerGenesisTokens, isSeekerGenesisTokenMint, TOKEN_2022_PROGRAM_ADDRESS } from '@solana-mobile/skr-genesis-token'
import { address, getAddressDecoder, getBase58Encoder, getBase64Encoder, type Address, type Rpc, type GetMultipleAccountsApi, type GetTokenAccountsByOwnerApi } from '@solana/kit'
import { decodeTokenAccount, sameBytes } from '../../shared/token-account'

export const MAX_HINTS = 40

export interface SgtResult {
  devices: number
  mints: string[]
  method: 'indexed' | 'hinted'
}

export async function findSgtWithHints(rpc: Rpc<GetMultipleAccountsApi>, owner: string, hints: string[]): Promise<SgtResult> {
  const ownerBytes = getBase58Encoder().encode(owner)
  const b64 = getBase64Encoder()
  const unique = [...new Set(hints)].slice(0, MAX_HINTS).map((h) => address(h))
  if (!unique.length) return { devices: 0, mints: [], method: 'hinted' }

  const accounts = await rpc.getMultipleAccounts(unique, { encoding: 'base64', commitment: 'confirmed' }).send()
  const decoder = getAddressDecoder()
  const candidateMints = new Set<Address>()
  accounts.value.forEach((acc) => {
    if (!acc || acc.owner !== TOKEN_2022_PROGRAM_ADDRESS) return
    const info = decodeTokenAccount(new Uint8Array(b64.encode(acc.data[0])))
    if (!info || info.amount === 0n || !sameBytes(info.owner, new Uint8Array(ownerBytes))) return
    candidateMints.add(decoder.decode(info.mint))
  })
  if (!candidateMints.size) return { devices: 0, mints: [], method: 'hinted' }

  const mintList = [...candidateMints]
  const mints = await rpc.getMultipleAccounts(mintList, { encoding: 'base64', commitment: 'confirmed' }).send()
  const sgt = mintList.filter((m, i) => {
    const acc = mints.value[i]
    return !!acc && acc.owner === TOKEN_2022_PROGRAM_ADDRESS && isSeekerGenesisTokenMint(new Uint8Array(b64.encode(acc.data[0])))
  })
  return { devices: sgt.length, mints: sgt, method: 'hinted' }
}

export async function findSgtIndexed(rpc: Rpc<GetMultipleAccountsApi & GetTokenAccountsByOwnerApi>, owner: string): Promise<SgtResult> {
  const tokens = await getSeekerGenesisTokens(rpc, address(owner))
  return { devices: tokens.length, mints: tokens.map((t) => t.mint), method: 'indexed' }
}
