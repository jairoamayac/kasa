/**
 * Kasa API — a thin Cloudflare Worker that keeps the CoinGecko API key server-side.
 *
 * GET /health
 * GET /rates?cc=VE                       -> official vs market rate, gap, mode, supplier FX, stablecoin pegs
 * GET /token-check?mint=<mint>&amount=10 -> merchant-protection verdict for accepting a token
 * GET /prices?mints=a,b,c                -> on-chain USD prices for Solana mints
 * GET /yields                           -> stablecoin vaults: Jupiter Lend (executable) + DefiLlama comparison
 */
import { buildRatesSnapshot } from '../../shared/rates'
import { evaluateToken, fetchOnchainPrices, fetchTokenFacts } from '../../shared/token-check'
import { parseJupiterEarnTokens, parseLlamaPools } from '../../shared/yield'

export interface Env {
  COINGECKO_API_KEY?: string
  /** 'pro' (Analyst and above, pro-api.coingecko.com) or 'demo' (api.coingecko.com). */
  COINGECKO_PLAN?: string
  ALLOWED_ORIGIN?: string
}

interface CacheEntry {
  at: number
  body: unknown
}
const memo = new Map<string, CacheEntry>()

function coingecko(env: Env) {
  // Without a key, fall back to the keyless public API (enough for /simple/price; on-chain endpoints need a key).
  const pro = !!env.COINGECKO_API_KEY && (env.COINGECKO_PLAN ?? 'pro').toLowerCase() === 'pro'
  const base = pro ? 'https://pro-api.coingecko.com/api/v3' : 'https://api.coingecko.com/api/v3'
  const header = pro ? 'x-cg-pro-api-key' : 'x-cg-demo-api-key'
  return async (path: string): Promise<unknown> => {
    const headers: Record<string, string> = { accept: 'application/json' }
    if (env.COINGECKO_API_KEY) headers[header] = env.COINGECKO_API_KEY
    const res = await fetch(`${base}${path}`, { headers })
    if (!res.ok) throw new Error(`CoinGecko ${res.status} on ${path.split('?')[0]}`)
    return res.json()
  }
}

async function fetchJson(url: string, init?: { headers?: Record<string, string> }): Promise<unknown> {
  const res = await fetch(url, { headers: { accept: 'application/json', 'user-agent': 'kasa-api', ...init?.headers } })
  if (!res.ok) throw new Error(`${res.status} ${url}`)
  return res.json()
}

async function cached<T>(key: string, ttlMs: number, fn: () => Promise<T>): Promise<T> {
  const hit = memo.get(key)
  if (hit && Date.now() - hit.at < ttlMs) return hit.body as T
  const body = await fn()
  memo.set(key, { at: Date.now(), body })
  return body
}

function json(body: unknown, status = 200, env?: Env): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'access-control-allow-origin': env?.ALLOWED_ORIGIN ?? '*',
      'cache-control': 'public, max-age=30',
    },
  })
}

const MINT_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url)
    try {
      switch (url.pathname) {
        case '/':
        case '/health':
          return json({ ok: true, service: 'kasa-api', keyConfigured: !!env.COINGECKO_API_KEY }, 200, env)

        case '/rates': {
          const cc = (url.searchParams.get('cc') ?? 'VE').toUpperCase().slice(0, 2)
          const snap = await cached(`rates:${cc}`, 60_000, () =>
            buildRatesSnapshot(cc, { cg: coingecko(env), fetchJson }),
          )
          return json(snap, 200, env)
        }

        case '/token-check': {
          const mint = url.searchParams.get('mint') ?? ''
          if (!MINT_RE.test(mint)) return json({ error: 'invalid mint' }, 400, env)
          const amount = Math.max(0, Number(url.searchParams.get('amount') ?? 0) || 0)
          const facts = await cached(`token:${mint}`, 60_000, () => fetchTokenFacts(mint, coingecko(env)))
          return json(evaluateToken(facts, amount), 200, env)
        }

        case '/prices': {
          const mints = (url.searchParams.get('mints') ?? '')
            .split(',')
            .map((m) => m.trim())
            .filter((m) => MINT_RE.test(m))
          const prices = await cached(`prices:${mints.sort().join(',')}`, 30_000, () =>
            fetchOnchainPrices(mints, coingecko(env)),
          )
          return json({ prices, attribution: 'Data by CoinGecko' }, 200, env)
        }

        case '/yields': {
          const body = await cached('yields', 10 * 60_000, async () => {
            const [jup, llama] = await Promise.all([
              fetchJson('https://lite-api.jup.ag/lend/v1/earn/tokens').catch(() => []),
              fetchJson('https://yields.llama.fi/pools').catch(() => ({ data: [] })),
            ])
            const executable = parseJupiterEarnTokens(jup)
            const compare = parseLlamaPools(llama).filter((v) => v.protocol !== 'Jupiter Lend')
            return { vaults: [...executable, ...compare], sources: ['Jupiter Lend', 'DefiLlama'], fetchedAt: Date.now() }
          })
          return json(body, 200, env)
        }

        default:
          return json({ error: 'not found' }, 404, env)
      }
    } catch (e) {
      return json({ error: e instanceof Error ? e.message : 'error' }, 502, env)
    }
  },
}
