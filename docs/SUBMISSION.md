# Long Tail Track — submission answers (draft)

Copy-paste into the form. Fields marked **TODO** need the team.

**Link to your submission:** https://github.com/jairoamayac/kasa

**Tweet link (optional):** TODO

**Public GitHub repository:** https://github.com/jairoamayac/kasa

**Link to installable APK (GitHub release):** https://github.com/jairoamayac/kasa/releases/latest/download/kasa.apk

**Demo video (≤ 3 min, public, shows the wallet flow):** TODO
Suggested 3-minute script:
1. (0:00–0:20) Problem: official 939 vs market 1,080 Bs/USD; a 25% margin on paper is ~8% real.
2. (0:20–0:50) Costear: supplier invoice in CNY, CoinGecko rates → real unit cost and price. Owner-only market tile.
3. (0:50–1:30) Vender → Cobrar: Solana Pay QR, payment from a second wallet, push notification; token scanner rejecting an illiquid token (CoinGecko on-chain data).
4. (1:30–2:10) Pagar: supplier saved as `name.skr`, $1 test payment, **wallet signs via Mobile Wallet Adapter**, explorer link. Show the cross-chain quote to USDT on Tron.
5. (2:10–2:40) Reponer: restock fund earning in Jupiter Lend; Mi plata → "Verificar mi Seeker" (SIWS).
6. (2:40–3:00) Architecture slide + "no keys in the APK, non-custodial".

**Project name and one-line pitch:**
Kasa — the point of sale for importers in weak-currency economies: cost the shipment with live CoinGecko rates, sell at the official rate, collect in USDC, keep the restock money apart and earning, and pay suppliers safely from a Seeker.

**What role does CoinGecko API play?**
CoinGecko is the pricing and risk engine of Kasa, behind a Cloudflare Worker so no key ships in the APK (all CoinGecko screens credit "Datos de precios por CoinGecko").
- `/simple/price` (USDC/USDT vs NGN, ARS, ETB, EGP, KES, GHS, PKR, TRY, COP, BOB and CNY, EUR, TRY, AED, INR, HKD): official reference rate for 10 countries, supplier-currency FX for landed cost, and the stablecoin peg monitor that warns the merchant before restocking.
- `/onchain/networks/solana/tokens/{mint}` and `/info`: liquidity (`total_reserve_in_usd`), 24h volume, `gt_score`, mint and freeze authority, holder concentration. Kasa's token scanner turns them into accept / accept-with-discount / reject when a customer wants to pay with a token that is not USDC — the merchant never gets stuck with an illiquid token.
- `/onchain/simple/networks/solana/token_price/{mints}`: USD value of the volatile tokens in the merchant's wallet before "Proteger" swaps them to USDC.
The rules are pure functions in `shared/` with unit tests; the Worker caches responses so a busy shop stays inside the Demo plan's rate limit.

**How does your app use Solana (Mobile Wallet Adapter or Seeker Connect)?**
Kasa is a native Android app (Expo / React Native) that uses **Mobile Wallet Adapter** for every signature, so on Seeker the merchant confirms in **Seed Vault** with fingerprint or PIN and Kasa never holds keys or funds.
- Checkout: Solana Pay transfer-request QR with a unique `reference`, detected on-chain and verified against parsed token balances; USDC change sent back with `transferChecked`.
- Supplier payments: SPL USDC with a memo (invoice number), a mandatory $1 test payment and a look-alike address blocker. Cross-chain payouts (USDT on Tron/BNB/Polygon/Ethereum, USDC on Base) via Relay instructions compiled into one v0 transaction signed over MWA.
- Restock fund: Jupiter Lend Earn deposits/withdrawals (unsigned txs signed over MWA, several in one prompt); Jupiter swaps for "Proteger".
- Seeker ecosystem: suppliers can be saved by **Seeker ID (`.skr`)**, re-resolved before every payment; the store shows its own `.skr` on receipts; a "Tienda verificada en Seeker" badge uses **Sign-in-with-Solana** (`signIn` over MWA) verified server-side plus a **Seeker Genesis Token** check (`@solana-mobile/skr-genesis-token`). <!-- If SOLANA_RPC_URL_SECRET is still not set on the Worker when you submit, add: "the SGT lookup needs a keyed mainnet RPC; the signature verification is live". -->

**Team members' X handles:** TODO

**Any feedback on building with CoinGecko API?**
- The on-chain token endpoints are exactly what a merchant risk check needs; `gt_score` plus the authorities in `/info` saved us from building our own heuristics.
- VES (Venezuela) is missing from `vs_currencies`, so we had to add DolarApi for the official BCV rate. Adding VES would cover one of the largest stablecoin-retail markets.
- Demo vs Pro use different hosts and headers (`api.` + `x-cg-demo-api-key` vs `pro-api.` + `x-cg-pro-api-key`); a single host that accepts either key would remove a common setup error.
- A batch on-chain `/info` (several mints per call) would cut latency for the token scanner.

**Anything else?**
- Architecture: modular monolith on the phone + thin edge API, documented with C4 in `ARCHITECTURE.md` (Controller/Adapter/Facade patterns, anti-patterns removed). 28 unit tests (`npm test`).
- Honest status: the README separates "works today" from the roadmap. Not yet done: dApp Store listing (process in `docs/PUBLISHING.md`), OCR of invoices, multi-step bridge routes.
- Legal design: customers only see the official rate; the market rate is owner-only.
