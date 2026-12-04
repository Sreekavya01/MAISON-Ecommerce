# Local Product Reviews Testing

This workflow uses only the Firebase Local Emulator Suite. It does not deploy
Functions, rules or indexes and does not read or write production Firebase
data.

## Prerequisites

- Node.js 22 or newer for the Functions runtime.
- Java available on `PATH`.
- Root dependencies and `functions` dependencies installed.
- Firebase CLI is already installed at `functions/node_modules/.bin/firebase.cmd`.

The Auth, Firestore and Functions emulator binaries are not currently cached.
The Firebase CLI downloads them on the first emulator start. If that download
is blocked, install the Firebase CLI with `npm install -g firebase-tools` or
run `npm install` inside `functions`, then retry. No Firebase billing upgrade
is required.

## Start locally

Use separate terminals from the repository root.

1. Start Auth, Firestore, Functions and the Emulator UI:

   ```powershell
   npm.cmd run emulators
   ```

   The configured endpoints are Auth `9099`, Firestore `8080`, Functions
   `5001`, and Emulator UI `4000`.

2. Seed local-only users, a delivered order and a product:

   ```powershell
   npm.cmd run seed:review-emulator
   ```

   The script is hard-wired to the emulator hosts before loading the Admin SDK.
   It creates:

   - Customer: `review-customer@example.test` / `ReviewTest123!`
   - Admin: `review-admin@example.test` / `ReviewAdmin123!`
   - Delivered order: `LOCAL_DELIVERED_REVIEW_ORDER`

3. Start the Vite frontend:

   ```powershell
   npm.cmd run dev
   ```

   In Vite development mode, Auth, Firestore and callable Functions connect to
   the local emulators automatically. Production builds never connect to them.

4. Open the app at `http://localhost:5173` and the Emulator UI at
   `http://127.0.0.1:4000`.

## Review test scenarios

Sign in as the local customer, open My Orders, expand the delivered test order,
and submit a rating, optional title and review. A normal review is written by
the local `submitProductReview` callable and automatically becomes Published.

Repeat with these checks:

- A genuine five-star review publishes.
- A genuine one-star review also publishes; low ratings are not rejected.
- Submit the same product again: the callable returns a duplicate error.
- Use a suspicious phrase, repeated words/characters, URL or inappropriate
  language: the review is saved as Pending.
- Sign in as the local admin and open `/admin-customer-reviews`.
- Filter Pending, approve or reject it, hide a Published review, then republish
  it.
- Open the product page after each change. Only Published reviews affect the
  average, count and 1–5 star breakdown.
- Sign back in as the customer to confirm the current status is visible without
  admin-only fields.

The Emulator UI can be used to inspect Auth users, orders and
`customerReviews`. Stop the emulator process to discard the in-memory data.

## Production safety

`src/firebase.js` only enables emulators when `import.meta.env.DEV` is true.
To intentionally run a local development session against configured Firebase
instead, set `VITE_USE_FIREBASE_EMULATORS=false`. Production builds always use
the existing Firebase configuration and are unchanged.
