# Khan Enterprise — shop app

Online Android app for a hardware & sanitary shop. All data lives on the shop's server
(`../server`); the phone keeps none and needs internet to work. Built from the masterplan in
`../reports/Hardware sanitary shop app masterplan.md`.

## Run it

```bash
npm install
npx expo start
```

Scan the QR code with **Expo Go** (SDK 58) on an Android phone. All modules used so far
(expo-sqlite, expo-crypto, expo-router) are included in Expo Go. Bluetooth printing will
later need a development build (`npx expo run:android` or `eas build --profile development`).

```bash
npm test          # domain + database tests (Node's built-in runner + node:sqlite)
npm run typecheck
```

## What is built (setup stage)

- **Sign-in:** mobile number + password, checked by the server, which also returns the user's role.
  The server address is fixed in `src/config.ts` (or `EXPO_PUBLIC_API_URL`). There is no sign-up:
  the shop owner is created on the server, and only the owner adds staff (name, mobile, role).
  New accounts start with password and PIN `00000` and must choose their own at first sign-in.
  After that the phone asks only for the 5-digit PIN (checked by the server) until the user signs
  out. The session token is kept in the phone's secure storage.
- **Roles:** Owner, Manager, Salesman, with a deny-by-default permission matrix
  (`src/domain/permissions.ts`). Salesman cannot see cost/profit or other staff's customers.
- PIN lockout after 5 wrong tries; the app asks for the PIN again after 3 minutes in the background or on *Lock*.
- **Products:** brand, category, size, grade, colour, SKU/barcode; base unit + alternate units
  (e.g. 1 bundle = 10 lengths); sale & minimum price; opening stock; low-stock alert.
- **Stock:** append-only movement ledger (stock in with cost, adjustments, damage) with a
  moving-average cost; balances cached and checkable against the ledger.
- **Customers / mistri / suppliers:** phone (BD format), address, SMS consent, opening due,
  receive payment (cash/bKash/Nagad/… with TrxID), add due, reverse a wrong entry,
  WhatsApp due reminder, amount in Bangla words.
- Audit log for every write. Ledgers cannot be edited or deleted (SQLite triggers).
- **Sales memo:** search items, sell in any of the item's units, line + memo discount, ledger
  customer (credit/baki) or walk-in (must pay in full), mistri/referrer, split payments
  (cash/bKash/Nagad… with TrxID). Memo numbers from the server (M-000001). Stock goes out at
  moving-average cost, so the day's gross profit is known.
- **Limits by role:** salesman discount ≤3%, manager ≤10%; selling below minimum price and over a
  customer's credit limit need Owner/Manager. Blocked actions show a ⚠ message (manager-PIN
  override is not built yet).
- **Cancel memo:** Manager same day, Owner any time; reason required. The memo keeps its number
  with a CANCELLED stamp; stock, ledger and money are reversed with new entries.
- **Printing:** memo rendered as HTML → PDF on the phone (Bangla shaped by Android's WebView) in
  58mm, 80mm or A5. "Print" opens Android's print dialog; "Share PDF" sends to WhatsApp or to the
  RawBT app for Bluetooth ESC/POS thermal printers. Header/footer/extra line in Settings.
- Memo list with today's total, payment-method split and gross profit (owner/manager).

## Design

- **Palette** (`src/ui/theme.ts`): glazed-tile white background, PVC-pipe cobalt for actions, brass
  for highlights (memo numbers, selected states), khata red for dues, ledger green for money in.
- **Language:** English by default; Bangla can be chosen in
  Settings (applies at once). All strings live in `src/i18n/strings.ts` with English and Bangla
  side by side; `useI18n()` gives `t()`, money, digits and dates for the current language.
  Printed and shared memos, and the memo slip on screen, are always in Bangla.
- **Type:** Inter for English, Hind Siliguri for Bangla (chosen per language by `textStyle()`).
- **Navigation:** bottom bar with Home, Memos, Stock, Ledger and a raised centre button for a new memo.
  Staff, settings, password & PIN, lock and sign out live in the sheet behind the avatar on Home.
- **Motion** (Reanimated 4): minimal and short, ease-out only, no springs or bounce. Tokens in
  `motion` (`theme.ts`): press 90 ms, fast 150 ms, base 200 ms, sheet 240 ms. Pressed items dim;
  tabs and pages cross-fade; sheets slide up; memo lines fade in/out; colours transition on chips,
  inputs and PIN dots.
- **Shared UI kit:** `src/ui/kit.tsx` (Button, Field, Segmented, Group/Row lists, Sheet, Toast,
  CountUp, EmptyState, Perforation …) and `src/ui/TabBar.tsx`.

## Server

Every screen reads and writes through the server's REST API (`src/api/shop.ts`); the server checks
the role on every call and leaves out what the role may not see. With no connection the app shows
a “No internet” bar with *Retry*. The business rules in `src/db/` run on the server and are
unit-tested here on node:sqlite.

## Not built yet

Quotation/challan, returns/exchanges, manager-PIN override, direct Bluetooth printing (needs a
development build + native module), supplier purchases, reports screen, SMS gateway, a web
dashboard for the server API.

## Layout

```
src/app/        screens (Expo Router)
src/domain/     pure logic: money, quantities, permissions, ids (unit-tested)
src/api/        server calls: sign-in, shop data
src/db/         schema and business rules used by the server (unit-tested on node:sqlite)
src/auth/       session (signed-in user kept until sign-out), PIN lock
src/ui/         shared UI components
```
