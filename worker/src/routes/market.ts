/** Market data routes: CoinGecko-backed rates, token risk checks, prices and stablecoin yields. */
import { buildRatesSnapshot } from '../../../shared/rates'
import { evaluateToken, fetchOnchainPrices, fetchTokenFacts } from '../../../shared/token-check'
import { parseLang } from '../../../shared/i18n'
import { parseJupiterEarnTokens, parseLlamaPools } from '../../../shared/yield'
import { BASE58_RE, cached, Env, fetchJson, Handler, HttpError, json } from '../http'

/** Adapter: CoinGecko client bound to the plan of the configured key (key never leaves the Worker). */
export function coingecko(env: Env) {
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

export const rates: Handler = async (_req, env, url) => {
  const cc = (url.searchParams.get('cc') ?? 'VE').toUpperCase().slice(0, 2)
  const snap = await cached(`rates:${cc}`, 60_000, () => buildRatesSnapshot(cc, { cg: coingecko(env), fetchJson }))
  return json(snap, 200, env)
}

export const tokenCheck: Handler = async (_req, env, url) => {
  const mint = url.searchParams.get('mint') ?? ''
  if (!BASE58_RE.test(mint)) throw new HttpError(400, 'invalid mint')
  const amount = Math.max(0, Number(url.searchParams.get('amount') ?? 0) || 0)
  const facts = await cached(`token:${mint}`, 60_000, () => fetchTokenFacts(mint, coingecko(env)))
  return json(evaluateToken(facts, amount, parseLang(url.searchParams.get('lang'))), 200, env)
}

export const prices: Handler = async (_req, env, url) => {
  const mints = (url.searchParams.get('mints') ?? '')
    .split(',')
    .map((m) => m.trim())
    .filter((m) => BASE58_RE.test(m))
    .slice(0, 30)
  const body = await cached(`prices:${mints.sort().join(',')}`, 30_000, () => fetchOnchainPrices(mints, coingecko(env)))
  return json({ prices: body, attribution: 'Data by CoinGecko' }, 200, env)
}

export const yields: Handler = async (_req, env) => {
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
