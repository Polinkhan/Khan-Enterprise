# Build a ledger-first Bangla shop app

Khan Enterprise should build an **offline-first Android app in React Native (Expo) with local SQLite synced to Supabase Postgres**. The app should be organised around four append-only ledgers (stock movements, party/money ledger entries, sales lines with snapshotted cost, and an audit log) rather than editable stock and due counters. It should print **Bangla memos as raster images** on a cheap ৳3,500–5,000 Bluetooth thermal printer and share A4/A5 PDFs on WhatsApp. The market gap is real but narrow. Generic Bangladeshi khata apps already reach roughly a million merchants each: TallyKhata has about 10M installs and Hishabee about 1.4M, with staff roles and offline mode. None of them advertises the features a hardware & sanitary shop actually depends on: multi-unit items (box ↔ piece ↔ sq ft, length ↔ foot), brand × size × grade variants, quotation → memo → challan flow, mistri/contractor tagging, and full Bangla memo control. Those features are the reason to build rather than buy. The stack fits a Node.js/JavaScript developer: one language (TypeScript) covers app, backend functions and an admin web view. Expected running cost is about ৳0–1,000/month self-hosted, or about ৳3,000–9,000/month fully managed, plus SMS at about ৳0.31–0.40 per message. The main uncertainty is not technical. Shop-floor practice in Bangladesh is almost undocumented in published sources. Mistri commission rules, memo/challan format, units of sale and staff structure are all unverified. Before the data model is frozen, the owner must answer the open questions at the end of this report.

## Fifteen thousand shops sell a catalog generic khata apps cannot model

