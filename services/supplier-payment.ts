/**
 * Application service: pay a supplier (test payment or order), natively on Solana or cross-chain.
 *
 * Pattern: Controller (GRASP) + Dependency Inversion. The screen gathers input and renders state;
 * this module owns the use-case flow. Every side effect (quote, sign, withdraw, resolve, persist)
 * arrives as a port, so the flow is unit-tested with fakes and the adapters (Relay, Jupiter Lend,
 * MWA, the Kasa API) can be swapped without touching it.
 */
import type { ParsedRelayQuote } from '../shared/crosschain'
import { withdrawNeeded } from '../shared/yield'
import { t } from '@/shared/i18n'

export interface SupplierRef {
  id: string
  name: string
  address: string
  verified: boolean
  /** .skr name the address was resolved from, if any. Re-resolved right before every payment. */
  skrName?: string
}

export interface PaymentRequest {
  supplier: SupplierRef
  kind: 'test' | 'order'
  /** Amount the supplier must RECEIVE (USDC on Solana, or route currency cross-chain). */
  amount: number
  invoice?: string
  docs?: string
  /** Cross-chain route id, undefined = native Solana USDC. */
  routeId?: string
  routeLabel?: string
}

export interface PaymentRecord {
  supplierId: string
  amountUsd: number
  kind: 'test' | 'order'
  signature: string
  note?: string
  docs?: string
  route?: string
  requestId?: string
  paidUsdc?: number
  status?: string
  destTx?: string
}

export interface SupplierPaymentPorts {
  isMainnet: boolean
  /** Spendable USDC in the wallet and USDC parked in the restock-fund yield. */
  walletUsdc: number
  usdcInYield: number
  /** Forward .skr resolution (never cached). null = not registered. */
  resolveSkr(name: string): Promise<string | null>
  /** Pull USDC out of the yield position back to the wallet (signs + confirms). */
  withdrawFromYield(amountUi: number): Promise<void>
  quoteCrossChain(amount: number): Promise<ParsedRelayQuote>
  /** Build, sign (wallet / Seed Vault) and confirm. Returns the Solana signature. */
  sendCrossChain(quote: ParsedRelayQuote): Promise<string>
  sendNative(amount: number, memo: string): Promise<string>
  trackCrossChain(requestId: string): Promise<{ status: string; destTx?: string }>
  record(p: PaymentRecord): string
  update(id: string, patch: Partial<PaymentRecord>): void
  progress(message: string | null): void
}

export class PaymentError extends Error {}

/**
 * A $1 test payment proves the supplier's wallet only once it landed: native Solana transfers are
 * confirmed before being recorded (no status); cross-chain ones must reach Relay 'success'.
 * A pending or refunded route must not unlock the real order.
 */
export function testPaymentDelivered(p: { kind: 'test' | 'order'; status?: string }): boolean {
  return p.kind === 'test' && (p.status === undefined || p.status === 'success')
}

export interface PaymentOutcome {
  signature: string
  destTx?: string
  status: 'confirmed' | 'pending' | 'success' | 'refund' | string
}

const FEE_BUFFER_UI = 0.01

/** Guard: a payee saved by .skr name must still resolve to the saved address. */
export async function assertSkrStillMatches(supplier: SupplierRef, ports: Pick<SupplierPaymentPorts, 'resolveSkr'>) {
  if (!supplier.skrName) return
  const owner = await ports.resolveSkr(supplier.skrName)
  if (owner !== supplier.address) {
    throw new PaymentError(
      owner
        ? t('{skr} ahora apunta a otra wallet. Confirma con {name} antes de pagar y vuelve a guardar el proveedor.', '{skr} now points to a different wallet. Confirm with {name} before paying and save the supplier again.', { skr: supplier.skrName, name: supplier.name })
        : t('{skr} ya no está registrado. Confirma la wallet con {name}.', '{skr} is no longer registered. Confirm the wallet with {name}.', { skr: supplier.skrName, name: supplier.name }),
    )
  }
}

export async function paySupplier(req: PaymentRequest, ports: SupplierPaymentPorts): Promise<PaymentOutcome> {
  const { supplier, kind } = req
  const value = kind === 'test' ? 1 : req.amount
  if (!(value > 0)) throw new PaymentError(t('Monto inválido', 'Invalid amount'))
  if (kind === 'order' && !supplier.verified) {
    throw new PaymentError(t('Primero haz el pago de prueba de $1 y confirma con el proveedor que lo recibió.', 'First send the $1 test payment and confirm with the supplier that it arrived.'))
  }
  if (req.routeId && !ports.isMainnet) {
    throw new PaymentError(t('Los pagos cross-chain solo funcionan en Mainnet. Cambia la red en Mi plata.', 'Cross-chain payments only work on Mainnet. Switch the network in Money.'))
  }

  try {
    ports.progress(supplier.skrName ? t('Confirmando {skr}…', 'Confirming {skr}…', { skr: supplier.skrName }) : null)
    await assertSkrStillMatches(supplier, ports)

    const ensureLiquidity = async (neededUi: number) => {
      const pull = withdrawNeeded(neededUi, ports.walletUsdc, ports.usdcInYield, FEE_BUFFER_UI)
      if (pull <= 0) return
      ports.progress(t('Retirando {n} USDC del rendimiento…', 'Withdrawing {n} USDC from yield…', { n: pull.toFixed(2) }))
      await ports.withdrawFromYield(pull)
    }

    if (req.routeId) {
      // Cross-chain: the supplier receives exactly `value` on their network.
      const first = await ports.quoteCrossChain(value)
      await ensureLiquidity(first.sendUi)
      const fresh = await ports.quoteCrossChain(value) // re-quote after the withdraw: prices move
      ports.progress(t('Firma en tu wallet…', 'Sign in your wallet…'))
      const signature = await ports.sendCrossChain(fresh)
      const id = ports.record({
        supplierId: supplier.id,
        amountUsd: value,
        kind,
        signature,
        note: req.invoice,
        docs: req.docs,
        route: req.routeId,
        requestId: fresh.requestId ?? undefined,
        paidUsdc: fresh.sendUi,
        status: 'pending',
      })
      if (!fresh.requestId) return { signature, status: 'pending' }
      ports.progress(t('Entregando en {net}…', 'Delivering on {net}…', { net: req.routeLabel ?? t('la red del proveedor', "the supplier's network") }))
      const st = await ports.trackCrossChain(fresh.requestId)
      ports.update(id, { status: st.status, destTx: st.destTx })
      if (st.status === 'refund') throw new PaymentError(t('La ruta falló y Relay te devolvió los fondos en Solana.', 'The route failed and Relay refunded you on Solana.'))
      return { signature, destTx: st.destTx, status: st.status }
    }

    await ensureLiquidity(value)
    const memo = (kind === 'test' ? `Kasa prueba ${supplier.name}` : `Kasa pedido ${req.invoice ?? ''}`).trim().slice(0, 120)
    ports.progress(t('Firma en tu wallet…', 'Sign in your wallet…'))
    const signature = await ports.sendNative(value, memo)
    ports.record({ supplierId: supplier.id, amountUsd: value, kind, signature, note: req.invoice, docs: req.docs })
    return { signature, status: 'confirmed' }
  } finally {
    ports.progress(null)
  }
}
