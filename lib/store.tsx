import AsyncStorage from '@react-native-async-storage/async-storage'
import { testPaymentDelivered } from '@/services/supplier-payment'
import { createContext, PropsWithChildren, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import type { PaymentMethod } from '@/shared/pricing'
import { uid } from '@/lib/format'
import { langFromLocale, setLang, t, type Lang } from '@/shared/i18n'

export interface Product {
  id: string
  name: string
  barcode?: string
  /** Lot data for the landed-cost calculator. */
  fobAmount: number
  fobCurrency: string
  freightUsd: number
  dutyPct: number
  otherUsd: number
  units: number
  marginPct: number
  /** Snapshot of the computed landed unit cost (USD) at save time. */
  unitCostUsd: number
  /** Selling price in USD (suggested or manual override). */
  priceUsd: number
}

export interface SaleItem {
  productId: string
  name: string
  qty: number
  priceUsd: number
  unitCostUsd: number
}

export interface SalePayment {
  method: PaymentMethod
  amountUsd: number
  signature?: string
  note?: string
}

export interface Sale {
  id: string
  ts: number
  items: SaleItem[]
  totalUsd: number
  payments: SalePayment[]
  official: number | null
  market: number | null
  currency: string
  reserveUsd: number
  avoidedUsd: number
  incurredUsd: number
  changeUsd: number
  changeSignature?: string
}

export interface Supplier {
  id: string
  name: string
  country: string
  address: string
  verified: boolean
  createdAt: number
  lastPaidAt?: number
  /** Cross-chain payout route id (see shared/crosschain.ts). Undefined = native Solana USDC. */
  payoutRoute?: string
  /** .skr name the address came from. Payments re-resolve it and stop if it moved. */
  skrName?: string
}

export interface SupplierPayment {
  id: string
  supplierId: string
  ts: number
  amountUsd: number
  kind: 'test' | 'order'
  signature: string
  note?: string
  docs?: string
  /** Cross-chain payouts: route, Relay request id, amount debited in USDC and destination tx. */
  route?: string
  requestId?: string
  paidUsdc?: number
  destTx?: string
  status?: string
}

export interface Settings {
  country: string
  storeName: string
  reservePct: number
  fundGoalUsd: number
  fundLabel: string
  /** Days until the next supplier payment (drives the restock-fund yield plan). */
  daysToOrder: number
  /** Share of the fund that always stays liquid in the wallet. */
  liquidBufferPct: number
  /** Seeker Genesis Token check (server-verified via Sign-in-with-Solana). */
  seeker?: { address: string; verifiedAt: number; devices: number }
  /** Interface language. Undefined = follow the phone (Spanish locales → es, otherwise en). */
  lang?: Lang
}

export interface KasaState {
  settings: Settings
  products: Product[]
  sales: Sale[]
  suppliers: Supplier[]
  supplierPayments: SupplierPayment[]
  /** Earmarked replacement fund (virtual ledger over the merchant's USDC). */
  fundUsd: number
}

const DEFAULT_STATE: KasaState = {
  settings: {
    country: 'VE',
    storeName: '',
    reservePct: 100,
    fundGoalUsd: 5000,
    fundLabel: '',
    daysToOrder: 30,
    liquidBufferPct: 20,
  },
  products: [],
  sales: [],
  suppliers: [],
  supplierPayments: [],
  fundUsd: 0,
}

const KEY = 'kasa:v1'

interface KasaApi extends KasaState {
  loaded: boolean
  /** Effective interface language. */
  lang: Lang
  cart: SaleItem[]
  updateSettings(p: Partial<Settings>): void
  upsertProduct(p: Omit<Product, 'id'> & { id?: string }): Product
  deleteProduct(id: string): void
  addToCart(p: Product, qty?: number): void
  setCartQty(productId: string, qty: number): void
  clearCart(): void
  recordSale(s: Omit<Sale, 'id' | 'ts'>): Sale
  attachChange(saleId: string, signature: string): void
  upsertSupplier(s: Omit<Supplier, 'id' | 'createdAt' | 'verified'> & { id?: string; verified?: boolean }): Supplier
  deleteSupplier(id: string): void
  recordSupplierPayment(p: Omit<SupplierPayment, 'id' | 'ts'>): string
  updateSupplierPayment(id: string, p: Partial<SupplierPayment>): void
  adjustFund(deltaUsd: number): void
  resetAll(): void
}

const Ctx = createContext<KasaApi | null>(null)

function deviceLocale(): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().locale
  } catch {
    return undefined
  }
}

