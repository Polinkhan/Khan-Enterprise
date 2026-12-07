# Bangladesh Compliance, Payments, Messaging & Localization for a Retail Shop-Management App (Hardware & Sanitary Shop)

Research date: 2026-12-05. Research budget: about 16 tool calls, so several items are flagged as gaps. Bangladesh changed government in 2026: the FY2026-27 budget was presented by Finance Minister Amir Khasru Mahmud Chowdhury on 11 June 2026 ([Prothom Alo](https://en.prothomalo.com/amp/story/business/local/0sug1clq5v)). Laws made by ordinance under the 2024–26 interim government may be ratified, amended or allowed to lapse. **An accountant (VAT) and a lawyer (data protection) should confirm everything below before the app relies on it.**

## 1. VAT: Mushak 6.3, thresholds, BIN, EFD/SDC, and what a small shop needs

### Takeaway
A VAT ordinance of 9 January 2025 lowered mandatory VAT registration from BDT 3 crore to BDT 50 lakh annual turnover. Below that, a shop is either exempt (under about BDT 30 lakh) or enlisted for turnover tax (about BDT 30–50 lakh). Only VAT-registered (BIN-holding) suppliers issue Mushak 6.3 tax invoices. A typical small hardware or sanitary shop under the threshold issues an ordinary cash memo. EFD/SDC is mandated for specific business categories rather than all retailers, and enforcement has been weak. The app should support both modes: a plain cash memo by default, plus an optional "VAT-registered" mode that prints Mushak 6.3 fields.

### Cited Findings
- An interim-government ordinance issued on 9 January 2025 amended the VAT & SD Act 2012. It lowered the VAT registration threshold to annual turnover above BDT 5 million (BDT 50 lakh), down from BDT 30 million. The turnover-tax enlistment band became BDT 3–5 million. — [DFDL](https://www.dfdl.com/insights/legal-and-tax-updates/bangladesh-updates-on-amendments-to-the-vat-law/)
- The sources conflict. NBR's own FAQ page still says the registration threshold is BDT 8 million and the enlistment threshold is BDT 3 million (this may be outdated). — [NBR VAT FAQ](https://nbr.gov.bd/faq/vat-faq/eng). Secondary guides put the turnover tax at 4% for enlisted persons. — [PwC Tax Summaries](https://taxsummaries.pwc.com/bangladesh/corporate/other-taxes); [Kintsugi guide](https://trykintsugi.com/sales-tax-guides/apac/bangladesh)
- The FY2026-27 budget proposed a "simplified turnover tax regime for small businesses". KPMG's summary gives no thresholds. — [KPMG](https://kpmg.com/us/en/taxnewsflash/news/2026/07/tnf-bangladesh-tax-measures-in-national-budget-fy-2026-2027.html). News reports mention a complete turnover tax exemption up to BDT 50 lakh (BDT 70 lakh for women and persons with disabilities) in FY2026-27. It is unclear whether this refers to the income-tax "turnover tax" or the VAT turnover tax. — [Daily Star budget 2026-27](https://online91.thedailystar.net/business/bangladesh-budget-2026-27/news/relief-low-income-groups-businesses-4196771); [PwC Finance Act 2026 key amendments](https://www.pwc.com/bd/en/assets/pdfs/budget/finance-act-2026-key-amendments.pdf) (not read in full)
- A news report says VAT registration is becoming a requirement for business bank transactions, handled through an online system. — [bdnews24](https://bdnews24.com/economy/b7dc65745108) (details not verified)
- Mushak 6.3 fields, according to secondary or consultant sources (not the official Rules text):
  - date and time of supply
  - supplier name, address and BIN
  - buyer name, address and BIN if the buyer is registered (otherwise left blank or marked "Unregistered")
  - description of goods
  - quantity, unit price and total value
  - VAT rate and VAT amount
  - sequential serial number
  - total including VAT
  - authorized signature

  Keep copies for 5 years. — [rakibhassan.eu Mushak 6.3 guide](https://rakibhassan.eu/mushak-6-3-vat-invoice-bangladesh/); [Odoo l10n_bd_mushak_vat module](https://apps.odoo.com/apps/modules/18.0/l10n_bd_mushak_vat)
- EFD/SDC: under the VAT Act, EFD installation is mandatory for 25 types of business establishments, and rollout has been slow. — [TBS](https://www.tbsnews.net/node/754662). In March 2025 NBR made EFD/SDC compulsory for VAT-eligible hotels and restaurants on highways. — [Financial Express](https://today.thefinancialexpress.com.bd/print/installation-of-efdsdc-mandatory-at-hotels-restaurants-located-on-highways-nbr-1740937651); [UNB](https://unb.com.bd/category/Business/electronic-vat-machines-made-mandatory-at-highway-restaurants-to-halt-cheating-nbr/154567)
- Retail VAT collection through EFDs has stalled: the vendor contract with Genex Infosys ran into trouble, and only about 2.5% of jewellers had installed devices. — [Financial Express: retail VAT collection flops on EFD setback](https://thefinancialexpress.com.bd/economy/retail-vat-collection-flops-on-efd-setback); [Financial Express jewellers](https://thefinancialexpress.com.bd/trade/25pc-jewellers-install-efd-for-vat-collection); [VATupdate](https://www.vatupdate.com/2024/08/23/retail-vat-collection-hindered-by-efd-installation-failure-nbrs-setback-with-genex-infosys)
- Background: a 2009 ECR rule covered 11 categories, including department and general stores. A consultancy blog claims expanded categories (electronics, clothing, furniture) but cites no NBR notice. — [rakibhassan.eu](https://rakibhassan.eu/?p=1695) (unverified)

### Inferences
- Most single-outlet hardware or sanitary shops in a market are probably under BDT 50 lakh turnover or operate informally. Even so, a busy sanitary-ware or tiles dealer can exceed BDT 50 lakh a year (about BDT 4.2 lakh a month), so the app should not assume the shop is below the threshold. A turnover tracker with a "you are approaching BDT 30/50 lakh" alert would be useful.
- **Default:** a "Cash Memo / Bill" with no VAT line. **Optional VAT mode:** a configurable BIN, VAT rate (standard 15%, or a reduced or truncated retail rate), Mushak 6.3 layout, sequential non-editable serial numbers, buyer BIN field, and a 5-year retention or export.
- The app should not try to act as an EFD/SDC. NBR-approved devices come from NBR-contracted vendors, and certified integration is not something a small app can do. Do not claim "NBR compliant" in marketing.
- Monthly return filing (Mushak 9.1 for VAT, turnover-tax returns) could later be supported with summary reports, not direct e-filing.

### Gaps
- The authoritative current thresholds (50 lakh vs 80 lakh) and the turnover tax rate after the Finance Act 2026 were not confirmed from gazette text. Check NBR SROs and the Finance Act 2026.
- Whether hardware or sanitary retailers are in NBR's EFD-mandatory list of 25 categories was not found.
- The applicable VAT rate for hardware or sanitary retail (standard 15% vs reduced or trade rate) was not verified.
- The official Mushak 6.3 form text in the VAT & SD Rules 2016 was not read directly.

## 2. Trade license and other identifiers on memos

### Takeaway
Bangladeshi cash memos commonly carry the shop name, address, phone, and often the trade license number. BIN appears only when the shop is VAT-registered. TIN/e-TIN is generally not printed. No source here establishes a legal requirement to print the trade license number on an ordinary memo.

### Cited Findings
- bKash's online merchant onboarding asks for NID, a valid trade license and a bank account, which shows that a trade license is the standard business identity document. — [bKash Online Business](https://www.bkash.com/index.php/en/business); [SSLCOMMERZ onboarding requirements](https://sslcommerz.com/onboarding-requirements/)
- A supplier BIN that is missing or wrong on a Mushak 6.3 invalidates the buyer's input rebate. — [rakibhassan.eu](https://rakibhassan.eu/mushak-6-3-vat-invoice-bangladesh/)

### Inferences
- Offer configurable header fields: shop name in Bangla and English, address, mobile numbers, trade license no. (issued by City Corporation or Pourashava/Union Parishad), BIN (optional), TIN (optional), a bKash/Nagad merchant number or QR, and a "Sold goods are not returnable / ক্রয়কৃত মাল ফেরত নেওয়া হয় না"-style terms line. Hardware and sanitary shops often print warranty terms (for fittings and pumps), so allow a footer text.

### Gaps
- No source confirmed mandatory memo contents for non-VAT shops (none may exist beyond consumer-protection norms). Ask a local accountant.

## 3. Data protection and cyber law

### Takeaway
The Personal Data Protection Ordinance 2025 was approved on 9 October 2025 and gazetted in November 2025, with an amendment gazetted on 5 February 2026. It requires informed consent, purpose limitation, security and breach notification to the National Data Governance Authority (NDGA). Some sections take effect 18 months after gazette, so roughly mid-2027. The government says it does not impose blanket data localization, but a later amendment reportedly adds cloud localization for "restricted" data and Critical Information Infrastructure. A shop app storing customer names, phones, addresses and dues ledgers is processing ordinary personal data. That calls for a consent notice, minimal collection, encryption, access control, deletion on request and breach readiness. Hosting abroad appears permitted for ordinary data, subject to an "equivalent protection" test. The ordinance's survival under the new parliament is uncertain.

### Cited Findings
- Consent must be informed, explicit, specific and freely given, and it can be withdrawn. Sensitive data (biometrics, religion, health, geo-location and others) needs explicit consent and extra security. "Significant data fiduciaries" face more duties. Cross-border transfer is allowed only where the recipient guarantees "equivalent protection" (not defined). Breaches must be reported promptly to the NDGA. Penalties go up to 7 years' imprisonment and/or BDT 20 lakh fine, with personal liability for officers. Certain sections take effect 18 months after gazette. No small-business exemption is mentioned. — [Daily Star key takeaways](https://www.thedailystar.net/tech-startup/news/bangladeshs-personal-data-protection-ordinance-2025-key-takeaways-4015401)
- The Data Protection and National Data Governance ordinances were gazetted together. — [TBS](https://www.tbsnews.net/node/1281356); approval: [Dhaka Tribune](https://www.dhakatribune.com/bangladesh/393590/bangladesh-government-approves-personal-data)
- The Chief Adviser's special assistant said the ordinance contains no data localization provision and that Bangladesh follows a cloud-first policy. — [Prothom Alo](https://en.prothomalo.com/amp/story/bangladesh/government/teeopu4dfv) (as summarized in search results)
- The sources disagree. One legal commentary describes an amendment to s.29(7)(b) that sets a cloud localization obligation for restricted personal data and for CII under the Cyber Security Ordinance 2025. — [Jural Acuity](https://juralacuity.com/personal-data-protection-ordinance/); CCIA also comments on a 2026 amendment — [CCIA](https://ccianet.org/wp-content/uploads/2026/04/CCIA-Views-on-Bangladeshs-Personal-Data-Protection-Ordinance.pdf)
- The Personal Data Protection (Amendment) Ordinance was gazetted on 5 February 2026. Critics note broad national-security exceptions (s.24) and a lack of regulator independence. — [TBS opinion](https://www.tbsnews.net/node/1416106)
- Earlier critiques of cross-border restrictions: [ITIF](https://itif.org/publications/2025/05/16/bangladesh-cross-border-data-transfer-regulation/); [Daily Star opinion](https://www.thedailystar.net/opinion/views/news/new-data-regulations-warrant-urgent-rethinking-4016156)

### Inferences
- A shop's customer ledger (name, phone, address, credit dues) is ordinary personal data, not "sensitive". GPS location of a delivery address could arguably fall under "geo-location", so avoid storing precise coordinates unless needed.
- Practical app requirements:
  - A short bilingual privacy notice and consent record when adding a customer, especially before sending SMS
  - The ability to edit and delete customer data
  - Role-based access (owner vs salesman)
  - Encryption in transit and at rest
  - Backups
  - An audit log
  - A documented breach-response process
- Hosting in Singapore or Mumbai is likely acceptable for ordinary data under the current text. Keep the architecture region-portable in case localization is extended.
- Bangladesh Bank and MFS rules separately govern payment data, which the app should not store (no PINs or full credentials).

### Gaps
- Whether the 2026 parliament ratified, amended or let these ordinances lapse was not found.
- Cyber Security / Cyber Protection Ordinance 2025 provisions affecting app operators were not researched within budget.
- The NDGA registration requirements for small data fiduciaries and the exact effective dates are unconfirmed. A lawyer should confirm.

## 4. Payments: bKash, Nagad, Rocket, Upay, Bangla QR

### Takeaway
For a small-shop app, **record payments manually by method** (Cash, bKash, Nagad, Rocket, Upay, Bank or card, Cheque, Due) with an optional transaction-ID field. Also print the shop's existing static Bangla QR or merchant number on the memo. API-driven collection (bKash Tokenized Checkout/PGW) requires per-merchant onboarding with a trade license, bank account and website or app, plus credentials that each shop must obtain itself. It is built for e-commerce, not counter sales. Interoperable Bangla QR is widespread, and Bangladesh Bank has set its interchange fee at zero.

### Cited Findings
- bKash's online-business products are: Payment Gateway, Tokenized Checkout, subscriptions, instant refunds, direct charge, B2C payout and APIs. Requirements are NID, trade license, bank account, and a website or app. — [bKash Online Business](https://www.bkash.com/index.php/en/business); PGW terms — [bKash Tokenized Checkout T&C](https://www.bkash.com/page/tokenized_checkout)
- Developer flow: sandbox first, then production credentials (app_key, app_secret, username, password) issued per merchant through the Merchant Integration Portal (pgw-integration.bkash.com). id_token is valid for 1 hour, and a refresh token is used. — [Community integration repo](https://github.com/Irfan-Chowdhury/bkash-tokenized-checkout); [bKash WooCommerce plugin README](https://cdn.jsdelivr.net/wp/bkash-for-woocommerce/trunk/README.md); official docs are at developer.bka.sh (not fetched)
- bKash offers "Personal Retail Accounts" for small businesses (page blocked to fetch). — [bKash PRA](https://www.bkash.com/en/page/personal-retail-account)
- bKash has deployed about 800,000 interoperable Bangla QRs. — [Daily Star](https://www.thedailystar.net/supplements/the-qr-era/news/bkash-deploys-800000-interoperable-bangla-qrs-4232551); [Dhaka Tribune](https://www.dhakatribune.com/business/415730/bkash-deploys-largest-bangla-qr-network-nationwide)
- Bangladesh Bank set the interchange reimbursement fee for Bangla QR at zero. Debate continues over MDR, misuse of QR for cash-out, and sustainability. — [Financial Express](https://thefinancialexpress.com.bd/trade/bangla-qr-misuse-raises-concerns-over-mfs-sustainability); [UNB](https://unb.com.bd/category/business/bkash-engages-merchants-nationwide-to-boost-bangla-qr-adoption/192919)
- Aggregators (SSLCOMMERZ, shurjoPay) give one integration covering cards and MFS, with their own onboarding requirements. — [SSLCOMMERZ](https://sslcommerz.com/onboarding-requirements/); [shurjoPay](https://shurjopay.com.bd/)

### Inferences
- The MVP should record payments with a method enum, amount, optional TrxID or reference, and split payments (for example part cash and part bKash). It should also support partial payment against due.
- Store the shop's static QR image or merchant number in settings and print it on memos and due-reminder PDFs, so customers can pay without any API.
- Later phase: dynamic QR or payment links through an aggregator. This only makes sense once a multi-tenant SaaS model exists and a PSP partnership can be negotiated.

### Gaps
- No official fee schedule was found for bKash, Nagad, Rocket or Upay merchant or PGW payments. A commonly cited ~1.5% PGW rate is unverified. Nagad, Rocket and Upay developer portals were not researched within budget. Get written rate cards from the providers.

## 5. SMS and WhatsApp

### Takeaway
A2P SMS must go through a BTRC-listed aggregator. Retail prices are about BDT 0.25–0.40 per non-masking SMS and about BDT 0.50–0.65 per masking (brand sender ID) SMS. Bangla text uses Unicode, so 70 characters per segment instead of 160, which roughly doubles the cost of Bangla messages. Masked transactional messages (receipts, due reminders) are generally not filtered by the NDNC registry. Promotional non-masking messages are expected between 9 AM and 9 PM. For invoices, WhatsApp PDF sharing through the OS share sheet costs nothing and is practical.

### Cited Findings
- BTRC set a floor of BDT 0.19 per SMS on operator-to-aggregator bulk SMS sales, excluding VAT. Previously operators sold as low as BDT 0.01. — [SAMENA daily news](https://samenacouncil.org/samena_daily_news?news=83169) (as summarized; directive date unconfirmed)
- Alpha SMS (sms.net.bd) prices: non-masking about BDT 0.31–0.40, masking about BDT 0.56–0.64 per SMS, depending on recharge tier. — [sms.net.bd pricing](https://sms.net.bd/Pricing); other vendor claims: [Automas from BDT 0.24](https://sms.automas.com.bd/); [ServerBD](https://serverbd.net/sms-server-bangladesh)
- BTRC rules as described by a vendor blog (not official):
  - all A2P traffic goes through BTRC-listed aggregators
  - masking is reserved for transactional or service messages and non-masking for promotional ones
  - promotional window is 9 AM–9 PM BST
  - NDNC registry filters promotional non-masking messages, not transactional masking ones
  - standard A2P routes do not support replies
  - Bangla Unicode allows 70 characters per segment

  — [Telerivet](https://www.telerivet.com/blog/bangladesh-sms-compliance-btrc-masking)

### Inferences
- Use cases: payment receipts ("৳X received, due ৳Y") and periodic due reminders. Use a pluggable SMS provider interface (Alpha SMS, BulkSMSBD, SSL Wireless, and so on) configured with each shop's API key. Show an estimated cost and segment count, and default to short or English-transliterated templates to save cost.
- A masked sender ID requires registration through the aggregator, usually with a trade license. It is optional, since non-masking is cheaper and enough for a small shop.
- WhatsApp: generate a PDF memo or due statement and use the Android share intent or a `wa.me` link with prefilled text. Avoid the paid WhatsApp Business API for MVP.

### Gaps
- No official BTRC document on masking or non-masking retail tariffs or sender-ID registration was read. SSL Wireless and Robi/GP enterprise pricing was not found. No data was found on WhatsApp usage share in BD.

## 6. Localization (Bangla UI, numerals, BDT formatting, fonts, calendar)

### Takeaway
Bangla UI with Bangla numerals and lakh/crore grouping is expected for shop owners. Support a bilingual memo (Bangla and English) with amount in words in both languages. These are standard engineering requirements, and no regulatory source mandates them. Note that Bangla SMS costs more.

### Cited Findings
- Bangla Unicode SMS uses 70 characters per segment, and BTRC encourages Bengali for mass consumer SMS. — [Telerivet](https://www.telerivet.com/blog/bangladesh-sms-compliance-btrc-masking)

### Inferences (engineering knowledge, not sourced in this research pass)
- **Number formatting:** use the `bn-BD` locale. `Intl.NumberFormat('bn-BD')` produces Bangla digits (০–৯) with Indian grouping (১,০০,০০০). `en-IN` gives 1,00,000 with Latin digits. Hermes/React Native Intl support for bn-BD can be incomplete, so ship a small custom formatter (digit map plus lakh grouping) as a fallback. Currency symbol: ৳ (U+09F3), or "Tk"/"BDT".
- **Amount in words:** implement custom converters. English uses the Indian system ("One Lakh Twenty Thousand Taka Only"). Bangla ("এক লক্ষ বিশ হাজার টাকা মাত্র") needs a 0–99 irregular word table plus হাজার/লক্ষ/কোটি units, and paisa handling.
- **Calendar:** use the Gregorian calendar for business records. Optionally show the Bangla date (Bangabda, revised calendar with Pohela Boishakh on 14 April). Hal Khata (the new-year ledger reset and due collection) is a real retail custom, so an optional Bangla-year view of dues is useful.
- **Fonts:** Noto Sans Bengali and Hind Siliguri (Google Fonts, OFL) are safe to embed in the app and PDFs. SolaimanLipi and Kalpurush are popular but check licensing before bundling.
- **Complex-script rendering:** conjuncts (যুক্তাক্ষর) and vowel signs need HarfBuzz-style shaping. Android and iOS UI handle it, but PDF generators such as jsPDF and some react-native PDF libraries break the shaping. Prefer HTML-to-PDF through the platform WebView (expo-print) with an embedded Bengali font. Test thermal-printer output: most ESC/POS printers cannot render Bangla text, so send it as a rasterized image.
- Store all data in UTF-8. Bangla search should normalize Unicode (NFC) and handle mixed Bangla and English product names.

### Gaps
- Specific font license terms and RN Intl bn-BD support were not verified via sources in this pass.

## 7. Cloud hosting, connectivity and offline-first

### Takeaway
Major hyperscalers have no cloud region in Bangladesh. The usual choices are Singapore or Mumbai, at about 50–150 ms from Dhaka depending on routing. International connectivity has suffered submarine-cable outages, and power and internet interruptions are common outside major cities. That makes offline-first with background sync the right architecture. Hosting abroad appears legally acceptable for ordinary shop data (see section 3).

### Cited Findings
- Major public clouds do not operate a region in Bangladesh. Zenlayer runs 3 Dhaka data centers with transit and bare metal, plus private links to hyperscaler regions abroad. — [Zenlayer Bangladesh](https://www.zenlayer.com/global/countries/bangladesh); [Zenlayer Dhaka](https://cloud.zenlayer.com/datacenters/dhaka)
- Dhaka has no physical AWS, GCP or Azure on-ramps, and enterprises reach them via Singapore (as of September 2025). — [Inflect](https://inflect.com/datacenters/apac/bangladesh/dhaka)
- Reported latency: under 60 ms Dhaka to Singapore (vendor claim) — [Zenlayer](https://cloud.zenlayer.com/datacenters/dhaka); 80–150 ms through Singapore, Tokyo or Mumbai (blog estimate) — [DEV Community](https://dev.to/tenbyte233/the-cloud-infrastructure-gap-in-high-growth-markets-1kjl)
- Bangladesh has coped with submarine-cable outages through Indian terrestrial cables and local content caches. — [Internet Society Pulse](https://pulse.internetsociety.org/blog/bangladesh-coping-with-submarine-cable-outage-thanks-to-indian-terrestrial-cables-local-content-caches)
- Community advice on choosing a region for BD users: [Linode community](https://www.linode.com/community/questions/23555/which-data-center-is-best-for-me-if-im-from-bangladesh); [DigitalOcean community](https://www.digitalocean.com/community/questions/which-data-center-is-best-for-bangladesh)

### Inferences
- **Architecture:** a local database on the device (SQLite/WatermelonDB/Realm) as the source of truth, a sync queue, and conflict resolution (last-write-wins for master data; append-only for sales and payments). Cloud backup goes to Singapore or Mumbai (Supabase, Firebase, AWS or DigitalOcean SGP/BLR).
- Billing, memo printing, PDF sharing and stock decrement must work fully offline. SMS sending can queue until the device is online.
- Cost: a small multi-shop backend on DigitalOcean or Supabase at low tens of USD a month is feasible. Local BD hosting (Zenlayer and local data centers) only matters if a localization mandate applies.

### Gaps
- No measured latency data from Dhaka ISPs to specific regions. No 2025–26 statistics on power outages or mobile-data reliability for traders were found within budget.
