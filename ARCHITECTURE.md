# Kasa — Architecture

Kasa is a **modular monolith on the phone plus one thin edge API**. A single merchant, one device, no shared server state: splitting it into services would add latency and failure modes and buy nothing. What matters is that the pieces inside are separated by responsibility and that every external system sits behind an adapter.

Documented with the C4 model (context → containers → components), then the patterns applied and the anti-patterns removed.

## 1. System context

```mermaid
flowchart LR
  merchant([Merchant<br/>owner of an import shop])
  customer([Customer<br/>pays in cash, card or USDC])
  supplier([Supplier<br/>China / Turkey / UAE])

  kasa[["Kasa<br/>Android app on Seeker"]]

  wallet[(Seed Vault / wallet app<br/>via Mobile Wallet Adapter)]
  solana[(Solana mainnet / devnet)]
  cg[(CoinGecko API<br/>rates + on-chain token data)]
  fx[(DolarApi · CriptoYa · Yadio<br/>VES official + P2P rates)]
  jup[(Jupiter<br/>swap + Lend Earn)]
  relay[(Relay<br/>cross-chain payouts)]
  skr[(AllDomains .skr names<br/>Seeker Genesis Token)]

  merchant -->|costs, sells, pays| kasa
  customer -->|scans Solana Pay QR| solana
  kasa -->|sign requests| wallet
  wallet -->|signed tx| solana
  kasa --> cg & fx & jup & relay & skr
  kasa -->|USDC / USDT| supplier
```

Legal boundary, enforced in the UI: customers only ever see the **official** rate. The market rate is shown to the owner only (owner-only market tile in Costear and Mi plata; Vender and receipts use the official rate).

## 2. Containers

```mermaid
flowchart TB
  subgraph phone["Android app (Expo SDK 58 · React Native · Hermes)"]
    ui["Screens<br/>app/ (expo-router)"]
    svc["Application services<br/>services/"]
    hooks["Query hooks<br/>features/"]
    adapters["Adapters<br/>lib/ (api, solana, relay, earn, jupiter)"]
    store[("Local store<br/>AsyncStorage")]
    domain["Domain (pure)<br/>shared/"]
  end

  subgraph edge["Kasa API — Cloudflare Worker"]
    router["Router<br/>worker/src/index.ts"]
    routes["Use-case handlers<br/>routes/market · skr · seeker"]
    http["HTTP kit<br/>http.ts (errors, CORS, cache, body limits)"]
  end

  ui --> svc --> adapters
  ui --> hooks --> adapters
  svc --> domain
  ui --> domain
  ui --> store
  adapters -->|HTTPS| router --> routes --> http
  routes --> domain
  adapters -->|RPC| sol[(Solana)]
  adapters -->|MWA intent| wal[(Wallet / Seed Vault)]
  routes -->|x-cg-*-api-key| cg[(CoinGecko)]
  routes -->|mainnet RPC| sol
```

| Container | Responsibility | Why it exists |
|---|---|---|
| **App** | All merchant workflows; holds no funds, keeps data on the device | Non-custodial by design |
| **Kasa API** (`worker/`) | Holds the CoinGecko key and the mainnet RPC key; caches; validates input; verifies SIWS signatures | No secret can ship in an APK. Edge cache absorbs the Demo plan's rate limit |
| **`shared/`** | Pure TypeScript compiled into **both** containers | One implementation of rates, pricing, token risk and address safety, tested once |

## 3. Components

### App

| Layer | Folder | Contents | Depends on |
|---|---|---|---|
| Presentation | `app/`, `components/` | Screens and the design system (`components/ui.tsx`, "Dólar de noche") | services, hooks, domain |
| Application | `services/` | Use cases with injected ports. `supplier-payment.ts`: test payment → order; .skr re-check; withdraw from yield only if short; Relay re-quote; sign; record; track | domain + **interfaces only** |
| Query layer | `features/wallet/use-wallet-data.ts` | `useWalletBalances`, `useEarnPositions`, `useSkrName`: one key, one refresh interval each | adapters |
| Adapters | `lib/` | `api.ts` (Kasa API), `solana.ts` (Solana Pay, SPL), `relay.ts`, `earn.ts` (Jupiter Lend), `jupiter.ts`, `store.tsx` | external systems |
| Domain | `shared/` | `pricing`, `rates`, `token-check`, `address`, `yield`, `crosschain`, `countries` | nothing |

