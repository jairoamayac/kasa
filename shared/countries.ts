/**
 * Country presets. `fiat` is the CoinGecko vs_currency (lowercase).
 * `official` says where the legal/reference rate comes from; `market` where the market (P2P) rate comes from.
 */
export type RateSource = 'coingecko' | 'dolarapi-ve-oficial' | 'dolarapi-ve-paralelo' | 'criptoya' | 'yadio'

export interface CountryPreset {
  code: string
  name: string
  flag: string
  currency: string // ISO code shown to the user
  fiat: string // CoinGecko vs_currency
  official: RateSource
  market: RateSource
  localRails: string[]
  importDocs: string[]
}

export const COUNTRIES: CountryPreset[] = [
  {
    code: 'VE',
    name: 'Venezuela',
    flag: '🇻🇪',
    currency: 'VES',
    fiat: 'ves',
    official: 'dolarapi-ve-oficial',
    market: 'dolarapi-ve-paralelo',
    localRails: ['Pago Móvil', 'Punto de venta', 'Transferencia'],
    importDocs: ['Factura comercial', 'Conocimiento de embarque (BL)', 'Declaración de aduana (SENIAT)'],
  },
  {
    code: 'NG',
    name: 'Nigeria',
    flag: '🇳🇬',
    currency: 'NGN',
    fiat: 'ngn',
    official: 'coingecko',
    market: 'yadio',
    localRails: ['Bank transfer (NIP)', 'POS card'],
    importDocs: ['Form M', 'PAAR', 'Commercial invoice', 'Bill of lading'],
  },
  {
    code: 'AR',
    name: 'Argentina',
    flag: '🇦🇷',
    currency: 'ARS',
    fiat: 'ars',
    official: 'coingecko',
    market: 'criptoya',
    localRails: ['Transferencia 3.0', 'QR interoperable', 'Alias/CVU'],
    importDocs: ['Factura comercial', 'Conocimiento de embarque', 'Despacho de aduana'],
  },
  {
    code: 'ET',
    name: 'Ethiopia',
    flag: '🇪🇹',
    currency: 'ETB',
    fiat: 'etb',
    official: 'coingecko',
    market: 'yadio',
    localRails: ['telebirr', 'Bank transfer'],
    importDocs: ['Commercial invoice', 'Bill of lading', 'Import permit'],
  },
  {
    code: 'GH',
    name: 'Ghana',
    flag: '🇬🇭',
    currency: 'GHS',
    fiat: 'ghs',
    official: 'coingecko',
    market: 'yadio',
    localRails: ['Mobile money', 'Bank transfer'],
    importDocs: ['Commercial invoice', 'Bill of lading', 'ICUMS declaration'],
  },
  {
    code: 'PK',
    name: 'Pakistan',
    flag: '🇵🇰',
    currency: 'PKR',
    fiat: 'pkr',
    official: 'coingecko',
    market: 'yadio',
    localRails: ['Raast', 'Bank transfer'],
    importDocs: ['Commercial invoice', 'Bill of lading', 'Goods declaration (WeBOC)'],
  },
  {
    code: 'EG',
    name: 'Egypt',
    flag: '🇪🇬',
    currency: 'EGP',
    fiat: 'egp',
    official: 'coingecko',
    market: 'yadio',
    localRails: ['InstaPay', 'Bank transfer'],
    importDocs: ['Commercial invoice', 'Bill of lading', 'ACI number'],
  },
  {
    code: 'BO',
    name: 'Bolivia',
    flag: '🇧🇴',
    currency: 'BOB',
    fiat: 'bob',
    official: 'coingecko',
    market: 'criptoya',
    localRails: ['QR Simple', 'Transferencia'],
    importDocs: ['Factura comercial', 'Conocimiento de embarque', 'DIM'],
  },
  {
    code: 'CO',
    name: 'Colombia',
    flag: '🇨🇴',
    currency: 'COP',
    fiat: 'cop',
    official: 'coingecko',
    market: 'criptoya',
    localRails: ['Nequi', 'Bre-B', 'Daviplata'],
    importDocs: ['Factura comercial', 'Documento de transporte', 'Declaración de importación (DIAN)'],
  },
  {
    code: 'TR',
    name: 'Türkiye',
    flag: '🇹🇷',
    currency: 'TRY',
    fiat: 'try',
    official: 'coingecko',
    market: 'yadio',
    localRails: ['FAST', 'Bank transfer'],
    importDocs: ['Commercial invoice', 'Bill of lading', 'Customs declaration'],
  },
  {
    code: 'KE',
    name: 'Kenya',
    flag: '🇰🇪',
    currency: 'KES',
    fiat: 'kes',
    official: 'coingecko',
    market: 'yadio',
    localRails: ['M-Pesa', 'Bank transfer'],
    importDocs: ['Commercial invoice', 'Bill of lading', 'IDF'],
  },
]

/** Supplier invoice currencies supported by the landed-cost calculator (CoinGecko vs_currencies). */
export const SUPPLIER_CURRENCIES = ['usd', 'cny', 'eur', 'try', 'aed', 'inr', 'hkd'] as const
export type SupplierCurrency = (typeof SUPPLIER_CURRENCIES)[number]

export function getCountry(code: string): CountryPreset {
  return COUNTRIES.find((c) => c.code === code) ?? COUNTRIES[0]
}

/** Gap above which the app switches to "dual rate" mode. */
export const DUAL_MODE_THRESHOLD = 0.05
