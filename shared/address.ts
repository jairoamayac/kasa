/**
 * Supplier-address safety: network detection and look-alike ("address poisoning") checks.
 * Reference: Tsuchiya et al., "Blockchain Address Poisoning", USENIX Security 2025.
 */

export type AddressNetwork = 'solana' | 'tron' | 'evm' | 'bitcoin' | 'unknown'

const BASE58 = /^[1-9A-HJ-NP-Za-km-z]+$/

/** Strips Solana Pay / EIP-681 / tron: URI wrappers and query strings from scanned QR content. */
export function extractAddress(raw: string): string {
  let s = raw.trim()
  s = s.replace(/^(solana|tron|ethereum|bitcoin):/i, '')
  s = s.split(/[?@/]/)[0]
  return s.trim()
}

export function detectNetwork(raw: string): AddressNetwork {
  const a = extractAddress(raw)
  if (/^0x[0-9a-fA-F]{40}$/.test(a)) return 'evm'
  if (/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(a)) return 'tron'
  if (/^(bc1[0-9a-z]{25,62}|[13][1-9A-HJ-NP-Za-km-z]{25,34})$/.test(a)) return 'bitcoin'
  if (a.length >= 32 && a.length <= 44 && BASE58.test(a)) return 'solana'
  return 'unknown'
}

export const NETWORK_LABEL: Record<AddressNetwork, string> = {
  solana: 'Solana',
  tron: 'Tron (TRC20)',
  evm: 'EVM (Ethereum/BSC/Base…)',
  bitcoin: 'Bitcoin',
  unknown: 'Desconocida',
}

export interface KnownAddress {
  name: string
  address: string
}

export interface AddressWarning {
  level: 'block' | 'warn'
  message: string
}

/**
 * Checks a destination before paying:
 * - wrong network for a Solana transfer -> block
 * - looks like a saved address (same first/last 4 chars) but is different -> block (poisoning pattern)
 * - same supplier name with a different address -> warn (supplier "changed" wallet)
 */
export function checkDestination(
  raw: string,
  supplierName: string,
  book: KnownAddress[],
  opts: { allowCrossChain?: boolean } = {},
): AddressWarning[] {
  const address = extractAddress(raw)
  const net = detectNetwork(address)
  const out: AddressWarning[] = []
  const crossChainOk = opts.allowCrossChain && (net === 'tron' || net === 'evm')
  if (net !== 'solana' && !crossChainOk) {
    out.push({
      level: 'block',
      message:
        net === 'unknown'
          ? 'No reconozco esta dirección. No envíes fondos.'
          : net === 'bitcoin'
            ? 'Kasa no paga a direcciones de Bitcoin. Pide al proveedor una wallet de USDT (Tron, BNB Chain) o de Solana.'
            : `Esta dirección es de ${NETWORK_LABEL[net]}, no de Solana. Si envías USDC por Solana, se pierde.`,
    })
    return out
  }
  for (const k of book) {
    if (k.address === address) continue
    const sameEnds =
      k.address.slice(0, 4).toLowerCase() === address.slice(0, 4).toLowerCase() &&
      k.address.slice(-4).toLowerCase() === address.slice(-4).toLowerCase()
    if (k.address.toLowerCase() === address.toLowerCase()) continue
    if (sameEnds) {
      out.push({
        level: 'block',
        message: `Se parece a la dirección de "${k.name}" pero NO es igual. Patrón típico de envenenamiento de direcciones.`,
      })
    }
    if (supplierName && k.name.trim().toLowerCase() === supplierName.trim().toLowerCase()) {
      out.push({
        level: 'warn',
        message: `"${k.name}" tenía otra dirección guardada. Confirma por llamada o video antes de pagar.`,
      })
    }
  }
  return out
}

export function shortAddress(a: string, n = 4): string {
  return a.length <= n * 2 + 3 ? a : `${a.slice(0, n)}…${a.slice(-n)}`
}