export function KasaProvider({ children }: PropsWithChildren) {
  const [state, setState] = useState<KasaState>(DEFAULT_STATE)
  const [loaded, setLoaded] = useState(false)
  const [cart, setCart] = useState<SaleItem[]>([])
  const first = useRef(true)

  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((raw) => {
        if (raw) {
          const saved = JSON.parse(raw) as Partial<KasaState>
          setState({ ...DEFAULT_STATE, ...saved, settings: { ...DEFAULT_STATE.settings, ...saved.settings } })
        }
      })
      .catch(() => {})
      .finally(() => setLoaded(true))
  }, [])

  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    if (loaded) AsyncStorage.setItem(KEY, JSON.stringify(state)).catch(() => {})
  }, [state, loaded])

  // The language is applied during render so every screen below reads the right one.
  const lang: Lang = state.settings.lang ?? langFromLocale(deviceLocale())
  setLang(lang)

  const update = useCallback((fn: (s: KasaState) => KasaState) => setState((s) => fn(s)), [])

  const api = useMemo<KasaApi>(
    () => ({
      ...state,
      loaded,
      lang,
      cart,
      updateSettings: (p) => update((s) => ({ ...s, settings: { ...s.settings, ...p } })),
      upsertProduct: (p) => {
        const product: Product = { ...p, id: p.id ?? uid() } as Product
        update((s) => ({
          ...s,
          products: s.products.some((x) => x.id === product.id)
            ? s.products.map((x) => (x.id === product.id ? product : x))
            : [product, ...s.products],
        }))
        return product
      },
      deleteProduct: (id) => update((s) => ({ ...s, products: s.products.filter((p) => p.id !== id) })),
      addToCart: (p, qty = 1) =>
        setCart((c) => {
          const found = c.find((i) => i.productId === p.id)
          if (found) return c.map((i) => (i.productId === p.id ? { ...i, qty: i.qty + qty } : i))
          return [...c, { productId: p.id, name: p.name, qty, priceUsd: p.priceUsd, unitCostUsd: p.unitCostUsd }]
        }),
      setCartQty: (productId, qty) =>
        setCart((c) =>
          qty <= 0 ? c.filter((i) => i.productId !== productId) : c.map((i) => (i.productId === productId ? { ...i, qty } : i)),
        ),
      clearCart: () => setCart([]),
      recordSale: (s) => {
        const sale: Sale = { ...s, id: uid(), ts: Date.now() }
        update((st) => ({ ...st, sales: [sale, ...st.sales], fundUsd: st.fundUsd + sale.reserveUsd }))
        return sale
      },
      attachChange: (saleId, signature) =>
        update((st) => ({
          ...st,
          sales: st.sales.map((x) => (x.id === saleId ? { ...x, changeSignature: signature } : x)),
        })),
      upsertSupplier: (s) => {
        const existing = s.id ? state.suppliers.find((x) => x.id === s.id) : undefined
        const supplier: Supplier = {
          verified: false,
          createdAt: Date.now(),
          ...existing,
          ...s,
          id: s.id ?? uid(),
        } as Supplier
        update((st) => ({
          ...st,
          suppliers: st.suppliers.some((x) => x.id === supplier.id)
            ? st.suppliers.map((x) => (x.id === supplier.id ? supplier : x))
            : [supplier, ...st.suppliers],
        }))
        return supplier
      },
      deleteSupplier: (id) => update((st) => ({ ...st, suppliers: st.suppliers.filter((x) => x.id !== id) })),
      recordSupplierPayment: (p) => {
        const id = uid()
        update((st) => ({
          ...st,
          supplierPayments: [{ ...p, id, ts: Date.now() }, ...st.supplierPayments],
          suppliers: st.suppliers.map((x) =>
            x.id === p.supplierId ? { ...x, lastPaidAt: Date.now(), verified: x.verified || testPaymentDelivered(p) } : x,
          ),
          fundUsd: p.kind === 'order' ? Math.max(0, st.fundUsd - p.amountUsd) : st.fundUsd,
        }))
        return id
      },
      updateSupplierPayment: (id, p) =>
        update((st) => {
          const payments = st.supplierPayments.map((x) => (x.id === id ? { ...x, ...p } : x))
          const paid = payments.find((x) => x.id === id)
          return {
            ...st,
            supplierPayments: payments,
            // A cross-chain test payment verifies the supplier only once Relay reports delivery.
            suppliers: paid && testPaymentDelivered(paid) ? st.suppliers.map((x) => (x.id === paid.supplierId ? { ...x, verified: true } : x)) : st.suppliers,
          }
        }),
      adjustFund: (delta) => update((st) => ({ ...st, fundUsd: Math.max(0, st.fundUsd + delta) })),
      resetAll: () => {
        setCart([])
        setState(DEFAULT_STATE)
      },
    }),
    [state, loaded, lang, cart, update],
  )

  return <Ctx.Provider value={api}>{children}</Ctx.Provider>
}

export function useKasa(): KasaApi {
  const v = useContext(Ctx)
  if (!v) throw new Error('useKasa must be used inside KasaProvider')
  return v
}

/** Display names with a translated fallback when the owner has not set one. */
export function storeLabel(s: Settings): string {
  return s.storeName.trim() || t('Mi negocio', 'My shop')
}

export function fundLabel(s: Settings): string {
  return s.fundLabel.trim() || t('Próximo pedido', 'Next order')
}
