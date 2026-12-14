/**
 * Mainnet RPC with failover. .skr names and Seeker Genesis Tokens live only on mainnet.
 *
 * Measured from Cloudflare's network on 14 Dec 2026: api.mainnet-beta answers 403 to Workers,
 * PublicNode mostly 429, Tatum's public gateway answered every plain read. A keyed RPC
 * (SOLANA_RPC_URL_SECRET) goes first when configured. Each endpoint gets one try per request;
 * the first transport that answers wins, so a rate-limited endpoint costs one round trip, not an outage.
 */
import { createDefaultRpcTransport, createSolanaRpcFromTransport, type RpcTransport } from '@solana/kit'
import type { Env } from './http'

const DEFAULT_URLS = ['https://solana-mainnet.gateway.tatum.io', 'https://solana-rpc.publicnode.com']

export function mainnetUrls(env: Env): string[] {
  const configured = (env.SOLANA_MAINNET_RPC_URL ?? '').split(',').map((u) => u.trim()).filter(Boolean)
  const urls = [env.SOLANA_RPC_URL_SECRET, ...(configured.length ? configured : DEFAULT_URLS)].filter(Boolean) as string[]
  return [...new Set(urls)]
}

export function mainnetRpc(env: Env) {
  const transports = mainnetUrls(env).map((url) => createDefaultRpcTransport({ url: url as `https://${string}` }))
  const failover = (async (config: Parameters<RpcTransport>[0]) => {
    let last: unknown
    for (const t of transports) {
      try {
        return await t(config)
      } catch (e) {
        last = e
      }
    }
    throw last
  }) as RpcTransport
  return createSolanaRpcFromTransport(failover)
}
