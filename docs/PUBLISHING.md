# Publishing Kasa to the Solana dApp Store

Kasa ships as a signed **APK** (the dApp Store rejects `.aab`). Two things are permanent and must be created by the developer, never by an agent, and never stored in this repository:

1. **Release keystore** — every update must be signed with the same key.
2. **Publisher keypair** — holds the App NFT that identifies Kasa in the store.

Lose either and the app can only be re-listed under a new identity.

## One-time setup (developer)

```bash
# 1. Publisher keypair (seed phrase suppressed; back the file up in a password manager)
solana-keygen new --silent --outfile ~/.config/solana/kasa-publisher.json

# 2. Release keystore, outside the repo
keytool -genkeypair -v -storetype PKCS12 -keystore ~/keys/kasa-release.p12 \
  -alias kasa -keyalg RSA -keysize 2048 -validity 10000
```

3. Import the publisher keypair into a wallet, fund it (~0.2 SOL, the portal quotes the exact figure), and register at <https://publish.solanamobile.com>: publisher → app listing → **mint the App NFT**.
4. In the portal: **Dashboard → Settings → API keys**, and keep the key in your secrets manager as `DAPP_STORE_API_KEY`.

## Each release

```bash
# Build: single ABI keeps the APK small. The API URL is public (no secrets in the APK).
EXPO_PUBLIC_KASA_API_URL=https://kasa-api.jairoamayac.workers.dev \
  npx expo prebuild --platform android --no-install
(cd android && ./gradlew :app:assembleRelease -PreactNativeArchitectures=arm64-v8a \
  -Pandroid.injected.signing.store.file=$HOME/keys/kasa-release.p12 \
  -Pandroid.injected.signing.store.password="$KASA_STORE_PASS" \
  -Pandroid.injected.signing.key.alias=kasa \
  -Pandroid.injected.signing.key.password="$KASA_KEY_PASS")
APK=android/app/build/outputs/apk/release/app-release.apk

# Verify the certificate is YOUR key, not "CN=Android Debug"
"$ANDROID_HOME"/build-tools/$(ls "$ANDROID_HOME"/build-tools | sort -V | tail -1)/apksigner verify --print-certs "$APK"

# Publish (CLI >= 1.0.1)
printf '%s' "$DAPP_STORE_API_KEY" | npx @solana-mobile/dapp-store-cli@latest --api-key-stdin \
  --apk-file "$APK" --keypair ~/.config/solana/kasa-publisher.json --whats-new "Kasa v0.3.0"
```

Bump `expo.version` and `android.versionCode` in `app.json` before every release.

## Status

- The GitHub Release APK (`kasa.apk`) used for the hackathon is signed with the Expo **debug** keystore. It installs and runs, but it is not the store build.
- Store listing: **not yet submitted**. The steps above are what remains; they need the developer's own keystore and publisher wallet.
