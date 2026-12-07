# Data Model, Business Logic & RBAC for a Hardware & Sanitary Shop (Inventory, Sales, Credit Ledger, Access Control)

> Research notes, Dec 2026. Sources are mostly official ERP/POS documentation (ERPNext/Frappe, Zoho, Vyapar, NCR, Oracle), the OWASP cheat sheet, NIST RBAC pages and AWS guidance, plus some practitioner blogs (marked as such). Schema and permission matrices under **Inferences** are my synthesis for a developer to turn into tables. They are not quoted from any one source.

---

## 1. Inventory modeling (products/variants, SKUs, UoM conversion, barcodes, reorder, batch/serial, damage, adjustments, counts)

### Takeaway
Store every quantity in one **base (stock) UoM per item**. Express each alternate UoM (box, carton, dozen, foot) as a per-item conversion factor *relative to the stock UoM*, and post ledger entries only in the stock UoM. Model variants as separate sellable SKUs under a parent "product/template". Treat damaged stock, adjustments and physical counts as movements, never as direct edits.

### Cited Findings
- ERPNext keeps UoM names in a plain list and stores conversion rates separately, as a per-item "UoM Conversion Factor". — [Frappe docs: UOM](https://docs.frappe.io/erpnext/user/manual/en/stock/uom)
- The conversion factor is always relative to one Stock UoM. Example: a carton of 10 with stock UoM "Unit" has factor 10, so selling 3 cartons posts a stock qty of 30 units. — [Frappe: Selling in different UOM](https://docs.frappe.io/erpnext/selling-in-different-uom)
- Purchases can use a different UoM, e.g. 10 boxes × factor 20 = 200 Nos. Whatever purchase UoM is used, stock ledger posting is done in the item's default (stock) UoM. The docs warn that getting the factor direction wrong overstates cost and stock. — [Frappe: Purchasing in different unit](https://docs.frappe.io/erpnext/purchasing-in-different-unit)
- A UoM can be flagged "Must be Whole Number", which blocks fractional quantities in that UoM. — [Frappe docs: UOM](https://docs.frappe.io/erpnext/user/manual/en/stock/uom)
- An alternate UoM can have its own price, or (with "Price Not UOM Dependent") its price is derived from the base price × conversion factor. — [Frappe: Selling in different UOM](https://docs.frappe.io/erpnext/Selling-in-different-UOM)
- SKU.io's movement ledger records, per row: product, signed qty, warehouse, bin location, movement type (Sale, Adjustment, Transfer...), inventory status (active / in_transit), a link to the source document, and an optional FIFO layer with snapshotted unit cost. — [SKU.io: The movement ledger](https://www.sku.io/docs/guides/inventory/stock-levels/the-movement-ledger/)
- SKU.io stock takes don't block trading. Movements during the count are logged, and finalizing reconciles the counted qty against the current ledger. — [SKU.io: The movement ledger](https://www.sku.io/docs/guides/inventory/stock-levels/the-movement-ledger/)
- ERPNext stock ledger entries come from Sales/Purchase Invoices (with Update Stock), Delivery Notes, Purchase Receipts, Stock Entries and **Stock Reconciliations** (i.e. physical counts are their own voucher type). — [Frappe: Stock Ledger](https://docs.frappe.io/erpnext/stock-ledger)

### Inferences
**Entities (proposed):**
- `category` (id, parent_id, name): a tree, e.g. Sanitary > Basins; Pipes & Fittings > uPVC > Elbows; Tiles; Paint; Electrical; Tools.
- `brand` (id, name)
- `uom` (id, code, name, must_be_whole BOOL). Examples: PCS, BOX, CTN, DOZ, FT, M, RFT, SQFT, KG, LTR, BAG, ROLL, SET, PAIR.
- `product` (template): id, name, category_id, brand_id, base_uom_id, tax_class, is_stock_item, track_batch BOOL, track_serial BOOL, valuation_method, description, image, is_active.
- `product_variant` (the SKU, the unit that is actually stocked and sold): id, product_id, sku_code, attribute values (size, colour, grade/quality, thickness/"class" for pipes, finish), barcode(s), base_uom_id (normally inherited), reorder_level, reorder_qty, min_sale_price, default_sale_price, is_active. For simple items, use one variant per product so all transactions point at a variant.
- `variant_attribute` / `variant_attribute_value` (e.g. Size: 1/2", 3/4", 1"; Colour: White, Ivory; Grade: A, B/Commercial).
- `item_uom_conversion` (variant_id, uom_id, factor_to_base DECIMAL(18,6), is_purchase_default, is_sale_default, own_price NULLABLE). Rule: `qty_base = qty_txn × factor`. Examples: Tile variant base = BOX, alt SQFT factor = 1/15.5 (if a box covers 15.5 sq ft); *or* base = SQFT with BOX factor 15.5. Pipe base = FT (or piece of 20 ft with FT factor 1/20). Fittings base = PCS, DOZ factor 12, CTN factor 100.
- `barcode` (variant_id, uom_id, code UNIQUE per tenant). A box barcode and a piece barcode can map to the same variant with different UoMs.
- `batch` (variant_id, batch_no, mfg/expiry NULLABLE, shade/lot). This matters for **tiles (shade/caliber lots)** and paint, where mixing lots causes visible differences. Optional for the rest.
- `serial_no` (variant_id, serial, status, warranty_until). Rare: water pumps, geysers, motors under warranty.
- `warehouse`/`location` (id, branch_id, name, type: shop floor / godown / **damaged** / in-transit). **Damaged stock = a transfer to a "Damaged" location** (plus optional write-off), so it stays visible and doesn't count as sellable.
- `stock_count` (header: location, started_at, status draft/finalized, counted_by) + `stock_count_line` (variant, batch, system_qty_snapshot, counted_qty, difference). Finalizing posts `adjustment` movements for the differences.
- `stock_adjustment` (header + lines, reason_code: damage, theft, expiry, found, data_correction, sample/gift; approved_by).

**Rules:**
- Every transaction line stores `uom_id`, `qty_txn`, `conversion_factor` (snapshotted at the time) and `qty_base`. Never recompute history from the current factor.
- Pick a base UoM equal to the smallest unit the shop actually sells or counts. Tiles are a special case: they are often sold by box but quoted per sq ft. Store base = box (or piece) and show sq ft as a derived display/pricing unit, so stock stays in whole boxes.
- Reorder alerts: `on_hand_base <= reorder_level` per variant per location.

### Gaps
- I found no authoritative source on tile-specific (shade/caliber batch) inventory practice. That recommendation is domain reasoning.
- I did not verify Odoo's or Medusa's variant/UoM models directly (I ran out of budget). ERPNext's model is the primary reference here.

---

## 2. Stock as an append-only movement ledger vs a mutable quantity; costing (weighted average vs FIFO); purchase price changes

### Takeaway
Use an **append-only `stock_movement` ledger as the source of truth**, with a **cached `stock_balance` (qty, value) per variant × location** updated in the same DB transaction. Correct mistakes with reversal or offset entries, never edits. For a small hardware shop, **moving (weighted) average cost** is the pragmatic default: it is simpler, there is no layer tracking, and margins come out smooth. FIFO is only worth it for lot-tracked items.

### Cited Findings
- A system that stores only the latest quantity cannot explain how it got there, which makes errors hard to investigate. The fix is to make the stored qty equal the sum of logged deltas, so it becomes a replayable running total. — [DevGenius: Retrofitting a ledger onto a legacy inventory table](https://blog.devgenius.io/the-column-that-couldnt-explain-itself-retrofitting-a-ledger-onto-a-legacy-inventory-table-19c866c9fb20) (practitioner blog); [DEV: Inventory software starts with movement history](https://dev.to/pytagotech/inventory-software-starts-with-movement-history-onf)
- SKU.io: the ledger is read-only, with no user create/edit/delete. Corrections are new offsetting movements. On-hand is conceptually the signed sum of movements, but cached totals (product on-hand, per-location qty) are updated incrementally on each movement for speed. — [SKU.io](https://www.sku.io/docs/guides/inventory/stock-levels/the-movement-ledger/)
- Reservations/allocations are not stock movements. They "never post a movement until the stock ships." — [SKU.io](https://www.sku.io/docs/guides/inventory/stock-levels/the-movement-ledger/)
- ERPNext: cancelling a voucher keeps the original stock ledger rows and posts matching reversal rows. Cancelled pairs are hidden by default because their net effect is zero. With "Immutable Ledger" enabled, deletion is impossible. — [Frappe: Immutable Ledger](https://docs.frappe.io/erpnext/immutable-ledger-in-erpnext); [Frappe: SLEs of cancelled vouchers](https://docs.frappe.io/erpnext/stock-ledger-entries-of-cancelled-vouchers)
- A Frappe forum user reports that after cancellation, both the original and reversal rows have `is_cancelled = 1`, so the flag can't tell them apart. Design an explicit `reverses_movement_id` instead. — [Frappe forum](https://discuss.frappe.io/t/how-to-distinguish-original-vs-reversal-gl-entries-after-stock-entry-cancellation/161596) (user report)
- Moving average: `new_avg = (old_qty × old_avg + in_qty × in_rate) / (old_qty + in_qty)`. Issues go out at the current average, and only receipts or revaluations change it. FIFO keeps (qty, rate) layers and consumes the oldest first. Example: receive 10@100 and 10@120, issue 15. FIFO COGS = 1,600; moving average COGS = 1,650. — [Frappe: FIFO and Moving Average](https://docs.frappe.io/erpnext/user/manual/en/item-valuation-fifo-and-moving-average)
- ERPNext guidance: FIFO suits perishables, lot-rotated or lot-traceable goods, and statutory actual-cost needs. Moving average suits homogeneous, high-volume, commoditized items, smoother margins and lower maintenance. The method can't be changed once an item has transactions. Backdated receipts or rate changes trigger a repost of all later entries for that item-warehouse. — [Frappe: FIFO and Moving Average](https://docs.frappe.io/erpnext/user/manual/en/item-valuation-fifo-and-moving-average)
- ERPNext stock ledger fields include Incoming Rate (the rate at which stock entered), Valuation Rate, and Balance Value = valuation rate × balance qty. — [Frappe: Stock Ledger](https://docs.frappe.io/erpnext/stock-ledger)

### Inferences
**`stock_movement` (append-only; INSERT only, enforced by DB grants or a trigger):**
`id, tenant_id, branch_id, location_id, variant_id, batch_id?, serial_id?, posted_at, created_at, qty_base (signed), unit_cost (valuation rate at posting), value_change (signed), qty_after, avg_cost_after, value_after, movement_type ENUM(opening, purchase_receipt, purchase_return, sale_issue, sale_return, transfer_out, transfer_in, adjustment_plus, adjustment_minus, damage_out, count_correction, revaluation), source_doc_type, source_doc_id, source_line_id, reverses_movement_id?, reason_code?, created_by, device_id`.

**`stock_balance` (cache, one row per tenant × location × variant [× batch]):** `qty_on_hand, avg_cost, stock_value, updated_at, version` (optimistic lock). Updated in the same transaction as the movement insert, using `SELECT ... FOR UPDATE` or atomic increments. A nightly job checks `SUM(movement.qty) == balance.qty` and flags drift.

**Derived quantities:** `available = on_hand − reserved` (reserved comes from open sales orders / undelivered memos, kept in a separate `stock_reservation` table, not in the ledger).

**Costing rules for a small shop:**
- Default to **moving average per variant** (company-wide, or per location once there are branches). Each sale line snapshots `unit_cost_at_sale` from `stock_balance.avg_cost`. **Profit = line net revenue − qty_base × unit_cost_at_sale.** That keeps profit reports stable and cheap to compute, with no recomputation.
- **Purchase price changes:** a new purchase at a different price simply re-averages on receipt. Update `product_variant.last_purchase_price` for reference, and optionally prompt to update the sale price (markup rule). Supplier price-list history goes in `supplier_price` (supplier, variant, uom, price, effective_from).
- Avoid backdated stock postings. Allow posting only for "today" (or within an open period) so you never have to repost averages. Corrections go in as today-dated reversals.
- **Negative stock:** allow it via a setting (common in busy shops where the receipt gets entered late), but cost the issue at the last avg cost and flag it on a "negative stock" report.
- Freight/loading on purchases (landed cost) can be added to the receipt's unit cost before averaging.

### Gaps
- I did not find a source on how ERPNext values issues under negative stock. Treat the rule above as a design choice.
- I found no small-shop-specific study comparing FIFO and average costing accuracy for profit reports. The recommendation rests on ERPNext's guidance.

---

## 3. Sales flow: quotation → invoice/memo → delivery challan → payments; discounts, returns/credit notes, exchanges, cancellations/voids; audit integrity

### Takeaway
Use a **document chain with status transitions and links** (quotation → sales invoice/memo → delivery challan(s) → payment allocations). Once a document is posted it is immutable. Corrections are made by **cancel-with-reversal** (a void, only for genuine entry mistakes, ideally the same day and before any payment or delivery) or by a **credit note / sales return** (for returns and price corrections) that links back to the original. Nothing is hard-deleted.

### Cited Findings
- A credit note leaves the original invoice untouched on the books, offsets it, and gives a clear trail. — [Epos Now: credit note](https://www.eposnow.com/uk/resources/credit-note); [Xero guide](https://www.xero.com/us/guides/how-to-issue-credit-note/)
- Voiding should be limited to a genuine invoice-creation mistake. A customer returning goods calls for a return document. — [Zoho Desk KB: Void an Invoice (Orchid)](https://desk.zoho.com/portal/orchidllc/en/kb/articles/void-an-invoice); [vcita](https://www.vcita.com/blog/payments/your-guide-to-issuing-credit-notes)
- Each credit note records the reason it was issued and links to the original invoice, so auditors can follow the trail. — [Zoho Billing: What is a credit note](https://www.zoho.com/billing/academy/billing-basics/what-is-credit-note.html)
- Document every void or refund with reason codes, and restrict who can issue refunds or void sales. — [Cova Software blog](https://www.covasoftware.com/blog/mastering-pos-void-refund-workflow-for-compliance) (vendor blog)
- ERPNext recommends a credit note / sales return when the original must stay in the audit trail or only part of the sale is returned. — [Frappe: Sales Return](https://docs.frappe.io/erpnext/user/manual/en/stock/sales-return)
- ERPNext cancellation creates reversal ledger entries rather than deleting anything. — [Frappe: Immutable Ledger](https://docs.frappe.io/erpnext/immutable-ledger-in-erpnext); see also [Frappe: Cancel, delete or change sales documents](https://docs.frappe.io/erpnext/cancel-delete-or-change-sales-documents)
- Oracle Simphony distinguishes voids (removing items entered in error) from returns (goods coming back) in its reporting calculations. — [Oracle: Voids vs Returns](https://docs.oracle.com/en/industries/food-beverage/back-office/20.1/rarrg/c_common_calc_void_return.htm)

### Inferences
**Entities:**
- `sales_document` (one table with `doc_type`, or separate tables): doc_type ENUM(quotation, sales_order?, invoice/memo, credit_note), doc_no (gapless sequence per type per branch per fiscal year), customer_id (nullable = walk-in/cash customer), branch_id, salesman_id, status, posted_at, valid_until (quotation), subtotal, line_discount_total, invoice_discount_type (pct/amount), invoice_discount_value, round_off, tax_total, grand_total, paid_amount, due_amount (cached), source_doc_id (e.g. invoice.from_quotation_id, credit_note.against_invoice_id), cancel_reason, cancelled_by, cancelled_at, created_by, device_id.
- `sales_line`: variant_id, batch_id?, uom_id, qty_txn, factor, qty_base, list_price, unit_price, line_discount_pct/amount, net_amount, tax, **unit_cost_at_sale**, delivered_qty_base, returned_qty_base.
- `delivery_challan` + lines (against invoice lines, qty delivered, vehicle/driver, delivered_to, signature/photo). Lets you invoice now and deliver in parts (common with pipes, cement, tiles). **Decide where stock moves:** either at the invoice (simple counter sale) or at the challan (delivered later). A per-invoice flag `stock_on = invoice | challan` makes both work.
- `payment` (receipt) + `payment_allocation` (see section 4).

**Status machines:**
- Quotation: draft → sent → accepted (converted) | expired | rejected. It has no stock or ledger effect.
- Invoice: draft (editable, no effects) → posted (stock + AR entries written) → partially_paid → paid; and posted → **cancelled** (reversal entries for stock + ledger, number retained, printed "CANCELLED"). Delivery status runs in parallel: undelivered / partial / delivered.
- Credit note (sales return): links to the invoice and its lines. It posts a `sale_return` stock movement at the **original unit_cost_at_sale** (so profit reverses exactly) and a credit to the customer ledger. The refund is a separate cash-out payment, or the credit stays on account.
- **Exchange** = credit note for the returned item + new invoice, settled against each other (or one "exchange" screen that creates both).

**Rules:**
- **Discounts:** line-level (pct or amount) and invoice-level. Prorate the invoice discount across lines (store the per-line share) so line profit and returns stay correct. Enforce role-based max discount % and a **min sale price / below-cost guard** with an override that requires approval (section 5).
- **Edit after posting:** not allowed. Use "Amend" = cancel + clone into a new draft, keeping `amended_from_id` (ERPNext-style), or a credit note. Allow void only within a window (e.g. same day, before any delivery/payment allocation), and only for privileged roles.
- **Numbering:** cancelled documents keep their number (no gaps). Drafts don't consume numbers.
- **Walk-in cash sales:** `customer_id = NULL` (or a "Cash Customer" record), so they can't carry dues.

### Gaps
- I didn't research local tax rules (e.g. Bangladesh VAT/Mushak or India GST e-invoicing) on whether voids are allowed or credit notes are mandatory. Check for the target jurisdiction.
- I found no source specific to delivery challan workflows in small hardware shops.

---

## 4. Customer & supplier ledgers (AR/AP): double-entry-lite, running balance, opening balances, aging, payment allocation, cash/bank/wallet accounts, daily cash closing, expenses

### Takeaway
Use a **"double-entry-lite" party ledger**. Every posted document writes immutable `ledger_entry` rows (debit/credit) against a party account and a money/income/expense account. Use **open-item allocation** (payments linked to specific invoices via `payment_allocation`) internally, and offer an **auto-allocate oldest-first (balance-forward)** default in the UI, which is how Khatabook-style shop owners think. Model cash, bank and mobile wallets (bKash/Nagad/UPI etc.) as `money_account`s, and run **daily cash drawer closing** with an expected vs counted variance.

### Cited Findings
- Open-item accounting matches payments against specific open items, and only unmatched items count toward aged debt. Balance-forward treats the account as a running total, with payments reducing the oldest debt first. — [Oracle CC&B: Open-Item vs Balance-Forward](https://docs.oracle.com/en/industries/energy-water/ccb/29011/ccb-user-guides/Topics/C1_03Finan_Open_Item_Versus_Balance_Forward_.html)
- Open-item ages invoices individually, while balance-forward ages the account as a consolidated view. Balance-forward suits ongoing relationships, and open-item suits transactional or approval-driven ones. — [Stripe: Balance forward billing](https://stripe.com/resources/more/balance-forward-billing)
- ERPNext explains how each transaction type affects the general ledger, and cancellation posts reversing GL entries (immutable ledger). — [Frappe: How transactions affect the ledger](https://docs.frappe.io/erpnext/how-transactions-affect-the-ledger); [Frappe: Immutable Ledger](https://docs.frappe.io/erpnext/immutable-ledger-in-erpnext)
- Drawer reconciliation = count cash at shift/day end and compare it to what the POS recorded. Balance each drawer every shift where there are multiple drawers or shifts, and record overages/shortages per drawer. — [Shopify: Balancing a cash drawer](https://www.shopify.com/blog/balancing-a-cash-drawer)
- Variance = physical count − POS closing total after approved adjustments. Refunds, paid-outs and voids must be separated from cash on hand. Record the denomination breakdown and escalate variances above a threshold. — [MangoApps SOP: Cash drawer close & reconcile](https://www.mangoapps.com/templates/sop/cash-drawer-close-reconcile)
- NCR Aloha: the entered total must be within variance guidelines to complete reconciliation. Otherwise a user with sufficient access must force it. — [NCR Voyix: Reconciling the cash drawer](https://docs.ncrvoyix.com/restaurant/aloha-pos/implementing/drawer_reconciliation/reconciling_the_cash_drawer)
- Keep the float (change fund) separate. Depositing part of tomorrow's float is a common mistake. — [KORONA POS blog](https://koronapos.com/blog/cash-management-brinks-korona)

### Inferences
**Entities:**
- `party` (id, type ENUM(customer, supplier, both), name, phone (unique per tenant, the main search key in South Asian shops), address, area/route, credit_limit, credit_days, opening_balance, opening_balance_date, opening_balance_type (receivable/payable), is_active, notes). Customer types: walk-in, regular, contractor/plumber/mistri (often get trade pricing or commission), corporate/project.
- `money_account` (id, branch_id, type ENUM(cash_drawer, cash_safe, bank, mobile_wallet, cheque_in_hand), name, opening_balance). Mobile wallet transactions store `txn_ref`.
- `ledger_entry` (append-only): id, tenant_id, branch_id, posted_at, account_kind ENUM(party, money, income, expense, inventory, cogs, equity, discount, round_off), account_id, party_id?, debit, credit, source_doc_type, source_doc_id, reverses_entry_id?, narration, created_by. **Invariant: every source document's entries balance (Σdebit = Σcredit).** That gives correct cash book, party statements and P&L without exposing "accounting" to the user.
  - Credit sale: Dr Customer / Cr Sales (+ Dr COGS / Cr Inventory, if you want perpetual stock value in the GL).
  - Cash sale: Dr Cash drawer / Cr Sales.
  - Customer payment: Dr Cash/Bank/Wallet / Cr Customer.
  - Purchase on credit: Dr Inventory / Cr Supplier. Supplier payment: Dr Supplier / Cr Cash/Bank.
  - Expense: Dr Expense category / Cr Cash. Owner drawing: Dr Drawings / Cr Cash. Transfer cash→bank: Dr Bank / Cr Cash.
- `payment` (id, direction in/out, party_id?, money_account_id, amount, method, ref_no, cheque_date?, cheque_status? (pending/cleared/bounced), posted_at, created_by) + `payment_allocation` (payment_id, document_id, amount). Unallocated remainder = **advance/on-account credit**.
- `expense` (category_id, amount, money_account_id, paid_to, note, receipt_photo, created_by, approved_by?). `expense_category` covers rent, salary, electricity, transport/van fuel, loading/labour, tea/entertainment, repairs.
- `cash_session` / `day_close` (branch_id, money_account_id = drawer, opened_by, opened_at, opening_float, closed_by, closed_at, expected_cash (computed: float + cash sales + cash receipts − cash refunds − cash expenses − payouts − transfers to safe/bank), counted_cash, denomination_json, variance, variance_reason, approved_by, status open/closed/force_closed). After close, entries for that drawer and day are locked.

**Rules:**
- Customer running balance = opening_balance + Σ(debits − credits) from ledger_entry. Cache it on `party.balance` and verify it nightly.
- **Opening balances** are entered once, as an `opening` source document dated the go-live date, both for party dues and per-variant stock (`opening` movement with qty and cost). Never fold them into the party row as a mutable number only.
- **Allocation:** when receiving a payment, auto-allocate to the oldest open invoices (FIFO), but let the user pick invoices. Credit notes also allocate against invoices.
- **Aging** (per invoice open amount by days past `due_date = posted_at + credit_days`): buckets 0–30, 31–60, 61–90, 90+. Enforce `credit_limit` at billing with a warn or block plus override permission.
- Bounced cheque = reversal of the payment, plus an optional bank-charge document.
- **Period lock:** after day close or month close, posting into a closed date requires owner permission.

### Gaps
- I did not fetch Khatabook/Vyapar docs on their exact due-reminder (SMS/WhatsApp) semantics.
- I found no formal source for "double-entry-lite" as a named pattern. It is a synthesis of ERPNext's GL behaviour and the open-item/balance-forward literature.

---

## 5. Role-based access control: roles, permission matrix, sensitive permissions, approval workflows, audit log, device/session management, PIN-based fast user switching

### Takeaway
Implement **RBAC with fine-grained named permissions plus a few attribute limits** (max discount %, max void amount, branch scope). Enforce every check **server-side, deny by default**. Back sensitive actions with an approval workflow and an append-only audit log. Shop-app incumbents (Vyapar) already use a 4-digit per-user passcode on shared devices, re-required on every app open, and by default hide purchase prices and edit/delete rights from non-admins.

### Cited Findings
- OWASP: least privilege, deny by default, and enforce authorization server-side on every request (client-side checks are UX only). Prefer ABAC/ReBAC for fine-grained, object-level, context-aware (time, device, location) decisions, because pure RBAC tends toward role explosion. Check object-level access on every request to prevent IDOR. Log authorization failures in a consistent, parseable format. — [OWASP Authorization Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html)
- NIST RBAC (ANSI/INCITS 359-2004) has three levels: core, hierarchical (role inheritance) and constrained (separation of duties). RBAC was designed with SoD in mind. — [NIST RBAC FAQ](https://csrc.nist.gov/projects/role-based-access-control/faqs)
- Constrained RBAC defines static SoD (a user can't be assigned conflicting roles) and dynamic SoD (conflicting roles can't be activated in the same session). — [arXiv 1001.2268](https://arxiv.org/pdf/1001.2268)
- Vyapar: the primary admin sets a 4-digit password. Each added user gets a username and a 4-digit passcode, and must log in again whenever the app opens or reloads. Users on the same device don't need multi-device sync. Users are restricted from deleting/editing transactions, taking backups and seeing purchase prices. The admin sees per-user activity (logins, transactions created, user-wise sales). — [Vyapar blog: User roles & permissions](https://vyaparapp.in/blog/user-roles-permissions-vyapar/)
- Vyapar role list: Secondary Admin, Salesman, Viewer, Biller, Accountant, Stock Keeper. — [Vyapar video: User roles and permissions](https://vyaparapp.in/videos/user-roles-and-permissions) (from search snippet; per-role permissions not published)
- Zoho POS: Administrator (fixed, full), Store Manager and Staff (customizable), plus custom roles. Per-module View/Create/Edit/Delete/Full, report View/Export/Schedule/Share, business-admin Manage Users, and POS-level Allow/Deny with conditions (e.g. Credit Sale allowed). — [Zoho POS: Manage roles](https://www.zoho.com/en-in/pos/resources/help/manage-roles.html)
- POS drawer force-close requires a user "with sufficient access" (a privileged override). — [NCR Voyix](https://docs.ncrvoyix.com/restaurant/aloha-pos/implementing/drawer_reconciliation/reconciling_the_cash_drawer)

### Inferences
**Entities:**
- `user` (id, tenant_id, name, phone/email, password_hash (for owner/remote login), **pin_hash** (4–6 digits, argon2/bcrypt, used only on a trusted device), status, branch_ids allowed, created_by).
- `role` (id, tenant_id NULL = system template, name, is_system). `role_permission` (role_id, permission_code). `user_role` (user_id, role_id, branch_id NULL = all branches).
- `permission` codes (string constants), e.g. `sale.create`, `sale.view_all` (vs own only), `sale.void`, `sale.amend`, `sale.discount.max_pct` (numeric attribute), `sale.below_min_price`, `sale.credit_beyond_limit`, `return.create`, `return.refund_cash`, `quote.create`, `purchase.create`, `purchase.view`, `cost.view` (purchase price, margin, profit columns), `stock.view`, `stock.adjust`, `stock.transfer`, `stock.count.finalize`, `product.edit`, `price.edit`, `party.create`, `party.edit_credit_limit`, `party.view_balance`, `payment.receive`, `payment.make`, `expense.create`, `expense.approve`, `cashsession.open_close`, `cashsession.force_close`, `report.sales`, `report.profit`, `report.stock_value`, `report.dues`, `report.cashbook`, `user.manage`, `role.manage`, `settings.edit`, `backup.export`, `data.export`, `period.unlock`, `audit.view`, `device.manage`.
- `role_limit` / attribute table: (role_id, key, value), e.g. `max_discount_pct=5`, `max_void_amount`, `max_refund_amount`, `backdate_days=0`.

**Default permission matrix (proposed; ✓ = granted, own = own records only, ~ = limited / needs approval):**

| Permission | Owner/Admin | Manager | Salesman | Cashier/Accountant | Storekeeper | Delivery |
|---|---|---|---|---|---|---|
| Create quotation / invoice | ✓ | ✓ | ✓ | ✓ | – | – |
| View all sales | ✓ | ✓ | own | ✓ | – | own challans |
| Discount up to role limit | ✓ (any) | ✓ (e.g. 10%) | ~ (e.g. 3–5%) | ~ | – | – |
| Sell below min price / cost | ✓ | ~ approval | – | – | – | – |
| Void / amend posted invoice | ✓ | ~ same-day | – | – | – | – |
| Sales return / credit note | ✓ | ✓ | ~ approval | ✓ | – | – |
| Receive payment | ✓ | ✓ | ~ (if allowed) | ✓ | – | ~ collect on delivery |
| Make supplier payment / expense | ✓ | ~ | – | ✓ | – | – |
| Open/close cash drawer | ✓ | ✓ | – | ✓ | – | – |
| Force-close with variance | ✓ | ~ | – | – | – | – |
| View purchase cost / profit | ✓ | ~ (configurable) | – | ~ | – | – |
| Purchase entry / GRN | ✓ | ✓ | – | ~ | ✓ (qty only, no price) | – |
| Stock view | ✓ | ✓ | ✓ (qty, not cost) | ✓ | ✓ | – |
| Stock adjust / damage write-off | ✓ | ~ approval | – | – | ~ request only | – |
| Physical count enter / finalize | ✓ / ✓ | ✓ / ✓ | – | – | ✓ / – | – |
| Product & price edit | ✓ | ✓ | – | – | ~ (non-price) | – |
| Customer create / credit limit | ✓ / ✓ | ✓ / ~ | ✓ / – | ✓ / – | – | – |
| Dues list / party balances | ✓ | ✓ | ~ own customers | ✓ | – | – |
| Reports (sales / profit / stock value) | ✓ | ✓ / ~ / ~ | own sales | ✓ / – / – | stock only | – |
| Manage users, roles, devices, settings | ✓ | – | – | – | – | – |
| Backup / export data, audit log | ✓ | – | – | – | – | – |
| Delivery challan update (delivered, photo) | ✓ | ✓ | – | – | ✓ | ✓ |

**Approval workflow:** `approval_request` (id, type: discount_override / below_cost / void / return / stock_adjust / credit_limit_override / backdate / force_close, requested_by, payload_json (snapshot of the document and values), status pending/approved/rejected/expired, decided_by, decided_at, reason, channel: in-person PIN | remote push). On a shared phone, the common UX is "**manager PIN override**": a manager enters their PIN on the same screen, which records `approved_by` without switching user. A remote request goes to the owner's phone as a push notification.

**Audit log:** `audit_log` (append-only, id, tenant_id, at (server time), user_id, acting_via_pin BOOL, approved_by?, device_id, session_id, ip?, action (e.g. `invoice.void`), entity_type, entity_id, before_json, after_json, reason). Log all sensitive actions, logins, PIN failures, permission denials (per OWASP), price changes, and settings or role changes. Make it insert-only at the DB level, visible only to the owner, and never deletable from the app.

**Device & session management:**
- `device` (id, tenant_id, branch_id, name ("Counter phone 1"), platform, registered_by, trusted BOOL, last_seen_at, revoked_at). A device is trusted once by the owner (password/OTP login). After that, staff unlock with a **PIN only on trusted devices**.
- `session` (id, user_id, device_id, started_at, last_active_at, ended_at, end_reason (logout / switch / idle_timeout / revoked)). Auto-lock after idle (e.g. 2–5 min) and on app background. "Switch user" shows a staff grid plus PIN pad. Each document records `created_by` = the active PIN user and `device_id`.
- Lock out after N wrong PINs (e.g. 5) with a backoff, and alert the owner. The owner can remotely revoke a device or user, killing its sessions and sync tokens.
- PINs alone are weak secrets. Acceptable only combined with a trusted device token, rate limiting and server-side checks. Owner/admin remote access should use a password or OTP, never a PIN.

**SoD rules (NIST constrained RBAC, applied):** the same user can't both create and approve their own discount override, stock adjustment or expense, and can't both run a cash session and approve its variance. Enforce this as dynamic SoD on the approval record (`approved_by != requested_by`).

### Gaps
- Vyapar's exact per-role permissions aren't publicly documented (the blog doesn't itemize them). The matrix above is synthesized.
- I found no authoritative source on PIN length or lockout standards specifically for retail POS fast user switching.

---

## 6. Reports small shop owners value

### Takeaway
Nearly every report can be computed from three ledgers (stock_movement, ledger_entry, sales_line with unit_cost_at_sale). Design those first and the reports become queries.

### Cited Findings
- POS end-of-day sales reports typically break down sales by tender (cash, credit, debit, store credit) for reconciliation. — [Shopify: Balancing a cash drawer](https://www.shopify.com/blog/balancing-a-cash-drawer)
- Vyapar exposes user-wise reports (e.g. sales by user) and activity in user management. — [Vyapar blog](https://vyaparapp.in/blog/user-roles-permissions-vyapar/)
- Zoho POS treats reports as permissioned resources (View / Export / Schedule / Share) and has a product-details dashboard that surfaces low-stock items. — [Zoho POS: Manage roles](https://www.zoho.com/en-in/pos/resources/help/manage-roles.html)
- Stock valuation = valuation rate × balance qty per item-warehouse (ERPNext Balance Value). — [Frappe: Stock Ledger](https://docs.frappe.io/erpnext/stock-ledger)

### Inferences
Report list → data source:
- **Daily sales summary** (count, gross, discounts, returns, net, by payment method, by salesman, cash vs credit): sales_document + payments.
- **Gross profit** (by day, item, category, brand, salesman, customer): Σ(net_amount − qty_base × unit_cost_at_sale) − credit-note reversals. **Net profit** = gross profit − expenses (from expense ledger).
- **Top / slow / dead items** (qty and profit over period; items with no sale in N days): sales_line + stock_balance.
- **Low stock / reorder list** (on_hand ≤ reorder_level, with suggested qty and last supplier/price): stock_balance + supplier_price.
- **Customer dues list + aging + statement** (with WhatsApp/SMS share): ledger_entry + open invoices.
- **Supplier dues / payables aging**: same, for suppliers.
- **Cash book / day book** (per money account, opening, in, out, closing) and **day-close variance history**: ledger_entry + cash_session.
- **Stock valuation** (qty × avg_cost by category/location) and **stock movement history per item** (item card): stock_balance + stock_movement.
- **Damage / adjustment report** (by reason, user, value) and **voids/discount overrides report** (fraud watch): stock_adjustment + audit_log + approval_request.
- **Salesman performance / commission** (incl. plumber/contractor referral commission): sales_document.salesman_id / referrer_id.

### Gaps
- I found no survey data ranking which reports small hardware shop owners actually use most. The list is based on product feature sets and domain reasoning.

---

## 7. Multi-branch / multi-warehouse readiness and multi-tenant (SaaS) readiness

### Takeaway
Put `tenant_id` on every row and `branch_id` (+ `location_id` for stock) on every transactional row from day one, even with one shop. Use a shared-schema Postgres with **row-level security as a safety net** plus app-level tenant filters. Per-branch document numbering, per-location stock balances and transfer documents (transfer_out/in_transit/transfer_in) can then switch on later without migrations.

### Cited Findings
- AWS: RLS is required to keep tenant data isolated in a pooled (shared-table) PostgreSQL model. Policies compare `tenant_id` to a runtime setting such as `app.current_tenant`. — [AWS Prescriptive Guidance: RLS recommendations](https://docs.aws.amazon.com/prescriptive-guidance/latest/saas-multitenant-managed-postgresql/rls.html); [AWS Database Blog](https://aws.amazon.com/blogs/database/multi-tenant-data-isolation-with-postgresql-row-level-security)
- Table owners bypass RLS unless `FORCE ROW LEVEL SECURITY` is set, and superusers always bypass it, so the app must connect as a dedicated non-superuser role. — [AWS Database Blog](https://aws.amazon.com/blogs/database/multi-tenant-data-isolation-with-postgresql-row-level-security); [DEV: Multi-tenancy layer by layer](https://dev.to/bilelsalemdev/multi-tenancy-layer-by-layer-from-row-level-security-to-whole-cluster-isolation-4650)
- RLS should be an infrastructure safety net, not the primary authorization gate. App queries should still filter by tenant, and indexing `tenant_id` keeps the policy overhead negligible. — [ClickHouse: Multi-tenant SaaS Postgres architecture](https://clickhouse.com/resources/engineering/multi-tenant-saas-postgres-architecture)
- Shared schema is the usual default for B2B SaaS. Stronger isolation (schema- or database-per-tenant) is for regulated data or per-tenant backup/encryption needs. — [AWS decision matrix](https://docs.aws.amazon.com/prescriptive-guidance/latest/saas-multitenant-managed-postgresql/matrix.html)
- SKU.io models an `in_transit` inventory status for stock moving between warehouses (owned but not on hand anywhere). — [SKU.io](https://www.sku.io/docs/guides/inventory/stock-levels/the-movement-ledger/)
- ERPNext keys stock ledger and valuation by item × warehouse, so reposting is scoped per item-warehouse. — [Frappe: FIFO and Moving Average](https://docs.frappe.io/erpnext/user/manual/en/item-valuation-fifo-and-moving-average)

### Inferences
- Hierarchy: `tenant` (business/subscription) → `branch` (shop/outlet; has address, invoice prefix, its own cash drawers) → `location` (warehouse/godown/shop floor/damaged/in-transit, belongs to a branch).
- Master data (products, variants, UoM, parties) is **tenant-scoped and shared across branches**. Prices can be overridden per branch (`branch_price`). Stock, cash sessions, documents and money accounts are **branch-scoped**.
- **Transfer document:** `stock_transfer` (from_location, to_location, status draft → dispatched → received). Dispatch posts transfer_out (from) + in_transit. Receipt posts in_transit-out + transfer_in, and records any shortage as an adjustment with a reason.
- Document numbering: `doc_sequence` (tenant_id, branch_id, doc_type, fiscal_year, next_no), incremented inside the posting transaction (row lock) for gapless numbers. For offline mobile devices, use a per-device prefix block, or assign the final number at server sync and give a temporary local number.
- **IDs:** UUIDv7 / ULID (time-ordered and collision-free across offline devices), never sequential integers exposed in URLs (OWASP IDOR advice still requires per-object checks).
- **Offline-first sync** (a shared shop phone with flaky internet): an outbox of immutable events/documents. Because movements and ledger entries are append-only, sync is mostly insert-merge. Conflicts are limited to master-data edits (last-writer-wins plus audit) and stock going negative (accept and flag).
- Money: store as integer minor units (paisa/poisha) or `NUMERIC(18,2)`, and quantities as `NUMERIC(18,4/6)`. Never use floats. Store timestamps in UTC plus the tenant timezone, and give each document a `business_date` for day-close grouping.
- RBAC tables are tenant-scoped. System role templates are copied per tenant at signup so owners can customize them.

### Gaps
- I didn't research offline-sync conflict-resolution literature (CRDTs, PowerSync, ElectricSQL etc.). The sync suggestions above are reasoning, not sourced.
- I didn't verify Odoo's multi-warehouse route model.
