/** HTTP plumbing shared by every route: JSON responses, CORS, typed errors, tiny in-isolate cache. */

export interface Env {
  COINGECKO_API_KEY?: string
  /** 'pro' (Analyst and above, pro-api.coingecko.com) or 'demo' (api.coingecko.com). */
  COINGECKO_PLAN?: string
  ALLOWED_ORIGIN?: string
  /** Public mainnet RPC (var) for .skr and Seeker Genesis Token reads (both live only on mainnet). */
  SOLANA_MAINNET_RPC_URL?: string
  /** Optional keyed RPC (secret), e.g. Helius. Takes precedence; needed for the Seeker Genesis Token check. */
  SOLANA_RPC_URL_SECRET?: string
  /** HMAC key that signs Sign-in-with-Solana challenges (wrangler secret). */
  SIWS_SECRET?: string
}

export type Handler = (req: Request, env: Env, url: URL) => Promise<Response>

/** An error that maps to a specific HTTP status instead of a generic 502. */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

export function json(body: unknown, status = 200, env?: Env, maxAgeSec = 30): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'access-control-allow-origin': env?.ALLOWED_ORIGIN ?? '*',
      'access-control-allow-headers': 'content-type',
      'access-control-allow-methods': 'GET, POST, OPTIONS',
      'cache-control': status === 200 && maxAgeSec > 0 ? `public, max-age=${maxAgeSec}` : 'no-store',
    },
  })
}

export async function fetchJson(url: string, init?: { headers?: Record<string, string> }): Promise<unknown> {
  const res = await fetch(url, { headers: { accept: 'application/json', 'user-agent': 'kasa-api', ...init?.headers } })
  if (!res.ok) throw new Error(`${res.status} ${url}`)
  return res.json()
}

interface CacheEntry {
  at: number
  body: unknown
}
const memo = new Map<string, CacheEntry>()

export async function cached<T>(key: string, ttlMs: number, fn: () => Promise<T>): Promise<T> {
  const hit = memo.get(key)
  if (hit && Date.now() - hit.at < ttlMs) return hit.body as T
  const body = await fn()
  memo.set(key, { at: Date.now(), body })
  if (memo.size > 2000) memo.delete(memo.keys().next().value as string)
  return body
}

/** Parse a small JSON body; bodies above 8 KB are rejected before parsing. */
export async function readJson(req: Request): Promise<Record<string, unknown>> {
  const len = Number(req.headers.get('content-length') ?? 0)
  if (len > 8192) throw new HttpError(413, 'body too large')
  const text = await req.text()
  if (text.length > 8192) throw new HttpError(413, 'body too large')
  try {
    const v = JSON.parse(text)
    if (v && typeof v === 'object') return v as Record<string, unknown>
  } catch {
    // fall through
  }
  throw new HttpError(400, 'invalid JSON body')
}

export const BASE58_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/
