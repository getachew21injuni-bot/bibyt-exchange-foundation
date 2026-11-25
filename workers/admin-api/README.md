# BIBYT Admin API (Cloudflare Worker)

This Worker connects the BIBYT admin dashboard to Firebase Authentication and Cloud Firestore using a Cloudflare secret. It is intentionally separate from Firebase Hosting.

## Required Cloudflare secret

The existing Worker must have this encrypted secret:

- `FIREBASE_SERVICE_ACCOUNT`: the complete Firebase service-account JSON.

Never commit this JSON, paste it into GitHub, or expose its private key in browser code.

## Required Google Cloud IAM permissions

Grant the service account only the permissions required by this Worker:

- Cloud Datastore User (`roles/datastore.user`) for Firestore REST access.
- Firebase Authentication Admin (`roles/firebaseauth.admin`) for account status and custom-claim synchronization.

The service account must belong to project `bibyt-exchange`.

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
- `POST /admin/wallet-requests/{id}/review` (rejection only)
- `POST /admin/kyc-requests/{id}/review`
- `POST /admin/support-threads/{id}/status`

The Worker synchronizes the Firebase `admin: true` custom claim only after it has verified the corresponding enabled `admins/{uid}` document. This supports the existing server-side trade functions that also require the custom claim.

## Safety limitations

Wallet-request approval is deliberately blocked. Deposit approval must be backed by on-chain transaction verification; withdrawal approval must be connected to a secure payout/signing service. Changing a request status alone must never be represented as moving funds.

Trade settlement is not exposed by this Worker. The separate draft PR for server-backed plan trades must be reviewed and its billing requirements considered before any deployment.

The overview counts and list endpoints currently return at most 100 documents per collection. Add pagination before using them as full financial reconciliation reports.
