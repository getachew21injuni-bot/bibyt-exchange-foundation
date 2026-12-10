# BIBYT Admin API (Cloudflare Worker)

This Worker connects the BIBYT admin dashboard to Firebase Authentication and Cloud Firestore using a Cloudflare secret. It is intentionally separate from Firebase Hosting.

## Required Cloudflare secret

The existing Worker must have this encrypted secret and the R2 binding in `wrangler.toml`:

- `FIREBASE_SERVICE_ACCOUNT`: the complete Firebase service-account JSON.
- R2 bucket binding `KYC_DOCUMENTS` to `bibyt-kyc-private` (declared in `wrangler.toml`; it is a binding, not a secret).
- `USDT_TRC20_CONTRACT`: the trusted USDT TRC20 token contract address on TRON. This must be set by the operator, never supplied by a customer.
- `TRON_MIN_CONFIRMATIONS`: optional confirmation threshold (defaults to 20).
- `TRON_PRO_API_KEY`: optional TRON Grid API key for higher rate limits.

Never commit this JSON, paste it into GitHub, or expose its private key in browser code.

## Multi-chain deposit verification configuration

The Worker includes read-only verification adapters for:
- Ethereum mainnet native ETH and configured ERC20 tokens.
- BNB Smart Chain native BNB and configured BEP20 tokens.
- Solana native SOL and configured SPL tokens.
- XRP Ledger native XRP payments.
- Litecoin (LTC).
- Dogecoin (DOGE).

New chain adapters are fail-closed: an asset/network pair is not advertised as automatically verifiable until its trusted token contract or mint is configured where applicable. Receiving addresses must also be enabled in the Firestore `depositAddresses` collection. Configure these values as Cloudflare Worker variables (never in browser code or Git):

- `ETH_RPC_URL`, optional; default public Ethereum RPC.
- `BNB_RPC_URL`, optional; default public BNB Smart Chain RPC.
- `ETH_USDT_ERC20_CONTRACT` and `BNB_USDT_BEP20_CONTRACT` for USDT on those networks.
- `ETH_USDT_DECIMALS` / `BNB_USDT_DECIMALS`, optional; default 18. Set the correct token decimals (USDT is commonly 6).
- `SOLANA_RPC_URL`, optional; default Solana mainnet RPC.
- `SOLANA_USDT_MINT` (and `SOLANA_USDT_MINT_DECIMALS`, optional; default 6) for USDT SPL deposits.
- `XRP_RPC_URL`, `LTC_API_URL`, and `DOGE_API_URL`, optional provider overrides.
- Confirmation variables: `ETH_MIN_CONFIRMATIONS`, `BNB_MIN_CONFIRMATIONS`, `SOLANA_MIN_CONFIRMATIONS`, `XRP_MIN_CONFIRMATIONS`, `LTC_MIN_CONFIRMATIONS`, and `DOGE_MIN_CONFIRMATIONS`.

Native asset symbols are `ETH`, `BNB`, `SOL`, `XRP`, `LTC`, and `DOGE`. Token contracts/mints must be independently verified by the operator before enabling deposits. Public RPC and explorer endpoints may apply rate limits; production use should configure reliable provider endpoints. The verifier only reads chain data; it never signs or broadcasts transactions. A verified chain transfer still remains pending for the existing administrator approval and deposit-credit safety gate.

## Required Google Cloud IAM permissions

Grant the service account only the permissions required by this Worker:

- Cloud Datastore User (`roles/datastore.user`) for Firestore REST access.
- Firebase Authentication Admin (`roles/firebaseauth.admin`) for account status and custom-claim synchronization.

The service account must belong to project `bibyt-exchange`.

### Deposit-credit activation gate

- `ENABLE_VERIFIED_DEPOSIT_CREDITS` is an optional Worker variable and must remain unset or not equal to `true` while existing wallet records are being reconciled.
- The Worker enforces this gate at approval time. If it is not exactly `true`, administrator deposit approval returns HTTP 503 and **does not change any wallet balance**.
- Set `ENABLE_VERIFIED_DEPOSIT_CREDITS=true` only after confirming the canonical wallet balance field and reconciling any legacy `available` / `total` records. Withdrawal approval is an internal ledger completion only; it does not broadcast an external blockchain transaction.
- Deposit approval now fails closed with HTTP 409 if the target wallet document still contains legacy `available` or `total` fields. It reads only the canonical `balance` field; do not enable the credit flag until those legacy records are explicitly reconciled.

## Customer order execution switches

The non-secret Worker variables are maintained in `wrangler.toml`:

- `ENABLE_CUSTOMER_ORDER_PLACEMENT = "true"`
- `ENABLE_CUSTOMER_ORDER_MATCHING = "true"`

A deployment applies these values to the existing `bibyt-admin-api` Worker. Do not put secrets in `wrangler.toml`. The Firestore `platformSettings/tradeControls` document must still have `enabled: true`; customer-specific `userTradeControls/{uid}` records with `tradingEnabled: false` continue to block that account. The order engine matches only against other BIBYT customers and uses actual resting customer limit prices.


## Gmail API support email

The admin communications email delivery uses the Gmail API for the verified BIBYT mailbox `bibytofficialsupport@gmail.com`. Configure these values only in Cloudflare Worker > Settings > Variables and Secrets:

