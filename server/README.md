# Khan Enterprise — server

Express + SQLite backend for the shop app: mobile number + password sign-in, role-based access control (RBAC),
and the REST API the app uses for everything. The app keeps no shop data on the phone; every read
and write goes through this server. One server holds one shop.

## Run

Needs Node.js 24+ (uses the built-in `node:sqlite`, so there is no native build step).

```bash
npm install
npm run create-shop -- --owner "Owner Name" --phone 01XXXXXXXXX --shop-en "Khan Enterprise" --shop-bn "খান এন্টারপ্রাইজ"
npm start                                  # PORT=4000, DB_FILE=khan-shop-server.db by default
npm run reset-login -- --phone 01XXXXXXXXX # owner forgot password/PIN: back to 00000
npm test                                   # end-to-end tests: two phones + the API
npm run typecheck
```

The server address is fixed in the app (`mobile/src/config.ts`, or `EXPO_PUBLIC_API_URL` at build
time). Phones must reach it: same Wi-Fi (e.g. `http://192.168.0.10:4000`) or a public HTTPS address. Android release builds block plain `http://` unless cleartext traffic is enabled, so use
HTTPS (e.g. behind Caddy/nginx) for anything beyond testing.

## Signing in

1. **Nobody registers in the app.** The shop and its owner are created on the server with
   `npm run create-shop`. After that only the owner adds staff (Staff & roles in the app, or
   `POST /api/users` with name, mobile number and role).
2. **Every new account starts with password `00000` and PIN `00000`.** The first sign-in
   (mobile number + `00000`) only gets a 15-minute change token; the person must choose a new
   password (6+ characters) and a new 5-digit PIN before anything else works. Then they are signed in.
3. **Day to day the phone only asks for the PIN** (`POST /api/auth/unlock`, checked by the server), until the
   user signs out. The server session lasts 30 days from last use.
4. On a phone that isn't connected yet, the first full sign-in connects it to the shop (next free
   letter A, B, C…), which the owner can later disconnect (`POST /api/devices/:id/revoke`).
5. **Forgotten password or PIN:** the owner taps the person in Staff & roles → *Reset password & PIN*
   (back to `00000`, signed out everywhere). The owner's own login is reset on the server with
   `npm run reset-login`.

## Security model

| Layer | How |
|---|---|
| Phone | Each phone is a *device* with a random 256-bit token (`Authorization: Device …`). Only its SHA-256 is stored. Owner can revoke a phone (`POST /api/devices/:id/revoke`). |
| User | Mobile number + password → session token (`Authorization: Bearer …`), 30 days sliding. Passwords are stored only on the server (scrypt, never synced). 5 wrong tries lock the user (1, 2, 4… min); each address may fail 20 times per 15 min. Unknown numbers and wrong passwords get the same answer. Default `00000` accounts can do nothing until they change it. Turning a user off or resetting them ends their sessions. |
| PIN | 5 digits, for unlocking the app on the phone, checked by the server with the same lockout. Stored as salted SHA-256. `00000`, `12345` and repeated digits are refused. |
| Roles | Same deny-by-default matrix as the app (`mobile/src/domain/permissions.ts`): owner, manager, salesman (cashier, storekeeper, delivery as templates). Role is read fresh from the database on every request. |
| Reads | Salesmen never receive cost, average cost or profit, and only see their own customers and memos. |

## API

All amounts are in poisha (৳1 = 100). Errors are `{ "error": "...", "error_bn": "..." }`.

| Method & path | Permission |
|---|---|
| `POST /api/auth/login` | `{ phone, password, device }` → session, or `{ mustChange, changeToken }` for a `00000` account. With a Device token from a connected phone, else connects a new phone |
| `POST /api/auth/change-credentials` | `{ changeToken, password, pin }` (first sign-in, then signs in) or Bearer + `{ currentPassword, password, pin }` |
| `GET /api/auth/me`, `POST /api/auth/logout` | signed in |
| `GET /api/products`, `GET /api/products/:id` | signed in (cost hidden without `cost.view`) |
| `POST /api/products` | `product.edit` (+ `product.edit_price` to set prices) |
| `PATCH /api/products/:id/prices` | `product.edit_price` |
| `POST /api/products/:id/stock` | `purchase.create` (stock in) or `stock.adjust` |
| `GET /api/parties`, `GET /api/parties/:id` | signed in (own customers only without `party.view_all_dues`) |
| `POST /api/parties` | `customer.create` |
| `POST /api/parties/:id/payments` | `payment.receive` |
| `POST /api/parties/:id/dues` | `customer.edit` |
| `POST /api/ledger/:entryId/reverse` | `sale.void` |
| `GET /api/sales`, `GET /api/sales/:id` | signed in (own memos only without `report.view`) |
| `POST /api/sales` | `sale.create` + role discount / min-price / credit-limit rules; numbered `S-000001…` |
| `POST /api/sales/:id/cancel` | `sale.void` (manager: same day only) |
| `GET /api/reports/summary` | `report.view` (profit needs `cost.view`) |
| `GET /api/audit` | `audit.view` |
| `GET/POST /api/users`, `PATCH /api/users/:id` | `user.manage` |
| `GET /api/devices`, `POST /api/devices/:id/revoke` | `user.manage` |
| `GET /api/settings`, `PUT /api/settings` | signed in / `settings.manage` |
| `POST /api/auth/unlock` | `{ pin }` with a session; same lockout as passwords |
| `GET /api/shop`, `PATCH /api/shop` | signed in / `settings.manage` |
| `GET /api/dashboard?date=` | signed in (dues, collections, stock value hidden by role) |
| `GET /api/sales/summary?date=&mine=1` | signed in (own memos only without `report.view`; profit only with `cost.view`) |
| `GET /api/uoms`, `GET /api/products/:id/units` | signed in |

## Design notes

- The server runs the business rules in `mobile/src/db/*.ts` (shared code, unit-tested there).
- Ledgers are append-only (database triggers). Memos are numbered by the server: M-000001, M-000002…
- Requests are handled one at a time on a single SQLite connection; plenty for one shop.
- Deploy: `./deploy.sh` runs the tests, bundles with esbuild (`npm run build` → `dist/`), uploads and
  reloads pm2 (`ecosystem.config.cjs`). The database lives in `~/apps/khan-shop/data/`.
