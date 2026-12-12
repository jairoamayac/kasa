/**
 * Landed cost, replacement-cost pricing and margin math.
 * All money values are in USD unless the name says otherwise.
 */

export interface LandedCostInput {
  fobAmount: number // invoice amount for the whole lot, in `fobCurrency`
  fobCurrency: string // e.g. 'cny'
  freightUsd: number // freight + insurance for the lot
  dutyPct: number // customs duty, applied on CIF (FOB + freight)
  otherUsd: number // brokers, local transport, fees for the lot
  units: number // units in the lot
}

/** fx: units of currency per 1 USD (e.g. { cny: 6.68 }). */
export function landedUnitCostUsd(input: LandedCostInput, fx: Record<string, number>): number | null {
  const rate = input.fobCurrency === 'usd' ? 1 : fx[input.fobCurrency]
  if (!rate || input.units <= 0) return null
  const fobUsd = input.fobAmount / rate
  const cif = fobUsd + Math.max(0, input.freightUsd)
  const duty = cif * (Math.max(0, input.dutyPct) / 100)
  const total = cif + duty + Math.max(0, input.otherUsd)
  return total / input.units
}

/** Price that keeps the target margin over *replacement* cost (capital maintenance, IAS 29 spirit). */
export function suggestedPriceUsd(unitCostUsd: number, marginPct: number): number {
  return unitCostUsd * (1 + marginPct / 100)
}

/**
 * Real USD that actually reaches the merchant when a USD price is charged in local currency
 * at the official rate and the local currency must later be converted at the market rate.
 */
export function realUsdIfPaidLocal(priceUsd: number, official: number, market: number): number {
  if (!official || !market) return priceUsd
  return (priceUsd * official) / market
}

export interface MarginToday {
  marginIfUsd: number // fraction, e.g. 0.25
  marginIfLocal: number // fraction after the official->market loss
  lossPerUnitIfLocal: number // USD lost per unit when paid in local currency
}

export function marginToday(
  priceUsd: number,
  unitCostUsd: number,
  official: number | null,
  market: number | null,
): MarginToday {
  const real = official && market ? realUsdIfPaidLocal(priceUsd, official, market) : priceUsd
  return {
    marginIfUsd: unitCostUsd > 0 ? priceUsd / unitCostUsd - 1 : 0,
    marginIfLocal: unitCostUsd > 0 ? real / unitCostUsd - 1 : 0,
    lossPerUnitIfLocal: priceUsd - real,
  }
}

export type PaymentMethod = 'usdc' | 'token' | 'cash_usd' | 'local'

export interface SalePayment {
  method: PaymentMethod
  amountUsd: number
}

/**
 * Loss avoided = what the merchant would have lost had the USD-denominated part been paid in local
 * currency at the official rate. Loss incurred = what was actually lost on the local-currency part.
 */
export function protectionForSale(
  payments: SalePayment[],
  official: number | null,
  market: number | null,
  changeUsd = 0,
): { avoidedUsd: number; incurredUsd: number } {
  if (!official || !market || market <= official) return { avoidedUsd: 0, incurredUsd: 0 }
  const lossFactor = 1 - official / market
  let usdBase = 0
  let localBase = 0
  for (const p of payments) {
    if (p.method === 'local') localBase += p.amountUsd
    else usdBase += p.amountUsd
  }
  // Change handed back does not count as sold: take it off the USD-denominated part first.
  const change = Math.max(0, changeUsd)
  const usdNet = Math.max(0, usdBase - change)
  const localNet = Math.max(0, localBase - Math.max(0, change - usdBase))
  return { avoidedUsd: usdNet * lossFactor, incurredUsd: localNet * lossFactor }
}

/** Net amount kept per payment method after handing back change (change comes out of cash USD first). */
export function netByMethod(payments: SalePayment[], changeUsd = 0): Record<string, number> {
  const out: Record<string, number> = {}
  for (const p of payments) out[p.method] = (out[p.method] ?? 0) + p.amountUsd
  let change = Math.max(0, changeUsd)
  for (const m of ['cash_usd', 'usdc', 'token', 'local']) {
    if (change <= 0) break
    const take = Math.min(out[m] ?? 0, change)
    if (take > 0) {
      out[m] -= take
      change -= take
    }
  }
  return out
}

/** Remaining amount due after partial payments (never negative). Positive change means change is owed. */
export function remainingDue(totalUsd: number, payments: SalePayment[]): { dueUsd: number; changeUsd: number } {
  const paid = payments.reduce((s, p) => s + p.amountUsd, 0)
  const diff = round2(totalUsd - paid)
  return diff >= 0 ? { dueUsd: diff, changeUsd: 0 } : { dueUsd: 0, changeUsd: -diff }
}

/** Replacement reserve to earmark from a sale: cost of goods sold x reserve percentage. */
export function reserveForSale(items: { qty: number; unitCostUsd: number }[], reservePct: number): number {
  const cogs = items.reduce((s, i) => s + i.qty * i.unitCostUsd, 0)
  return round2(cogs * (reservePct / 100))
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100
}
