/**
 * .skr domain routes (Seeker IDs, AllDomains on mainnet) via @solana-mobile/skr-domain.
 *
 * Forward (name -> address) feeds PAYMENTS, so a resolved address is never cached here:
 * the app re-resolves right before signing. Only misses are cached briefly.
 * Reverse (address -> name) feeds DISPLAY and uses the wallet's chosen primary name only,
 * because anyone can push a non-primary .skr name onto any wallet.
 */
import { getPrimarySkrDomain, normalizeSkrName, resolveSkrDomain } from '@solana-mobile/skr-domain'
import { address, createSolanaRpc } from '@solana/kit'
import { BASE58_RE, cached, Env, Handler, HttpError, json } from '../http'

export function mainnetRpc(env: Env) {
  return createSolanaRpc(env.SOLANA_RPC_URL_SECRET ?? env.SOLANA_MAINNET_RPC_URL ?? 'https://solana-rpc.publicnode.com')
}

/** Negative cache only: a resolved address is never cached (names are transferable). */
const misses = new Map<string, number>()

export const resolveName: Handler = async (_req, env, url) => {
  let name: string
  try {
    name = normalizeSkrName(url.searchParams.get('name') ?? '')
  } catch {
    throw new HttpError(400, 'invalid .skr name')
  }
  // The package accepts any label; Kasa only takes single, whitespace-free labels.
  if (!/^[^\s./]{1,63}$/u.test(name)) throw new HttpError(400, 'invalid .skr name')
  if ((misses.get(name) ?? 0) > Date.now()) throw new HttpError(404, 'not registered')
  let domain: Awaited<ReturnType<typeof resolveSkrDomain>>
  try {
    domain = await resolveSkrDomain(mainnetRpc(env), name)
  } catch (e) {
    console.error('skr resolve failed', e instanceof Error ? `${e.message} ${String((e as { cause?: unknown }).cause ?? '')}` : e)
    throw new HttpError(503, 'rpc unavailable')
  }
  if (!domain) {
    misses.set(name, Date.now() + 60_000)
    throw new HttpError(404, 'not registered')
  }
  return json({ name: `${name}.skr`, address: domain.owner, expiresAt: domain.expiresAt?.toString() ?? null }, 200, env, 0)
}

export const reverseAddress: Handler = async (_req, env, url) => {
  const a = url.searchParams.get('address') ?? ''
  if (!BASE58_RE.test(a)) throw new HttpError(400, 'invalid address')
  let name: string | null
  try {
    name = await cached(`skr-rev:${a}`, 60 * 60_000, () => getPrimarySkrDomain(mainnetRpc(env), address(a)))
  } catch (e) {
    console.error('skr reverse failed', e instanceof Error ? e.message : e)
    throw new HttpError(503, 'rpc unavailable')
  }
  if (!name) return json({ address: a, domain: null }, 200, env, 3600)
  return json({ address: a, domain: name.endsWith('.skr') ? name : `${name}.skr` }, 200, env, 3600)
}
