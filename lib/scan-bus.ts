/**
 * Tiny promise bus so any screen can open the shared camera scanner and await the result:
 *   const code = await requestScan('product'); router.push('/scanner?mode=product')
 */
export type ScanMode = 'product' | 'wallet' | 'token'

let pending: { resolve: (v: string | null) => void } | null = null

export function requestScan(): Promise<string | null> {
  pending?.resolve(null)
  return new Promise((resolve) => {
    pending = { resolve }
  })
}

export function resolveScan(value: string | null) {
  pending?.resolve(value)
  pending = null
}
