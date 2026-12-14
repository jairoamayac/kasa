/**
 * "Seeker-verified merchant" badge: Sign-in-with-Solana proves the merchant controls the wallet,
 * then @solana-mobile/skr-genesis-token checks that SAME address holds a Seeker Genesis Token.
 *
 * Challenges are stateless: the Worker issues the full SIWS payload and an HMAC over it
 * (5-minute expiry). The badge grants no reward, so a replay inside that window only re-proves
 * the same fact; nothing to claim twice. A reward flow would need single-use nonces in a
 * Durable Object instead.
 */
import { getBase58Encoder } from '@solana/kit'
import { verifySignIn } from '@solana/wallet-standard-util'
import { BASE58_RE, Env, Handler, HttpError, json, readJson } from '../http'
import { mainnetRpc } from '../rpc'
import { findSgtIndexed, findSgtWithHints, MAX_HINTS, SgtResult } from '../sgt'

const DOMAIN = 'kasa-api.jairoamayac.workers.dev'
const TTL_MS = 5 * 60_000

interface Challenge {
  chainId: 'solana:mainnet'
  domain: string
  expirationTime: string
  issuedAt: string
  nonce: string
  statement: string
  uri: string
  version: '1'
}

const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const unb64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))

async function hmacKey(env: Env) {
  if (!env.SIWS_SECRET) throw new HttpError(503, 'seeker verification not configured')
  return crypto.subtle.importKey('raw', new TextEncoder().encode(env.SIWS_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify'])
}

/** POST /seeker/challenge -> { payload, token }. The client signs `payload` (plus its address). */
export const challenge: Handler = async (_req, env) => {
  const now = new Date()
  // SIWS (EIP-4361) requires an alphanumeric nonce of 8+ chars; wallets reject '-' and '_'.
  const nonce = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('')
  const payload: Challenge = {
    chainId: 'solana:mainnet', // SGTs exist only on mainnet
    domain: DOMAIN,
    expirationTime: new Date(now.getTime() + TTL_MS).toISOString(),
    issuedAt: now.toISOString(),
    nonce,
    statement: 'Kasa: verificar que esta tienda opera desde un Seeker',
    uri: `https://${DOMAIN}`,
    version: '1',
  }
  const body = new TextEncoder().encode(JSON.stringify(payload))
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', await hmacKey(env), body))
  return json({ payload, token: `${b64url(body)}.${b64url(sig)}` }, 200, env, 0)
}

/**
 * POST /seeker/verify { address, token, signature[64], signedMessage[], tokenAccounts?[] }
 *   -> { verified, devices, mints, method }
 * `tokenAccounts` is an untrusted hint: the wallet's Token-2022 accounts, as the phone sees them.
 */
export const verify: Handler = async (req, env) => {
  const body = await readJson(req)
  const addr = String(body.address ?? '')
  const token = String(body.token ?? '')
  const { signature, signedMessage } = body as { signature?: unknown; signedMessage?: unknown }
  if (!BASE58_RE.test(addr)) throw new HttpError(400, 'invalid address')
  if (!Array.isArray(signature) || signature.length !== 64) throw new HttpError(400, 'malformed signature')
  if (!Array.isArray(signedMessage) || signedMessage.length > 2048) throw new HttpError(400, 'malformed signed message')
  const hints = Array.isArray(body.tokenAccounts) ? (body.tokenAccounts as unknown[]).map(String) : []
  if (hints.length > MAX_HINTS || hints.some((h) => !BASE58_RE.test(h))) throw new HttpError(400, 'malformed tokenAccounts')

  // 1. The challenge must be one this Worker issued, unexpired.
  const [p, s] = token.split('.')
  if (!p || !s) throw new HttpError(400, 'malformed token')
  const ok = await crypto.subtle.verify('HMAC', await hmacKey(env), unb64url(s), unb64url(p))
  if (!ok) throw new HttpError(401, 'unknown challenge')
  const issued = JSON.parse(new TextDecoder().decode(unb64url(p))) as Challenge
  if (Date.parse(issued.expirationTime) < Date.now()) throw new HttpError(401, 'challenge expired')

  // 2. The signature must be valid for that payload AND for this address. The verifying key is
  //    derived from the address, never taken from the request.
  const publicKey = getBase58Encoder().encode(addr)
  if (publicKey.length !== 32) throw new HttpError(400, 'invalid address')
  const signed = verifySignIn(
    { ...issued, address: addr },
    {
      account: { address: addr, chains: [], features: [], publicKey: new Uint8Array(publicKey) },
      signature: new Uint8Array(signature as number[]),
      signedMessage: new Uint8Array(signedMessage as number[]),
    },
  )
  if (!signed) throw new HttpError(401, 'invalid signature')

  // 3. Check the SGT against the address the signature was just verified for.
  let sgt: SgtResult
  try {
    sgt = env.SOLANA_RPC_URL_SECRET ? await findSgtIndexed(mainnetRpc(env), addr) : await findSgtWithHints(mainnetRpc(env), addr, hints)
  } catch (e) {
    console.error('sgt check failed', e instanceof Error ? e.message : e)
    throw new HttpError(503, 'rpc unavailable')
  }
  return json({ address: addr, verified: sgt.devices > 0, devices: sgt.devices, mints: sgt.mints, method: sgt.method, checkedAt: new Date().toISOString() }, 200, env, 0)
}