The target is a large but stressed trade. About **15,000 pipe, tube-well and sanitary shops** operate nationally (about 5,000 in Dhaka), with about Tk 8,000 crore invested. About **80% of traders carry bank loans**, and many shops do retail and wholesale at once ([TBS](https://www.tbsnews.net/node/215647)). The catalog splits into families with very different selling logic. Plastic pipe is a Tk 6,000-crore market led by RFL, National Polymer, Lira, Gazi and others ([The Daily Star](https://www.thedailystar.net/node/2085605)). Faucets and showers exceed Tk 1,500 crore, and more than half of sales are imports ([TBS](https://www.tbsnews.net/node/510118)). Tiles are sold in sizes such as 30×30 and 60×60 cm, as white- or red-body ([TBS](https://www.tbsnews.net/node/270892)). Items are specified by material and diameter in mixed units, such as "160mm SWR" or "1/2–2 inch" ([Othoba](https://ap.othoba.com/pipes)). Price spreads are wide: a local tap costs **Tk 20–500**, an imported one Tk 500–5,000, and faucet sets up to Tk 45,000 ([TBS](https://www.tbsnews.net/node/510118)). The product model therefore has to be a parent product with variant SKUs (brand, material, size, grade, colour, origin), not a flat item list.

Units and prices are where generic apps break. The one well-sourced rule is that **tiles sell per square foot in bulk and per piece in small quantities** ([TBS](https://www.tbsnews.net/node/270892)). Rod sells per tonne and cement per bag ([Financial Express](https://today.thefinancialexpress.com.bd/print/building-material-market-continues-to-be-bearish-1765563096)). Prices move fast: rod jumped **Tk 10,000/tonne in 10 days** ([TBS](https://www.tbsnews.net/economy/rod-prices-jump-tk10000-tonne-10-days-cement-tk25-bag-1384486)), and import costs rose 15–20% within months when the dollar appreciated. Buyers routinely haggle and ask for warranties on local goods ([The Daily Star](https://www.thedailystar.net/node/3121921)). An MRP-only price field fails here. The app needs cost, list price, customer-type tiers, per-line discounts that a role limit caps, price history and bulk price updates. Credit matters just as much. About **70% of retailers with formal financing still sell on credit** ([TBS](https://www.tbsnews.net/features/panorama/how-bangladesh-market-responding-digital-credit-572910)). Construction demand ran at about half of normal in December 2025 ([Financial Express](https://today.thefinancialexpress.com.bd/print/building-material-market-continues-to-be-bearish-1765563096)). A slump like this makes baki aging and credit limits a cash-flow tool, not a convenience.

Competitors split into two camps, and neither covers this vertical. **TallyKhata** (10.3M+ installs, 4.04★) is an ad-supported ledger with Bangla QR. It offers stock only in its paid Gold tier ([AppGoblin](https://appgoblin.info/apps/com.progoti.tallykhata)). **Hishabee** (about 1.4M installs, 4.56★, no ads) is the closest analogue. It offers offline mode, role-based staff access, low-stock alerts and SMS/WhatsApp due reminders, but it publishes no prices and does not mention printing ([Hishabee](https://www.hishabee.io/); [AppGoblin](https://appgoblin.info/apps/com.hishabee.business)). On the other side are one-off desktop packages, including a "Hardware & Tiles Shop" POS at **৳13,000** ([BDStall](https://www.bdstall.com/details/hardware-and-tiles-shop-inventory-software-84981/)). India's Vyapar shows the target feature bar. It offers multi-unit auto-conversion, staff roles that hide purchase prices, and printing to both A4/A5 and 2/3/4-inch thermal printers ([Vyapar](https://vyaparapp.in/business-management-software); [Vyapar printer guide](https://vyaparapp.in/guides/how-to-connect-my-printer-with-vyapar)). Its successful Indian peers grew on a simple record-then-remind loop. OkCredit was sending about 250k WhatsApp reminders a day in 2020 ([OkCredit](https://medium.com/okcredit/record-remind-and-payments-a-full-stack-model-that-ticks-all-the-right-boxes-for-merchants-7a465b01f418)). The user complaints that do surface are lost data after a phone change and single-device limits ([G2](https://www.g2.com/products/khatabook/reviews); [Techjockey](https://www.techjockey.com/compare/khatabook-vs-okcredit)). Cloud backup and multi-device sync are therefore baseline requirements. To steelman buying instead: Hishabee or Vyapar would cover perhaps 60–70% of needs for little money. A custom build earns its cost only if it nails units, variants, challans, mistri tracking and Bangla memos.

## Append-only ledgers make multi-device offline sales safe

The most important architecture decision is **never to store stock or dues as an editable number**. Suppose two phones each sell offline, one selling 3 pieces and the other 2, and then they sync. Last-write-wins on a `stock_qty` column leaves stock off by 2 or 3 instead of reducing it by 5. With a movement ledger, both sales simply merge. Every serious reference converges on this pattern. SKU.io's movement ledger is read-only, and corrections post as new offsetting movements, while cached totals are updated incrementally for speed ([SKU.io](https://www.sku.io/docs/guides/inventory/stock-levels/the-movement-ledger/)). ERPNext cancels a document by posting reversal rows, never by deleting ([Frappe: Immutable Ledger](https://docs.frappe.io/erpnext/immutable-ledger-in-erpnext)). Customer baki and supplier dues follow the same logic. Each posted document writes balanced debit/credit `ledger_entry` rows, and a party's balance is their sum. This "double-entry-lite" design produces correct cash books and party statements without showing the owner any accounting jargon ([Frappe: how transactions affect the ledger](https://docs.frappe.io/erpnext/how-transactions-affect-the-ledger)).

Units of measure follow ERPNext's proven rule. Each item gets **one stock UoM**, and every alternate unit is a per-item conversion factor relative to it. Example: selling 3 cartons with a factor of 10 posts 30 units ([Frappe](https://docs.frappe.io/erpnext/selling-in-different-uom)). The docs warn that a factor entered in the wrong direction silently overstates cost and stock ([Frappe](https://docs.frappe.io/erpnext/purchasing-in-different-unit)). Each sale line must therefore snapshot its unit, quantity, factor and base quantity. History is never recomputed from the current factor. Costing should use **moving weighted average**, which ERPNext recommends for homogeneous, high-volume goods. With 10 units received at 100 and 10 at 120, issuing 15 costs 1,650 under moving average versus 1,600 under FIFO. The method cannot be changed once an item has transactions ([Frappe: FIFO vs Moving Average](https://docs.frappe.io/erpnext/user/manual/en/item-valuation-fifo-and-moving-average)). Snapshotting `unit_cost_at_sale` on each line makes profit reports a cheap query. It also lets a sales return reverse profit exactly.

Corrections follow accounting practice. A **void** is only for a genuine entry mistake. A returned item needs a **credit note** that links to the original memo and records a reason ([Zoho Billing](https://www.zoho.com/billing/academy/billing-basics/what-is-credit-note.html); [Frappe: Sales Return](https://docs.frappe.io/erpnext/user/manual/en/stock/sales-return)). Mark reversals with an explicit `reverses_id`, because ERPNext users report that a shared `is_cancelled` flag cannot tell the original row from the reversal ([Frappe forum](https://discuss.frappe.io/t/how-to-distinguish-original-vs-reversal-gl-entries-after-stock-entry-cancellation/161596)). For daily control, the cash drawer closing compares expected and counted cash and records the variance. Forcing a close past the variance threshold needs a privileged user ([Shopify](https://www.shopify.com/blog/balancing-a-cash-drawer); [NCR Voyix](https://docs.ncrvoyix.com/restaurant/aloha-pos/implementing/drawer_reconciliation/reconciling_the_cash_drawer)).

## Bangla prints only as pixels, and that decides the printing stack

Cheap ESC/POS printers cannot print Bangla text. **Firmware fonts are ASCII-only and do no complex-script shaping.** The working method is to render the memo with a real Bangla font on the phone, where Android shapes conjuncts correctly, convert it to a 1-bit bitmap, and send it as a raster image. A reference React Native bridge does exactly this for Bangla over Bluetooth SPP, Wi-Fi (TCP 9100) and USB ([react-native-printer-kit](https://github.com/DeveloperRejaul/react-native-printer-kit)). Its zero GitHub stars make it a pattern to copy, not a dependency. The Kotlin DantSu library is the usual base for a small custom native module ([DantSu](https://github.com/DantSu/ESCPOS-ThermalPrinter-Android)). Two traps need avoiding. The popular `react-native-esc-pos-printer` works with **Epson TM printers only** ([GitHub](https://github.com/tr3v3r/react-native-esc-pos-printer)), and the classic `react-native-bluetooth-escpos-printer` has had no publish in about 7 years ([npm](https://www.npmjs.com/package/react-native-bluetooth-escpos-printer)). Cheap printers also differ in which bitmap command they accept, so test against the exact model bought ([Arduino forum](https://forum.arduino.cc/t/thermal-printer-not-printer-bitmap/1137891)). Classic-Bluetooth printers do not connect to iPhones at all. That makes the product Android-first, whichever framework is chosen.

That constraint removes the main argument for Flutter, whose thermal-printing ecosystem is broader but fragmented ([pub.dev](https://pub.dev/packages/pos_universal_printer)). Every framework needs the same raster pipeline anyway. React Native with Expo lets a JavaScript developer write app, backend and admin web in one language. Expo officially documents the synced-SQLite pattern with PowerSync and Supabase ([Expo blog](https://expo.dev/blog/what-synced-in-app-sqlite-brings-to-expo-apps)). The sync choices are now clear-cut. **Realm/Atlas Device Sync reached end of life on 30 September 2025** ([MongoDB](https://mongodb.com/docs/atlas/device-sdks/deprecation)). WatermelonDB reportedly fails to build on RN 0.76+ ([RxDB](https://rxdb.info/articles/alternatives/watermelondb-alternative.html)). PowerSync keeps on-device SQLite in step with Postgres, and an official Supabase guide exists ([PowerSync](https://docs.powersync.com/integration-guides/supabase-+-powersync)). For A4/A5 memos and challans, generate HTML with an embedded Bangla font and convert it to PDF through the Android WebView (expo-print). Whether Bangla shapes correctly in expo-print output on Android has **not been field-tested**, so it is a week-one spike.

## Bangladesh rules favour a plain memo, manual wallet entries and consent notices

VAT should be an optional mode, not the default. A January 2025 ordinance lowered **mandatory VAT registration to turnover above BDT 50 lakh**, with turnover-tax enlistment at BDT 30–50 lakh ([DFDL](https://www.dfdl.com/insights/legal-and-tax-updates/bangladesh-updates-on-amendments-to-the-vat-law/)). NBR's own FAQ still shows older thresholds ([NBR](https://nbr.gov.bd/faq/vat-faq/eng)), and the FY2026-27 budget proposed a further "simplified turnover tax regime" ([KPMG](https://kpmg.com/us/en/taxnewsflash/news/2026/07/tnf-bangladesh-tax-measures-in-national-budget-fy-2026-2027.html)). Only BIN holders issue Mushak 6.3 invoices. Secondary sources list its fields as BIN, buyer BIN, VAT rate and amount, and a sequential serial number, with 5-year retention ([rakibhassan.eu](https://rakibhassan.eu/mushak-6-3-vat-invoice-bangladesh/)). A busy tiles dealer can cross ৳50 lakh a year, which is about ৳4.2 lakh a month, so a turnover alert is useful. EFD/SDC devices come only from NBR-contracted vendors, and the retail rollout has stalled ([Financial Express](https://thefinancialexpress.com.bd/economy/retail-vat-collection-flops-on-efd-setback)). The app must never claim "NBR compliant".

Payments should be **recorded manually by method**: cash, bKash, Nagad, Rocket, Upay, bank, cheque or due, with an optional TrxID and support for split payments. The shop's existing static Bangla QR should print on the memo. API collection through bKash Tokenized Checkout needs per-merchant onboarding with a trade license, bank account and website or app, and it is built for e-commerce ([bKash](https://www.bkash.com/index.php/en/business)). Bangla QR is everywhere: bKash alone has deployed about **800,000 interoperable QRs** ([Daily Star](https://www.thedailystar.net/supplements/the-qr-era/news/bkash-deploys-800000-interoperable-bangla-qrs-4232551)), and Bangladesh Bank set the interchange fee at zero ([Financial Express](https://thefinancialexpress.com.bd/trade/bangla-qr-misuse-raises-concerns-over-mfs-sustainability)). SMS due reminders go through BTRC-listed aggregators. Alpha SMS charges about **৳0.31–0.40 non-masking and ৳0.56–0.64 masking** per SMS, with a ৳1,500 minimum recharge ([sms.net.bd](https://sms.net.bd/Pricing)). Bangla Unicode fits only 70 characters per segment, so a Bangla message costs roughly twice as much ([Telerivet](https://www.telerivet.com/blog/bangladesh-sms-compliance-btrc-masking)). WhatsApp sharing through the Android share sheet costs nothing.

Data protection is real but light for this use case. The **Personal Data Protection Ordinance 2025** requires informed consent, purpose limitation, security and breach notification. Penalties reach BDT 20 lakh and/or 7 years, and some sections take effect 18 months after the November 2025 gazette ([Daily Star](https://www.thedailystar.net/tech-startup/news/bangladeshs-personal-data-protection-ordinance-2025-key-takeaways-4015401)). Cross-border transfer needs "equivalent protection". Officials say there is no blanket localization ([Prothom Alo](https://en.prothomalo.com/amp/story/bangladesh/government/teeopu4dfv)), but one commentary describes localization for "restricted" data added by amendment ([Jural Acuity](https://juralacuity.com/personal-data-protection-ordinance/)). Whether the 2026 parliament ratified the ordinance is unknown. Customer names, phones and dues count as ordinary personal data, so hosting in Singapore or Mumbai is probably acceptable. **No hyperscaler region exists in Bangladesh**, and enterprises reach the clouds via Singapore ([Inflect](https://inflect.com/datacenters/apac/bangladesh/dhaka)). Keep the deployment region-portable in case the rules tighten.

## The masterplan

### 1. Product vision and scope

**Vision:** "Every memo, every taka of baki, every box of tiles: recorded in Bangla, on the counter phone, with or without internet." The app replaces the carbon-copy memo pad, the baki khata and the stock register for a single hardware & sanitary shop. Owner control over staff is a first-class feature. The schema is multi-tenant from day one (`tenant_id` and `branch_id` on every row), so a second branch or a SaaS offering for other shops needs no migration ([AWS RLS guidance](https://docs.aws.amazon.com/prescriptive-guidance/latest/saas-multitenant-managed-postgresql/rls.html)). **In scope:** Android phones and tablets, an optional Sunmi handheld, a read-mostly owner web dashboard, and Bangla and English. **Out of scope for v1:** iOS, NBR e-filing, payment-gateway APIs, e-commerce, and accounting beyond double-entry-lite.

### 2. Prioritised feature list

| Area | MVP (launch in shop) | Phase 2 (vertical depth) | Phase 3 (scale & SaaS) |
|---|---|---|---|
| Products & stock | Categories, brands, product + variant SKUs; base UoM + alternate units with factors; purchase cost, sale price, min price; opening stock; stock movement ledger; low-stock list; product photo; search in Bangla and English | Customer-type price tiers (retail/contractor/wholesale); bulk price update by brand/category; price history; internal barcode generation + camera/HID scan; tile shade/lot batches; damaged location; physical stock count with reconciliation | Multi-branch stock + transfers; supplier price lists; reorder suggestions; serial/warranty tracking for pumps and geysers |
| Sales | Memo (cash/credit/split payment), line + memo discount with role cap, walk-in cash customer, credit note/return, same-day void with reason, per-device memo numbering | Quotation → memo conversion; delivery challan with partial delivery (`stock_on = invoice \| challan`); exchange screen; mistri/referrer tag on memo | Sales orders/reservations; project/site billing for contractors |
| Customers & baki | Customer by phone, opening due, running balance, receive payment (auto-allocate oldest first), statement PDF to WhatsApp, dues list | Credit limit + aging 0–30/31–60/61–90/90+; SMS receipt and due reminders; mistri commission ledger; Hal Khata (Bangla-year) dues view | Customer self-view link; dynamic QR/payment links through an aggregator |
| Suppliers & money | Supplier ledger, purchase entry (updates moving average), supplier payment, expenses, cash/bKash/Nagad/bank money accounts | Daily cash closing with variance; purchase returns; landed cost (freight/loading); cheque status | Scheme/target tracking; damage/short-delivery claims |
| Printing & sharing | Bangla raster memo on 58/80mm Bluetooth printer; A5/A4 PDF + WhatsApp share; shop QR/merchant no. on memo | Challan and quotation templates; label printing via the same bitmap pipeline | Sunmi built-in printer path; custom template designer |
| Access & control | Owner, Manager, Salesman roles; PIN switch on trusted device; cost/profit hidden from salesman; audit log | Full permission matrix + role limits; manager-PIN override approvals; remote approval push to owner; device revoke | Custom roles per tenant; separation-of-duties enforcement reports |
| Reports | Daily sales by payment method/salesman, dues list, stock on hand, gross profit (owner only) | Profit by item/brand/category, slow/dead stock, cash book, void/discount-override watch list | VAT mode (Mushak 6.3 print, turnover alerts, return summaries); Excel export scheduler |

The MVP order of work follows the competitive analysis. **Multi-unit variants plus Bangla memo printing plus baki** are what the shop cannot get from a free app. Reminders, challans and mistri commissions come next, because their rules are still unverified.

### 3. Recommended tech stack and architecture

| Layer | Choice | Why (and fallback) |
|---|---|---|
| App | React Native + Expo (dev builds, `expo prebuild`, New Architecture), TypeScript | Same language as Node; Expo documents the synced-SQLite pattern ([Expo](https://expo.dev/blog/what-synced-in-app-sqlite-brings-to-expo-apps)) |
| Local DB | SQLite via op-sqlite (PowerSync driver) or expo-sqlite + Drizzle | JSI-based and fast on large joins ([PowerSync](https://powersync.com/blog/react-native-local-database-options)); avoid WatermelonDB and Realm |
| Sync | PowerSync (cloud Free → Pro $49, or self-hosted open edition) | Local reads; writes go through an upload queue to backend validation ([PowerSync RN docs](https://docs.powersync.com/client-sdk-references/react-native-and-expo)). **Plan B:** hand-written outbox table + Node endpoint + `since` cursor pull, feasible because data is append-only |
| Backend | Supabase Postgres + RLS + Edge Functions/Postgres RPC for posting logic | Plain Postgres, so migrating off later is easy; `memberships(user, shop, role)` drives RLS and PowerSync buckets |
| Auth | Owner: email/password or OTP via a BD SMS gateway; staff: 4–6 digit PIN on owner-trusted devices | Vyapar uses 4-digit per-user passcodes on shared devices ([Vyapar](https://vyaparapp.in/blog/user-roles-permissions-vyapar/)); avoid Twilio-priced SMS |
| Thermal printing | Memo as React view at 384 px (58mm) / 576 px (80mm) → react-native-view-shot → 1-bit dither → `GS v 0` bands → custom ~200-line Expo Kotlin module (DantSu/BluetoothSocket) for SPP/TCP/USB | Works with Xprinter/Rongta; avoids code pages ([printer-kit pattern](https://github.com/DeveloperRejaul/react-native-printer-kit)) |
| PDF | HTML + base64 Noto Sans Bengali/Hind Siliguri → expo-print → expo-sharing (WhatsApp) | WebView shaping; jsPDF-style generators break conjuncts |
| Scanning | HID barcode gun at counter; expo-camera for occasional scans | Many items have no barcode, so print internal Code128 labels |
| Updates & distribution | Direct APK for the single shop, Play Store later; EAS Update for JS fixes (free to 1,000 MAU) ([Expo pricing](https://expo.dev/pricing)) | Native printer changes require a new build |
| Hosting region | Supabase/VPS in Singapore (or Mumbai) | No BD hyperscaler region; keep it region-portable |
| Owner web | Small React/Next.js dashboard on the same Supabase | Reports, price bulk-edit, audit log on a big screen |

**Sync rules:** client-generated UUIDv7 IDs on every row. Stock movements, ledger entries, payments and audit rows are insert-only and merge without conflict. Last-write-wins (with audit) applies only to master data such as names, prices and phone numbers. A sale that drives stock negative is accepted and flagged for review, not rejected. Memo numbers carry a device prefix (`A-000123`), so printed offline memos stay unique. The server rejects or flags invalid uploads, such as a discount above the role cap.

### 4. Core data model

| Group | Entities (key fields) |
|---|---|
| Tenancy | `tenant` → `branch` (invoice prefix) → `location` (shop floor / godown / damaged / in-transit); `device` (trusted, revoked_at); `doc_sequence` |
| Catalog | `category` (tree), `brand`, `uom` (code, must_be_whole), `product` (template: category, brand, base_uom, is_stock_item, track_batch/serial), `product_variant` (sku, attributes: size/material/grade/colour/origin, reorder_level, default/min sale price, last_purchase_price), `item_uom_conversion` (variant, uom, factor_to_base DECIMAL(18,6), sale/purchase default, own_price nullable), `barcode` (variant, uom, code), `batch` (tile shade/caliber lot), `price_tier` |
| Stock ledger | `stock_movement` (INSERT-only: variant, location, batch, qty_base signed, unit_cost, value_change, movement_type ∈ opening/purchase_receipt/purchase_return/sale_issue/sale_return/transfer/adjustment±/damage_out/count_correction, source_doc, reverses_movement_id, reason, created_by, device_id); `stock_balance` cache (qty, avg_cost, value, version) updated in the same transaction and checked nightly against SUM; `stock_count` + lines; `stock_adjustment` |
| Sales | `sales_document` (doc_type quotation/memo/credit_note, doc_no, customer nullable, salesman, **referrer_id** (mistri), status draft→posted→partially_paid→paid / cancelled, discounts, round_off, tax, grand_total, paid, due, source_doc_id, cancel_reason); `sales_line` (variant, uom, qty_txn, factor, qty_base, list/unit price, discount share, **unit_cost_at_sale**, delivered/returned qty); `delivery_challan` + lines |
| Parties & money | `party` (type customer/supplier/both/mistri, phone unique, credit_limit, credit_days, opening via opening document, consent_sms_at); `ledger_entry` (INSERT-only, account_kind party/money/income/expense/inventory/cogs, debit, credit, source_doc, reverses_entry_id; Σdebit = Σcredit per document); `money_account` (cash drawer, bank, bKash, Nagad, cheque); `payment` (method, TrxID, cheque status) + `payment_allocation`; `expense`; `cash_session` (float, expected, counted, denominations, variance) |
| Mistri | `commission_rule` (per mistri: % of memo / per item / fixed; TBD by owner), `commission_entry` posted to the mistri's party ledger as payable |
| Control | `role`, `role_permission`, `role_limit` (max_discount_pct, max_void_amount), `user` (pin_hash), `user_role`, `session`, `approval_request` (type, payload snapshot, requested_by ≠ decided_by), `audit_log` (INSERT-only, before/after JSON) |

**Rules that matter:** money is stored as integer poisha or NUMERIC(18,2), and quantities as NUMERIC(18,4–6), never floats. Every document has a `business_date`. There is no backdated stock posting: corrections are today-dated reversals, which avoids re-averaging. Opening dues and stock enter once as an `opening` document. Tiles store base = box (or piece) with sq ft as a derived pricing and display unit, so stock stays in whole boxes. The invoice-level discount is prorated across lines so that returns and line profit stay correct.

### 5. Role and permission matrix

This is adapted from the synthesised matrix in the research notes and from Vyapar's defaults (non-admins cannot edit or delete transactions or see purchase prices) ([Vyapar](https://vyaparapp.in/blog/user-roles-permissions-vyapar/)). It is enforced **server-side, deny by default**, per OWASP ([OWASP](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html)). ✓ = allowed, ~ = limited or needs manager-PIN approval, own = own records only.

| Permission | Owner | Manager | Salesman | Cashier | Storekeeper | Delivery |
|---|---|---|---|---|---|---|
| Create quotation / memo | ✓ | ✓ | ✓ | ✓ | – | – |
| Discount | any | ≤10% | ≤3–5% (~ above) | ~ | – | – |
| Sell below min price / cost | ✓ | ~ | – | – | – | – |
| Void / amend posted memo | ✓ | ~ same day | – | – | – | – |
| Return / credit note | ✓ | ✓ | ~ | ✓ | – | – |
| Sell on credit beyond limit | ✓ | ~ | – | – | – | – |
| Receive payment | ✓ | ✓ | ~ | ✓ | – | ~ on delivery |
| Supplier payment / expense | ✓ | ~ | – | ✓ | – | – |
| Open / close cash drawer; force close | ✓ / ✓ | ✓ / ~ | – | ✓ / – | – | – |
| See cost, margin, profit | ✓ | ~ configurable | – | ~ | – | – |
| Purchase entry | ✓ | ✓ | – | ~ | qty only | – |
| Stock adjust / damage write-off | ✓ | ~ | – | – | request | – |
| Product & price edit | ✓ | ✓ | – | – | non-price | – |
| Dues list / party balances | ✓ | ✓ | own customers | ✓ | – | – |
| Users, roles, devices, settings, export, audit log | ✓ | – | – | – | – | – |
| Update challan (delivered, photo) | ✓ | ✓ | – | – | ✓ | ✓ |

For a small shop, the MVP ships only Owner, Manager and Salesman. The others are templates the owner can switch on. Separation of duties: no user approves their own override, adjustment or cash variance. After 5 wrong PINs the account locks with backoff and the owner is alerted. Idle auto-lock happens after 2–5 minutes.

### 6. Memo layout guidance

The format of a Bangladeshi hardware memo is **unverified**. Collect 3–5 real memo pads, plus a challan and a quotation, from Khan Enterprise and neighbouring shops before finalising. The proposed default, top to bottom, has six parts. (1) Header: shop name in Bangla (large) and English, proprietor line, address, mobile numbers, trade license no., optional BIN, and an optional row of brands dealt. (2) Memo no. (device-prefixed), date and time, salesman. (3) Customer name, phone, address/site, and optional mistri name. (4) Line table: SL / বিবরণ (description incl. brand + size) / পরিমাণ + unit / দর / টাকা. (5) Totals block: subtotal, discount, net total, paid (with method and TrxID), **previous due, total due now**, and amount in words in Bangla ("… টাকা মাত্র"). (6) Footer: static Bangla QR or bKash/Nagad merchant number, terms line (e.g. "ক্রয়কৃত মাল ফেরত নেওয়া হয় না", configurable), warranty note, and signature lines on A5/A4 only. On 58mm the description wraps onto its own line above the quantity/rate/amount row. Use 80mm if memos usually run past about 10 lines. Keep the raster image compact, because image printing over cheap Bluetooth is slower than text. Numbers and totals can go in ESC/POS text mode if speed matters. A cancelled memo reprints with a "বাতিল / CANCELLED" stamp and keeps its number. VAT mode swaps in the Mushak 6.3 fields.

### 7. Bangladesh-specific checklist

| Topic | Implementation |
|---|---|
| VAT/Mushak | Off by default; Settings → "VAT registered" enables BIN, rate (default 15%, confirm with accountant; the trade has also seen a 5% VAT on new products ([TBS](https://www.tbsnews.net/node/215647))), Mushak 6.3 layout, non-editable serials, buyer BIN, 5-year export; turnover tracker alerting at ৳30 lakh / ৳50 lakh |
| Data protection | Bilingual one-line notice + `consent_sms_at` when adding a customer; edit/delete customer (anonymise where ledger history must stay); encryption in transit/at rest; role-limited views; audit log; written breach-response note; no precise GPS; region-portable hosting |
| Payments | Method enum (Cash, bKash, Nagad, Rocket, Upay, Bank/Card, Cheque, Due), TrxID field, split payments, partial payments against due; QR image stored in settings and printed; never store wallet PINs |
| SMS | Pluggable provider interface (Alpha SMS first); show segment count and cost; default short templates; Bangla template optional (2× cost); queue offline; transactional only; masking sender ID optional |
| WhatsApp | Share sheet / `wa.me` link with memo or statement PDF; no Business API in MVP |
| Localization | Bangla-first UI; Bangla digits + lakh/crore grouping with a custom formatter (Hermes Intl for bn-BD may be incomplete); ৳ symbol; amount in words in Bangla and English; Gregorian dates with optional Bangla date; NFC-normalised mixed Bangla/English search; Noto Sans Bengali / Hind Siliguri (OFL) bundled |

### 8. Hardware shopping list (BDT)

| Item | Recommended pick | Price | Note |
|---|---|---|---|
| Counter printer (58mm, BT + USB) | Xprinter XP-P502A | ৳3,500 ([BDStall](https://www.bdstall.com/details/xprinter-xp-p502a-mini-wireless-bluetooth-printer-135623/)) – ৳5,000 ([Star Tech](https://www.startech.com.bd/xprinter-xp-p502a-receipt-printer)) | Default choice; confirm `GS v 0` support in store |
| Alt 58mm Bluetooth | Xprinter XP-58IIH | ৳3,900 ([Ultratech](https://www.ultratech.com.bd/xprinter-xp-58iih-bluetooth-58mm-receipt-printer)) | |
| Portable 58mm (delivery/site) | PT-210 | ৳4,500 ([Star Tech](https://startech.com.bd/pt-210-portable-bluetooth-thermal-receipt-pos-printer)) | Phase 2, for challans at site |
| 80mm (long memos) | Xprinter XP-N160II | ৳8,000–8,500 ([BDStall](https://www.bdstall.com/details/xprinter-xp-n160ii-160mms-thermal-receipt-pos-printer-41006/)) | Confirm the Bluetooth/LAN variant; XP-Q80A (৳6,100) is USB-only ([BDStall](https://www.bdstall.com/details/xprinter-xp-q80a-usb-thermal-receipt-printer-137896/)) |
| All-in-one handheld (optional) | Sunmi V2s 2GB/16GB or 3GB/32GB | ৳17,400–28,000 ([PC House](https://www.pchouse.com.bd/sunmi-v2s-handheld-pos-terminal-with-printer-1gb-8gb); [Star Tech](https://www.startech.com.bd/sunmi-v2s-handheld-pos-terminal-3-32gb); [Tech Land](https://www.techlandbd.com/sunmi-v2s-pos-terminal-2gb-16gb-nfc-label)) | Needs a separate Sunmi printer SDK path, so Phase 3 |
| Counter phone/tablet | Existing Android phone | ৳0 | Price not researched for new units |
| Barcode gun (HID), A4 printer, label printer, paper rolls | — | Not researched | Price at purchase time |
| Comparison: turnkey PC bundle | PC + 80mm + label printer + scanner + drawer | ৳65,000 ([BDStall](https://www.bdstall.com/pos-software/)) | Not needed for this design |

**Minimum MVP outlay: about ৳3,500–5,000** (one 58mm printer, using the existing phone). Add ৳8,000–8,500 for an 80mm printer or ৳17,400+ for a Sunmi only if field use calls for it.

### 9. Phased timeline with milestones

These are estimates for one developer working full-time. Double them for part-time work.

| Weeks | Phase | Milestone (exit criterion) |
|---|---|---|
| 0–1 | Discovery & spikes | Owner answers the open questions; real memos collected; **print spike:** Bangla memo bitmap printed on the purchased Xprinter; **PDF spike:** expo-print Bangla shaping verified; PowerSync + Supabase hello-world syncing two phones |
| 2–4 | Foundations | Schema + RLS + posting RPCs; UoM/variant catalog; stock movement ledger; product entry with alternate units; opening stock import from Excel |
| 5–7 | Sales & baki | Memo with discount caps, split payments, credit; customer ledger, payment allocation, statement PDF; returns/voids with reasons; per-device numbering |
| 8–9 | Control & print | Roles (Owner/Manager/Salesman), PIN switching, trusted devices, audit log; thermal + A5 memo templates; WhatsApp share; daily sales/dues/stock/profit reports |
| 10 | **MVP pilot** | Runs in parallel with the paper memo pad for 2 weeks; day-end reconciliation of app stock and cash against reality |
| 11–12 | MVP go-live | Paper pad retired; backups and Excel export verified; restore tested on a fresh phone |
| 13–20 | Phase 2 | Price tiers + bulk update; quotation → memo → challan; mistri commission ledger; SMS reminders + aging/credit limits; cash closing; purchase returns; stock count; barcode labels |
| 21–32 | Phase 3 | Multi-branch + transfers; owner web dashboard depth; VAT mode; Sunmi path; custom roles; SaaS onboarding if pursued |

### 10. Running-cost estimate (monthly, one shop)

| Line | Lean | Recommended | Fully managed |
|---|---|---|---|
| Supabase | Free ($0; pausing rules unverified) | Pro $25 ([Supabase](https://supabase.com/pricing)) | Pro $25 |
| Sync | Self-hosted PowerSync open edition on a $6–12 VPS | PowerSync Free (2 GB synced; **deactivates after 1 week idle**) ([PowerSync](https://powersync.com/pricing)) | PowerSync Pro $49 |
| SMS | ~300 English reminders × ৳0.40 ≈ ৳120 | ~300 Bangla 2-segment reminders ≈ ৳240 | ~1,000 messages ≈ ৳400–800 |
| EAS Update | Free (1,000 MAU) | Free | Free |
| **Approx. total** | **≈ ৳1,000–1,500** | **≈ ৳3,000–3,500** | **≈ ৳9,000–10,000** |

The notes put $25–75/month at about ৳3,000–9,000. Also budget the ৳1,500 minimum SMS recharge as a one-time cost ([sms.net.bd](https://sms.net.bd/Pricing)), plus a one-time Play Console fee if publishing (reported at $25, unverified). The "Recommended" column is safe for daily use. During development pauses longer than a week, either keep a heartbeat job or accept PowerSync Free reactivation.

### 11. Risks and mitigations

| Risk | Likelihood / impact | Mitigation |
|---|---|---|
| Bangla raster printing fails or is slow on the chosen printer | Medium / high | Week-1 spike before buying more units; buy from a shop that will let you test; banded raster, compact layout; text mode for digits; Kotlin module fallback |
| expo-print mis-shapes Bangla in PDF | Medium / medium | Week-1 spike; fallback: render the memo view to PNG and wrap it in a PDF, or share the PNG |
| Stock/due drift from offline multi-device edits | High if counters are used / high | Append-only ledgers, UUIDv7, server-side validation, nightly SUM-vs-cache check |
| Sync vendor change (PowerSync pricing, ElectricSQL turmoil, Realm EOL precedent) | Medium / medium | Plain Postgres + SQLite schema; outbox Plan B kept viable; self-hostable PowerSync |
| Staff resist the app or bypass it | High / high | Bangla-first, minimal typing, recent-items and favourites, 2-week parallel run, owner sees audit log and void/discount reports |
| Domain rules wrong (units, commissions, memo format are unverified) | High / medium | Owner interview + memo collection before schema freeze; keep commission rules configurable |
| Wrong UoM factor direction overstates stock and cost | Medium / high | Factor entry as "1 box = 15.5 sq ft" sentences; preview the conversion; snapshot factors on lines |
| VAT/data-law changes under the new parliament | Medium / medium | VAT as an optional mode; region-portable hosting; accountant and lawyer review before SaaS |
| Phone loss or data loss | Medium / high | Cloud as primary backup, restore-on-new-device flow tested at go-live, manual Excel/.db export |
| Collection risk in the construction slump | High / high (business) | Credit limits, aging, reminders, and a dues dashboard on the owner's home screen |

### 12. Open questions the shop owner must answer

Each of these is marked UNVERIFIED or a gap in the research. Answer them before week 2.

1. **Units:** For each family (PVC/GI/PPR pipe, fittings, tiles, sanitaryware, paint, wire, nails/screws, rod/cement if stocked), what units do you buy in and sell in? Is pipe sold per 20-ft length, per foot, or both? How many pieces per tile box, and what sq ft per box, for each size you stock?
2. **Catalog:** Which categories and brands do you stock? Roughly how many distinct items (SKUs)? Do you sell rod and cement, or electrical goods, tanks, tools?
3. **Pricing:** Do you keep separate retail, contractor and wholesale prices? How often do company price lists change? What maximum discount may each salesman give without asking you?
4. **Mistri/plumber commission:** Do you pay referral commission? If so, as a % of the bill, a fixed amount per job, or per item? Paid in cash immediately or settled later? Should it appear on the customer's memo or stay hidden?
5. **Memo/challan/quotation:** Please share your current memo pad, any challan and any quotation. What header details, brands and terms must appear? Do you need a carbon/customer copy, or is a WhatsApp PDF enough? 58mm or 80mm roll, or A5 sheets?
6. **Credit (baki):** Which customers get credit? Typical credit period? Do you want credit limits enforced (warn or block)? Do you collect dues at Hal Khata? Which customers may receive SMS reminders, and in Bangla or English?
7. **Returns:** Do contractors return unused fittings after a job? Within what period, and at full price?
8. **Delivery:** Do you deliver to sites? Is goods leaving the shop later than the memo (partial delivery) common?
9. **Staff:** How many people work the counter, and what roles (manager, salesman, cashier, delivery)? Do they share one phone? What do you most want to stop: unrecorded cash sales, unauthorised discounts, stock pilferage, or credit given without approval?
10. **Suppliers:** Do you buy on supplier credit, and on what terms? Do you track company targets, schemes, or damage claims?
11. **Payments:** Which wallets do you accept (bKash, Nagad, Rocket, Upay)? Do you already have a Bangla QR to print on memos?
12. **VAT and identity:** Is the shop VAT-registered (BIN) or enlisted for turnover tax? Roughly what is annual turnover? Which trade license number should print?
13. **Branches/godown:** Is there a godown separate from the shop floor? Any plan for a second branch?
14. **Devices & connectivity:** What Android phones exist now? How reliable are internet and power at the shop?
15. **Ambition:** Is this only for Khan Enterprise, or a product to sell to other shops later? The answer decides how soon to invest in SaaS onboarding and Play Store distribution.

## Conclusion

The research changes where the difficulty sits. Bangla printing looks like the hard part, but it reduces to a known recipe (render, dither, send raster bands) that is the same in every framework. Sync looks like the hard part, but it becomes routine once stock and dues are append-only ledgers rather than counters. What remains hard is the shop's own rules. Units of sale, mistri commissions, memo conventions and staff controls are essentially undocumented for Bangladeshi hardware retail, and the competitors' silence on them is both the opportunity and the risk. The cheapest insurance is therefore not code. It is one afternoon with the owner, a stack of real memo pads, and a ৳3,500 printer tested in week one.

The strategic implication is that Khan Enterprise is building two things. One is a tool for one shop. The other is an option on a vertical SaaS product in a segment of about 15,000 shops that TallyKhata and Hishabee are not prioritising, since their roadmaps lean toward payments and lending. Putting `tenant_id` on every row, building an RLS-backed Postgres and keeping the hosting region portable costs almost nothing now. It keeps that option open without slowing the MVP.