Dependency rule: arrows point inward. `shared/` imports nothing from the app; `services/` imports only `shared/` types and functions; screens never call `fetch` directly.

### Kasa API

| Route | Handler | Notes |
|---|---|---|
| `GET /rates`, `/token-check`, `/prices`, `/yields` | `routes/market.ts` | `coingecko(env)` adapter picks Demo vs Pro host and header |
| `GET /skr/resolve` | `routes/skr.ts` | Forward lookup. **Never caches a resolved address** (names are transferable); caches misses for 60 s |
| `GET /skr/reverse` | `routes/skr.ts` | Primary name only (chosen by the wallet, not pushed onto it). Cached 1 h. Display only |
| `POST /seeker/challenge` | `routes/seeker.ts` | Issues the full SIWS payload (mainnet, 5-min expiry) + HMAC token. Stateless |
| `POST /seeker/verify` | `routes/seeker.ts`, `sgt.ts` | HMAC check → `verifySignIn` with the key derived **from the address** → Seeker Genesis Token check for that same address (hinted reads, see §6) |

Mainnet reads go through `src/rpc.ts`, a failover transport (keyed RPC if set → Tatum gateway → PublicNode). Measured from Cloudflare on 14 Dec 2026: `api.mainnet-beta` answers 403 to Workers and PublicNode mostly 429.

Error contract: `400` bad input (before any RPC call), `401` bad signature/challenge, `404` not registered, `405`, `413` body > 8 KB, `503` upstream RPC down (an outage is never reported as "no name").

## 4. Patterns applied

| Pattern | Where | Problem it solves | Trade-off |
|---|---|---|---|
| **Information Expert** (GRASP) | `shared/pricing.ts`, `shared/address.ts`, `shared/token-check.ts` | Rules about money live with the data they need, testable without React | — |
| **Controller** (GRASP) + **Dependency Inversion** | `services/supplier-payment.ts` | The payment flow used to live inside the screen. Now the screen collects input; the service decides; ports are injected | One more indirection when reading the code |
| **Adapter** (GoF) | `lib/relay.ts`, `lib/earn.ts`, `worker/src/routes/market.ts#coingecko` | Third-party response shapes stop at the boundary; Relay instructions → v0 tx, CoinGecko Demo/Pro host differences | Adapters must track upstream API changes |
| **Facade** | `lib/api.ts` | One client for the Kasa API with typed results and translated error messages | — |
| **Inline translation pairs** | `shared/i18n.ts` | Two languages without a key file: every string is `t('es', 'en')`, so a translation cannot drift from its source. Code that also runs in the Worker takes an explicit `lang` (`pick`) instead of the app-wide setting, because one isolate serves many requests | Strings are longer at the call site; a third language would justify a catalogue |
| **Front Controller / route table** | `worker/src/index.ts` | Replaced one large `switch`; each route is a named handler, errors mapped in one place | — |
| **Strategy** | `shared/crosschain.ts` routes, `shared/rates.ts` per-country sources | Supplier network (Tron, BNB, Base…) and rate source (VE vs CoinGecko) vary without `if` chains | — |
| **Fallback** | `lib/api.ts#fetchRates` | Kasa API down → keyless CoinGecko `/simple/price`; the token scanner refuses rather than guesses | Fallback data is coarser |

## 5. Anti-patterns and defects found and fixed (v0.3–v0.4)

