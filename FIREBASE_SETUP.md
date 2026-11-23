# BIBYT Firebase setup

This guide applies to the `feature/bibyt-platform-expansion` development branch.

## Firebase project

- Project ID: `bibyt-exchange`
- Authentication: Email/Password
- Database: Cloud Firestore, default database
- Billing: Firebase Spark plan; do not enable Blaze for this setup.

## Administrator account

The intended primary administrator is the existing Firebase Authentication account:

- Email: `getachew21.inj.uni@gmail.com`
- UID: `C7LESxvhyTVbjK5DozqsWnL83BS2`

Verify control of the email address before granting administrator access. Never share the account password.

After verifying the account, a Firebase project owner must create this document manually in Firestore Console:

- Collection: `admins`
- Document ID: `C7LESxvhyTVbjK5DozqsWnL83BS2`
- Field: `enabled`
- Type: Boolean
- Value: `true`

Do not create administrator documents from browser code. The Firestore rules intentionally deny client-side admin role creation, updates, and deletion. To revoke access, a project owner can delete the document or set `enabled` to `false` in the Firebase Console.

## Firestore rules and simulator notes

Publish the reviewed `firestore.rules` file from this branch only after checking it against the intended app behavior.

Rules Playground tests need realistic data:
- A `get` test for an existing request, KYC item, notification, support thread, or message must include an existing resource with its `uid` field. Testing a made-up document path without resource data can produce a null-value error because the rule checks `resource.data.uid`.
- A `create` test must include the full request resource. The `createdAt` field must be a timestamp, not a text string.
- An admin read is expected to be denied until the enabled admin document above exists.

## Current security boundary

The browser Firestore service supports profile metadata, pending wallet requests, KYC request metadata, support threads/messages, recipient notifications, and administrator review metadata.

Wallet documents and ledger entries are read-only to browser clients. Approving a deposit or withdrawal request only changes its review status; it does not credit a balance, send cryptocurrency, or settle a blockchain transfer. No private keys, service-account credentials, or payment secrets belong in frontend code.

This Firebase Spark implementation does not include trusted server-side settlement. Keep real-money deposits, withdrawals, custody, and trading execution disabled until a separately secured backend and legal/compliance review are available.
