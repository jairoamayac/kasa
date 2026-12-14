# Demo video — script and how it was made

The submitted video is a screen recording of the **real app** (release APK v0.4.x) on an Android emulator, with the Solana Mobile **fakewallet** standing in for Seed Vault. Payments run on **devnet with test funds** (Circle devnet USDC). `.skr` resolution and the Seeker Genesis Token check run against **mainnet** through the Kasa API. Nothing in the video is mocked. The app is recorded in English; it also ships in Spanish for its first market, Venezuela.

## Optional voice-over (English, ~2:30)

Read over the video if you want narration; each block matches one on-screen chapter.

1. **Intro.** "This is Kasa, a point of sale for importers in economies with weak currencies, built for the Solana Seeker and powered by CoinGecko."
2. **Problem.** "In Caracas today the official rate is 939 bolívares per dollar and the market rate is 1,083. Shops must price at the official rate but restock at the market rate, so real margins quietly disappear."
3. **Landed cost.** "Kasa takes the supplier invoice in yuan, adds freight and duty, and uses live CoinGecko rates to show the real cost and the margin you actually keep. Only the owner sees the market rate."
4. **Sell.** "Customers only ever see the official rate, as the law requires."
5. **Collect.** "Customers pay in USDC with a Solana Pay QR. Any other token is scored first with CoinGecko on-chain data: liquidity, GT score, mint and freeze authority."
6. **Seeker ID.** "Suppliers can be paid by their Seeker ID. Kasa resolves pizza.skr on mainnet, shows the full wallet, and resolves it again right before every payment."
7. **Pay.** "A one-dollar test payment comes first. Kasa builds the transaction; the wallet signs it over Mobile Wallet Adapter. On a Seeker that is Seed Vault and your fingerprint."
8. **Restock fund.** "Every sale sets aside the money to restock, and it earns in Jupiter Lend until the order is due."
9. **Seeker-verified store.** "Sign in with Solana proves the store controls its wallet, and the server checks the Seeker Genesis Token for that same address."
10. **Close.** "No API keys in the app, no custody, open source. Kasa."

## Rebuild the video

Scripts live outside the repo (scratchpad) because they depend on a local emulator. Pipeline: `adb shell screenrecord` per chapter → Pillow renders 1920×1080 chapter cards in the app palette (Manrope) → ffmpeg trims, masks the phone with rounded corners, overlays it on the card and concatenates with fades.