| Anti-pattern | Symptom | Fix |
|---|---|---|
| **Premature state change** | A cross-chain $1 test payment marked the supplier verified before Relay delivered; a refunded route still unlocked the real order | `testPaymentDelivered()` in the service; the store verifies only on native confirmation or Relay `success` (tested) |
| **Shotgun Surgery** | Wallet balances queried in 4 screens and Jupiter positions in 3, with different keys and refresh rates. Changing one meant editing seven places, and caches disagreed | `features/wallet/use-wallet-data.ts` with `walletKeys` |
| **Smart UI / controller in the view** | `app/pagar.tsx` built quotes, withdrew from yield, signed, confirmed, recorded and polled Relay inline | `services/supplier-payment.ts` + 8 unit tests with fakes |
| **Lava Flow** | 16 template files (`features/account/*`, unused network UI, `ellipsify`, `lamports-to-sol`) never reached from `app/` | Deleted after an import-graph reachability check |
| **God switch** | The Worker's single `fetch` handled every route and error | Route table + `HttpError` + per-domain route modules |
| **Leaky library assumption** (found on the emulator, v0.4.0) | `@wallet-ui` turned MWA's base64 `signature`/`signed_message` into the bytes of the base64 *text*, so every Seeker sign-in reached the Worker as an 88-byte "signature" and was rejected | `shared/sign-in-bytes.ts` normalises both fields before sending (tested); the Worker keeps its strict 64-byte check |
| **Spec drift** (found on the emulator, v0.4.0) | The SIWS nonce was base64url; wallets require 8+ alphanumeric characters and refused the payload | Hex nonce in `routes/seeker.ts` |
| **Raw errors in the UI** | A DNS failure showed `java.net.UnknownHostException…` to the shop owner | `utils/format-error.ts` maps network, cancel, no-wallet, low-balance and expiry errors to plain sentences in both languages (tested) |

A real bug surfaced while writing the service tests: `withdrawNeeded` rounded `120.01 − 50` up to **70.02** (float noise), pulling a cent too many from yield. Fixed in `shared/yield.ts`; covered by a test.

## 6. Security decisions

- **No secret in the APK.** CoinGecko key, keyed RPC URL and the SIWS HMAC secret are Worker secrets.
- **Address-poisoning defense** (`shared/address.ts`): look-alike detection against saved suppliers, mandatory $1 test payment before the first order, network detection (Solana/Tron/EVM).
- **.skr payees are re-resolved right before signing** (`assertSkrStillMatches`). If the name moved, the payment stops and the merchant must re-confirm with the supplier.
- **Seeker badge**: the server issues the SIWS payload (domain, nonce, expiry, `solana:mainnet`), and verifies with the public key derived from the claimed address, never one sent by the client. **Genesis Token without indexed RPC:** public RPCs refuse `getTokenAccountsByOwner` from Cloudflare, so the phone (which can call it from its own IP) sends its Token-2022 account addresses as a hint. The Worker never trusts it: it re-reads each account with `getMultipleAccounts` and keeps one only if it is owned by Token-2022, decodes as an initialized account whose owner is the verified address with a balance above 0 (`shared/token-account.ts`), and its mint decodes as an SGT mint (`isSeekerGenesisTokenMint`). A forged hint can only produce `false`. Checked against a real SGT holder on mainnet (member #122055), and a stolen hint returns `false`. Challenges are stateless HMAC tokens; a replay inside 5 minutes re-proves the same fact and unlocks nothing, so no nonce store is needed. A reward-bearing flow would need single-use nonces (Durable Object).
- **Non-custodial**: every transaction is built unsigned and signed by the merchant's wallet through Mobile Wallet Adapter (Seed Vault on Seeker).

## 7. Testing

`npm test` runs 45 tests (Node test runner via `tsx`) over the domain (`shared/*.test.ts`) and the application service (`services/*.test.ts`). The service tests use in-memory fakes for every port, so they assert the order of side effects (e.g. *quote → withdraw → re-quote → sign → record → track*) without a network or wallet.
