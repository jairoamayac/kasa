/**
 * Kasa API — a thin Cloudflare Worker. Keeps the CoinGecko key and the mainnet RPC server-side.
 *
 * GET  /health
 * GET  /rates?cc=VE                        official vs market rate, gap, mode, supplier FX, stablecoin pegs
 * GET  /token-check?mint=<mint>&amount=10  merchant-protection verdict for accepting a token
 * GET  /prices?mints=a,b,c                 on-chain USD prices for Solana mints
 * GET  /yields                             stablecoin vaults: Jupiter Lend (executable) + DefiLlama comparison
 * GET  /skr/resolve?name=tienda.skr        .skr -> owner address (never cached; re-resolve before paying)
 * GET  /skr/reverse?address=<addr>         address -> primary .skr name (display only)
 * POST /seeker/challenge                   Sign-in-with-Solana payload for the Seeker badge
 * POST /seeker/verify                      SIWS signature + Seeker Genesis Token check
 *
 * Structure: index (router / front controller) -> routes/* (one handler per use case) -> shared/* (pure domain).
 */
import { Handler, HttpError, json } from './http'
import { prices, rates, tokenCheck, yields } from './routes/market'
import { challenge, verify } from './routes/seeker'
import { resolveName, reverseAddress } from './routes/skr'

export type { Env } from './http'

const health: Handler = async (_req, env) => json({ ok: true, service: 'kasa-api', keyConfigured: !!env.COINGECKO_API_KEY }, 200, env, 0)

const ROUTES: Record<string, Partial<Record<'GET' | 'POST', Handler>>> = {
  '/': { GET: health },
  '/health': { GET: health },
  '/rates': { GET: rates },
  '/token-check': { GET: tokenCheck },
  '/prices': { GET: prices },
  '/yields': { GET: yields },
  '/skr/resolve': { GET: resolveName },
  '/skr/reverse': { GET: reverseAddress },
  '/seeker/challenge': { POST: challenge },
  '/seeker/verify': { POST: verify },
}

export default {
  async fetch(req: Request, env: import('./http').Env): Promise<Response> {
    const url = new URL(req.url)
    if (req.method === 'OPTIONS') return json(null, 204, env, 0)
    const route = ROUTES[url.pathname]
    if (!route) return json({ error: 'not found' }, 404, env, 0)
    const handler = route[req.method as 'GET' | 'POST']
    if (!handler) return json({ error: 'method not allowed' }, 405, env, 0)
    try {
      return await handler(req, env, url)
    } catch (e) {
      if (e instanceof HttpError) return json({ error: e.message }, e.status, env, 0)
      return json({ error: e instanceof Error ? e.message : 'error' }, 502, env, 0)
    }
  },
}
