# BIBYT Admin API (Cloudflare Worker)

This Worker connects the BIBYT admin dashboard to Firebase Authentication and Cloud Firestore using a Cloudflare secret. It is intentionally separate from Firebase Hosting.

## Required Cloudflare secret

The existing Worker must have this encrypted secret:

- `FIREBASE_SERVICE_ACCOUNT`: the complete Firebase service-account JSON.
- `USDT_TRC20_CONTRACT`: the trusted USDT TRC20 token contract address on TRON. This must be set by the operator, never supplied by a customer.
- `TRON_MIN_CONFIRMATIONS`: optional confirmation threshold (defaults to 20).
- `TRON_PRO_API_KEY`: optional TRON Grid API key for higher rate limits.

Never commit this JSON, paste it into GitHub, or expose its private key in browser code.

## Required Google Cloud IAM permissions

Grant the service account only the permissions required by this Worker:

- Cloud Datastore User (`roles/datastore.user`) for Firestore REST access.
- Firebase Authentication Admin (`roles/firebaseauth.admin`) for account status and custom-claim synchronization.

The service account must belong to project `bibyt-exchange`.

### Deposit-credit activation gate

- `ENABLE_VERIFIED_DEPOSIT_CREDITS` is an optional Worker variable and must remain unset or not equal to `true` while existing wallet records are being reconciled.
- With the gate closed, authenticated customers can submit supported USDT TRC20 deposit requests and the server can inspect their chain status, but admin approval returns HTTP 503 and **does not change any wallet balance**.
- Set `ENABLE_VERIFIED_DEPOSIT_CREDITS=true` only after confirming the canonical wallet balance field and reconciling any legacy `available` / `total` records. Withdrawals remain disabled regardless of this flag.
- Deposit approval now fails closed with HTTP 409 if the target wallet document still contains legacy `available` or `total` fields. It reads only the canonical `balance` field; do not enable the credit flag until those legacy records are explicitly reconciled.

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
- `POST /admin/wallet-requests/{id}/review` (verified deposits only; withdrawals remain blocked)
- `GET /wallet/deposit-addresses` (enabled shared addresses)
- `GET /wallet/account` (authenticated server-side account, wallet, request and ledger data)
- `GET /wallet/deposit-requests` (authenticated customer deposit history)
- `POST /wallet/deposit-requests` (authenticated USDT TRC20 transaction submission)
- `POST /admin/kyc-requests/{id}/review`
- `POST /admin/support-threads/{id}/status`

The Worker synchronizes the Firebase `admin: true` custom claim only after it has verified the corresponding enabled `admins/{uid}` document. This supports the existing server-side trade functions that also require the custom claim.

## Deposit processing and safety

Customer deposit submissions are bound to the Firebase UID from the verified ID token. The server resolves the enabled shared address, verifies the transaction against the configured USDT TRC20 contract, destination, exact amount, successful receipt and confirmation depth, and prevents duplicate transaction IDs. A request remains pending until an administrator approves it.

Approval re-verifies the transaction and uses one Firestore atomic commit with update-time preconditions to update the request, credit the user's canonical `wallets/{uid}_USDT` balance, create the `walletLedger/{requestId}` record, and write the audit/activity/notification records. Repeated approval calls cannot credit the same request twice.

**Only USDT on TRON (TRC20) has an automatic verifier in this change.** Other configured shared addresses can be stored and displayed, but customer deposit submission for other asset/network pairs is rejected until a matching chain verifier is added. Do not accept real deposits for unsupported pairs as if they were verified. Withdrawal approval remains blocked until a secure payout/signing service exists.

Trade settlement is not exposed by this Worker. The separate draft PR for server-backed plan trades must be reviewed and its billing requirements considered before any deployment.

The overview counts and list endpoints currently return at most 100 documents per collection. Add pagination before using them as full financial reconciliation reports.