- `GMAIL_CLIENT_ID` — regular variable containing the OAuth client ID.
- `GMAIL_CLIENT_SECRET` — encrypted secret containing the OAuth client secret.
- `GMAIL_REFRESH_TOKEN` — encrypted secret generated by Google OAuth Playground after authorizing the `https://www.googleapis.com/auth/gmail.send` scope while signed in as `bibytofficialsupport@gmail.com`.
- `BIBYT_SUPPORT_EMAIL` — regular variable set exactly to `bibytofficialsupport@gmail.com`.

For the OAuth Playground flow, add this exact Authorized redirect URI to the Web application OAuth client in Google Cloud: `https://developers.google.com/oauthplayground`. No JavaScript origin is required. In OAuth Playground settings, enable **Use your own OAuth credentials**, enter the client ID and client secret there (never in chat or GitHub), authorize only the Gmail send scope, sign in as the BIBYT support mailbox, exchange the code, and copy the refresh token directly into the encrypted Cloudflare secret. Do not share the refresh token.

Google OAuth app Testing mode may cause refresh tokens to expire after seven days for this Gmail scope. For ongoing production sending, complete Google's applicable OAuth verification/publishing requirements. Keep the app restricted to the intended mailbox and do not add customer accounts as test users.

The Worker refreshes short-lived access tokens server-side and sends mail through `users.messages.send`. The client secret and refresh token are never returned to the browser. Existing in-app notifications remain separate from email delivery. Gmail acceptance does not guarantee inbox placement; recipient spam filtering still applies.

## Deploying to the existing Worker

From this directory, deploy to the existing Worker name:

```sh
npx wrangler deploy
```

The deployment config uses `name = "bibyt-admin-api"`. Existing Worker secrets are retained when deploying a new version of the same Worker. Confirm that `FIREBASE_SERVICE_ACCOUNT` is still present in Cloudflare > Workers & Pages > bibyt-admin-api > Settings > Variables and Secrets.

## Endpoints

All `/admin/*` routes require a Firebase ID token and an enabled Firestore document at `admins/{uid}`.

- `GET /health`
- `GET /admin/me`
- `GET /admin/overview`
- `GET /admin/users`
- `GET /admin/wallets`
- `GET /admin/wallet-requests`
- `GET /admin/kyc-requests`
- `GET /admin/support-threads`
- `GET /admin/trades`
- `GET /admin/trade-ledger`
- `GET /admin/audit-logs`
- `POST /admin/users/{uid}/status`
- `POST /admin/wallet-requests/{id}/review` (verified deposit approval and administrator-approved internal withdrawal ledger completion)
- `GET /wallet/deposit-addresses` (enabled shared addresses)
- `POST /wallet/conversions` (internal wallet conversion using a fresh public market quote)
- `POST /wallet/internal-transfers` (internal customer-to-customer wallet transfer)
- `POST /wallet/withdrawal-requests` (reserve funds and submit an administrator-reviewed withdrawal)
- `GET /wallet/trading-status` (global and per-user customer-order permissions)
- `POST /wallet/orders` (server-validated customer limit order)
- `GET /wallet/orders` and `GET /wallet/trade-fills` (customer order and fill history)
- `POST /wallet/orders/{id}/cancel` (cancel an open order and release its remaining reservation)
- `GET /wallet/account` (authenticated server-side account, wallet, request and ledger data)
- `GET /wallet/deposit-requests` (authenticated customer deposit history)
- `POST /wallet/deposit-requests` (authenticated transaction submission for enabled, supported asset/network adapters)
- `POST /admin/kyc-requests/{id}/review`
- `GET /admin/kyc-requests/{id}/document?side=front|back` (admin-only private R2 document preview)
- `POST /admin/support-threads/{id}/status`

The Worker synchronizes the Firebase `admin: true` custom claim only after it has verified the corresponding enabled `admins/{uid}` document. This supports the existing server-side trade functions that also require the custom claim.

## Deposit processing and safety

Customer deposit submissions are bound to the Firebase UID from the verified ID token. The server resolves the enabled shared address and uses the matching read-only adapter to verify the network, transaction signature/hash, success status, receiving address, exact amount and required confirmations/finality. Supported adapters include USDT TRC20, BTC, configured Ethereum and BNB native/token assets, native SOL and configured SPL tokens, native XRP, LTC and DOGE. Unsupported asset/network pairs fail closed. Duplicate transaction submissions are blocked, and a request remains pending until an administrator approves it.

Approval re-verifies the transaction and uses one Firestore atomic commit with update-time preconditions to update the request, credit the user's canonical `wallets/{uid}_USDT` balance, create the `walletLedger/{requestId}` record, and write the audit/activity/notification records. Repeated approval calls cannot credit the same request twice.

Withdrawal approval deducts the reserved amount and records a completed internal wallet-ledger entry after administrator approval. It does not send assets to the destination address, broadcast a transaction, or create a blockchain transaction ID. Do not describe an internally completed withdrawal as an on-chain payout. A real external payout requires a separately reviewed custody/signing and network-broadcast integration. Internal conversions and customer-to-customer transfers update the BIBYT wallet ledger only; they do not place external exchange orders or broadcast blockchain transactions. Customer limit orders are server-matched only against other BIBYT customers when the administrator setting and both Worker switches are enabled. Public Binance market data is reference data, not execution liquidity.

The old timed plan-trade preview is not an execution or wallet-settlement mechanism. The supported trade workflow is the customer limit-order book described above.

The overview counts and list endpoints currently return at most 100 documents per collection. Add pagination before using them as full financial reconciliation reports.
