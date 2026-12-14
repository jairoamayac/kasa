# Kasa

**The point of sale for importers in economies with weak currencies.** Kasa runs on Android and the Solana Seeker. It covers the whole cycle of an import shop. You cost the shipment from China or Turkey, sell over the counter at the official rate, collect in digital dollars, set aside the money to restock, and pay the supplier in USDC. Kasa never holds your money.

> **English and Spanish.** The app follows the phone's language (Spanish locales get Spanish, everything else English) and can be switched in *Money → My shop*. The token scanner's explanations come back from the API in the same language.

Built for the **CoinGecko × Superteam "Long Tail" hackathon — Seeker Mobile Apps track**.

| | |
|---|---|
| 📱 APK | [Download `kasa.apk`](https://github.com/jairoamayac/kasa/releases/latest/download/kasa.apk) · [all releases](https://github.com/jairoamayac/kasa/releases) |
| 🎬 Demo video | _link to be added_ |
| 🧪 Tests | `npm test`: 45 unit tests on pricing, rates, token risk, address safety, yield planning, cross-chain quotes, token-account decoding, MWA sign-in bytes, error messages, i18n and the supplier-payment use case |
| 🏗️ Architecture | [ARCHITECTURE.md](ARCHITECTURE.md): C4 diagrams, patterns applied, anti-patterns fixed |

---

## Screenshots

Real app on an Android 15 emulator (Pixel 7), English UI, 14 Dec 2026: live rates, a Devnet wallet through Mobile Wallet Adapter, a live CoinGecko on-chain token check and a `.skr` name resolved on mainnet. The last image is from 12 Dec, in the Spanish UI: a supplier who receives USDT on Tron.

| Sell (official rate only) | Landed cost & rate gap | Token check before accepting |
|---|---|---|
| <img src="docs/screenshots/1-sell.png" width="220"> | <img src="docs/screenshots/2-landed-cost.png" width="220"> | <img src="docs/screenshots/3-token-check.png" width="220"> |
| **Sale recorded, loss avoided** | **Supplier by `.skr` name** | **Supplier receiving on Tron (Spanish UI)** |
| <img src="docs/screenshots/4-sale-recorded.png" width="220"> | <img src="docs/screenshots/5-skr-supplier.png" width="220"> | <img src="docs/screenshots/6-tron-supplier-es.png" width="220"> |

## The problem

An importer in Caracas buys pumps in yuan, pays freight in dollars and sells in bolívares. On 11 Dec 2026 the official rate (BCV) was **939 Bs/USD**. The market rate was **1,080 Bs/USD**, a gap of 14.9%.

- Prices must be shown at the official rate. Restocking costs the market rate. A 25% margin on paper can be 8% in reality, or negative.
- Restock money gets spent before the next order. Behavioral economics calls this mental accounting: money with no label gets used for anything.
- Paying the supplier means banks, SWIFT delays or USDT on the wrong network. "Address poisoning" alone caused 270M attempts and $83.8M stolen (USENIX Security 2025).

The same gap shows up elsewhere. Measured live by Kasa on 11 Dec 2026:

| Country | Official | Market (P2P) | Gap |
|---|---|---|---|
| 🇪🇹 Ethiopia | 160.5 ETB | 193.6 ETB | 20.6% |
| 🇻🇪 Venezuela | 939.3 VES | 1,079.7 VES | 14.9% |
| 🇳🇬 Nigeria | 1,375.7 NGN | 1,498.3 NGN | 8.9% |
| 🇦🇷 Argentina | 1,628.9 ARS | 1,769.4 ARS | 8.6% |
| 🇧🇴 Bolivia | 12.05 BOB | 12.00 BOB | ~0% (inflation mode) |

## What Kasa does

| Module | What it does |
|---|---|
| **Costear** (Landed cost) | Takes the supplier invoice in CNY / EUR / TRY / AED / INR / HKD / USD, plus freight, duty on CIF, other costs and units. Returns the real unit cost in USD and a price at your target margin. It also shows the margin you keep if paid in USD and if paid in local currency. |
| **Vender** (POS) | Barcode scanner, cart, and prices shown in USD and in local currency **at the official rate only**. The market rate is never shown to customers. |
| **Cobrar** (Checkout) | Mixed payment: USDC through a **Solana Pay QR**, on-chain detection with a push notification, cash USD, and local currency. Any other token is first checked by the **token scanner** using CoinGecko liquidity and security data: accept, accept with a discount, or reject. Change can be paid in USDC by scanning the customer's wallet. Shareable receipt with explorer links. |
| **Reponer** (Restock fund) | Every sale earmarks the cost of goods sold into a "next order" fund. Kasa warns when your USDC balance is below the fund. It also monitors the USDC and USDT peg. **Yielding fund:** until the supplier payment date, the fund earns lending yield. Kasa shows a live multi-protocol APY comparison (Jupiter Lend, Kamino and others via DefiLlama, base APY only) and deposits into Jupiter Lend Earn for each stablecoin you hold, choosing the best rate. It keeps a liquid buffer (20% by default), skips vaults with thin withdrawal liquidity, does nothing if the order is due within 3 days, and **withdraws automatically** when you pay the supplier. |
| **Pagar** (Supplier payments) | Saved supplier wallets with a **network detector** (Solana / Tron / EVM / Bitcoin) and a **look-alike address blocker** that works across networks. A mandatory **$1 test payment** comes before the first order. You sign in the wallet (fingerprint on Seeker's Seed Vault) and get a shareable proof of payment with the invoice number and documents. **Cross-chain payouts:** if the supplier wants USDT on Tron (TRC20), BNB Chain, Polygon or Ethereum, or USDC on Base, you still pay from Solana USDC. Kasa quotes through Relay with `EXACT_OUTPUT`, so the supplier receives **exactly** the invoice amount. You see the fee before signing, and Kasa tracks delivery until the destination transaction lands. |
| **Mi plata** (My money) | "Loss avoided" panel and daily cash close. **Proteger** swaps received tokens to USDC through Jupiter. **Invertir** moves USDC to SOL, capped at 10% of free USDC. **Exit to local currency** links to P2P.me and MoneyGram. Country presets switch dual-rate or inflation mode automatically when the gap passes 5%. |

## How the CoinGecko API is used

CoinGecko data is at the core of three modules, and screens that show it carry a "Datos de precios por CoinGecko" credit. All calls with a key go through the **Kasa API** (`worker/`, a Cloudflare Worker), so **no API key ships in the APK**.

| Endpoint | Used for | Where |
|---|---|---|
| `GET /simple/price?ids=usd-coin,tether&vs_currencies=usd,<local>,cny,eur,try,aed,inr,hkd&include_24hr_change=true` | Official reference rate for NGN, ARS, ETB, EGP, KES, GHS, PKR, TRY, COP, BOB. Supplier-currency FX for landed cost. USDC and USDT peg monitor. | `shared/rates.ts` → Costear, Vender, Reponer |
| `GET /onchain/networks/solana/tokens/{mint}` | Token price, `total_reserve_in_usd` (pool liquidity) and 24h volume, used by the token scanner | `shared/token-check.ts` → Cobrar |
| `GET /onchain/networks/solana/tokens/{mint}/info` | `gt_score`, mint authority, freeze authority, holder count and top-10 concentration, used for the accept / discount / reject verdict | `shared/token-check.ts` → Cobrar |
| `GET /onchain/simple/networks/solana/token_price/{mints}` | USD value of volatile tokens in the merchant's wallet before "Proteger" | `worker` `/prices` → Mi plata |

Venezuela's official and parallel rates come from DolarApi, because CoinGecko does not list VES. Market (P2P) rates come from CriptoYa and Yadio. If the Kasa API can't be reached, the app falls back to the keyless `/simple/price` endpoint. The token scanner needs the key and says so instead of guessing.

**Token-scanner rules** (`shared/token-check.ts`, unit-tested):

- Allowlisted stablecoins are accepted at par.
- Liquidity under $10k: reject.
- Liquidity under $100k: discount.
- Estimated price impact above 10%: reject.
- Freeze authority: reject.
- Mint authority, top-10 holders above 80%, or GT score under 30: added discount.
- Total discount of 15% or more: reject.

## How Solana Mobile is used

- **Mobile Wallet Adapter** (`@wallet-ui/react-native-web3js`, which wraps MWA). Connect, `signAndSendTransactions` for supplier payments, USDC change and Jupiter swaps. On Seeker this opens **Seed Vault** and the merchant confirms with fingerprint or PIN.
- **Solana Pay** transfer requests (`solana:<recipient>?amount&spl-token&reference&label&message`). A unique `reference` key is detected with `getSignaturesForAddress`, and the credited amount is checked against parsed token balances.
- **SPL Token** `transferChecked` with idempotent ATA creation, plus an **SPL Memo** carrying the invoice or test-payment label.
- A native Android app built with Expo SDK 58 and React Native. Uses the camera through `expo-camera` (barcodes and QR) and local notifications through `expo-notifications` for "payment received".
- Network switch: Devnet (test USDC `4zMMC9…ncDU`) and Mainnet. Jupiter swaps, Jupiter Lend yield and cross-chain payouts are mainnet-only, and the app says so.
- **Jupiter Lend Earn** (`lite-api.jup.ag/lend/v1/earn/{tokens,positions,deposit,withdraw}`) returns unsigned transactions that the merchant signs over MWA. Several deposits are signed in a single wallet prompt.
- **Relay** (`api.relay.link/quote/v2`, `/intents/status/v3`) returns Solana instructions plus address lookup tables. Kasa compiles them into a v0 transaction for MWA. Tested on 11 Dec 2026 against mainnet with a 150 USDT payout: Tron fee $0.99, BNB Chain fee $0.16, transaction 302 bytes.

## Seeker ecosystem

Kasa plugs into what a Seeker owner already has instead of asking for new accounts:

| Seeker / Solana Mobile piece | How Kasa uses it | Where |
|---|---|---|
| **Seed Vault** via Mobile Wallet Adapter | Every payment, swap, change and yield deposit is signed on-device with fingerprint or PIN. Kasa never sees a key | `lib/solana.ts`, `services/supplier-payment.ts` |
| **Seeker ID (.skr names)** | Pay a supplier at `supplier.skr` instead of a 44-character address. Kasa resolves the name, shows the full address to confirm, **re-resolves it right before every payment** and stops if it moved. The *Mi plata* (My money) tab and receipts show the store's own `.skr` name | `app/proveedor.tsx`, `worker/src/routes/skr.ts` (`@solana-mobile/skr-domain`) |
| **Seeker Genesis Token** | "Tienda verificada en Seeker" badge: the merchant signs a Sign-in-with-Solana message (no funds move), the Kasa API verifies the signature and checks that the same wallet holds an SGT. Public RPCs block indexed calls from Cloudflare, so the phone sends its Token-2022 accounts as an untrusted hint and the Worker re-reads each one with plain account reads (verified against a real SGT on mainnet) | `components/seeker-card.tsx`, `worker/src/routes/seeker.ts` (`@solana-mobile/skr-genesis-token`, `@solana/wallet-standard-util`) |
| **Solana Pay** | Customer checkout QR with a unique `reference` for detection | `app/cobrar.tsx` |
| **dApp Store** | Release process documented; listing not submitted yet | [docs/PUBLISHING.md](docs/PUBLISHING.md) |

## Works today vs roadmap

**Works today (in this repo):** everything in the module table above.

- The local store (AsyncStorage) holds products, sales, suppliers and the fund.
- Rates are live for 11 countries.

**Roadmap (not claimed as built):**

- OCR for supplier invoices.
- Executing deposits in protocols other than Jupiter Lend. Kamino and others are shown for comparison only.
- Multi-step cross-chain routes. Kasa only accepts single-transaction Relay routes and refuses the rest.
- Multi-device sync and an employee role.
- Real price-update rules per product category.
- dApp Store listing (process in [docs/PUBLISHING.md](docs/PUBLISHING.md); needs the developer's own keystore and publisher wallet).

## Run it

```bash
npm install
cp .env.example .env          # set EXPO_PUBLIC_KASA_API_URL (optional: app falls back to public data)
npm test                      # unit tests for shared logic
npx expo run:android          # dev build on a device/emulator with a wallet app (e.g. Seed Vault, Phantom, Solflare)
```

**Kasa API (CoinGecko proxy):**

```bash
cd worker
npm install
npx wrangler secret put COINGECKO_API_KEY      # your Demo or Analyst key
openssl rand -hex 32 | npx wrangler secret put SIWS_SECRET   # signs Seeker badge challenges
npx wrangler secret put SOLANA_RPC_URL_SECRET  # optional keyed mainnet RPC (goes first in the failover list)
npm run deploy                                  # → https://kasa-api.<you>.workers.dev
```

Set `COINGECKO_PLAN=demo` in `wrangler.toml` for a free Demo key, or `pro` for Analyst and above.

**APK:** push a tag (`git tag v0.1.0 && git push --tags`), or run the **Android APK** workflow by hand. GitHub Actions builds `kasa.apk` and attaches it to the Release. To bake the API URL in, set the repo variable `EXPO_PUBLIC_KASA_API_URL`.

**Try the demo on devnet:**

1. Get devnet SOL and devnet USDC from [faucet.circle.com](https://faucet.circle.com).
2. Add a product in Costear.
3. Sell it and charge with the QR.
4. Pay from a second wallet.

## Project layout

```
app/              screens (expo-router): (tabs)/index Vender, costear, fondo, proveedores, plata; cobrar, producto, proveedor, pagar, scanner
components/       design system (ui.tsx), tab bar, rate hero, restock-fund yield, Seeker card
services/         application use cases with injected ports (supplier-payment) + tests with fakes
features/         shared react-query hooks (wallet balances, Jupiter Lend positions, .skr label), network switch
lib/              adapters: Kasa API client, store, Solana Pay + SPL, Relay, Jupiter, notifications
shared/           pure, unit-tested domain shared by app and worker: rates, pricing, token-check, address safety, yield, cross-chain
worker/           Cloudflare Worker (Kasa API): router + routes/market, skr, seeker. Keeps every key server-side
```

## Design grounded in research

- **Mental accounting and earmarking** (Thaler 1999; Soman & Cheema 2011). The automatic restock fund gives money a label so it isn't spent on other things.
- **Defaults** (Madrian & Shea 2001). Setting aside 100% of COGS is on by default.
- **Money illusion and menu costs** (Levy et al. 1997). Prices are set in USD and converted automatically to the official rate.
- **Prospect theory and loss aversion** (Kahneman & Tversky). The app frames the outcome as "loss avoided", not "gain".
- **Address poisoning** (USENIX Security 2025). Look-alike check plus a $1 test payment.
- **Overtrading** (Barber & Odean 2000). Investing is capped at 10% of free USDC.
- **Liquidity-matched investing.** Yield is tied to the date of the next supplier payment, with a liquid buffer and an automatic withdrawal. Your restock money works but is never locked when the order is due.

The full proposal and validation plan (hypotheses H1–H6 and the interview script) is not in this repo. Validation interviews are planned; **no user results are claimed yet**.

## En español

Kasa es un punto de venta para importadores en economías con moneda débil (empezando por Venezuela), en Android y el Solana Seeker. Costeas el embarque desde China o Turquía con el costo puesto en destino, vendes en mostrador a la tasa oficial, cobras en dólares digitales (USDC, efectivo o bolívares), apartas automáticamente el dinero para reponer y le pagas al proveedor en USDC, también a otra red vía Relay (solo rutas de una transacción). Kasa nunca custodia tu dinero: todo se firma en tu wallet con Mobile Wallet Adapter.

- **Idioma:** la app sigue el idioma del teléfono y se cambia en *Mi plata → Mi negocio*. El escáner de tokens responde en el mismo idioma.
- **Precios:** CoinGecko (tasas, liquidez on-chain y riesgo de tokens) a través de un Worker de Cloudflare; la clave nunca va en el APK.
- **Seeker:** nombres `.skr` para proveedores e identidad verificada con Sign-In With Solana + Seeker Genesis Token.
- **Estado:** funciona en Devnet con fondos de prueba. Las entrevistas de validación están planificadas; no se reportan resultados de usuarios.

## License

Apache-2.0. Price data by [CoinGecko](https://www.coingecko.com/en/api).
