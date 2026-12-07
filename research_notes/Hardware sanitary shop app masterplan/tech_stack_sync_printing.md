# Tech Stack, Offline Sync and Printing for a Bangladesh Hardware & Sanitary Shop App (2025–2026)

Research date: December 2026. The research ran about 18 searches and fetches, so items not verified here are listed under Gaps. Prices are for Bangladesh retailers and change often.

## Framework: React Native (Expo, New Architecture) vs Flutter vs native Kotlin

### Takeaway
For a developer from Node.js/JavaScript, React Native with Expo (dev builds, `expo prebuild`, New Architecture) is the practical choice. It shares a language with a Node/Supabase backend, and its offline-DB and sync options (expo-sqlite, op-sqlite, PowerSync) are mature. Flutter's thermal-printing ecosystem is broader but fragmented. RN printing libraries are weaker, but you only need one: a raw ESC/POS byte sender plus image rasterization, which works the same in any framework. Native Kotlin is only worth it if printing becomes a blocker. Even then, a small custom Expo native module in Kotlin is a cheaper fix than a full rewrite.

### Cited Findings
- 2025 US LinkedIn data shows more React Native job postings than Flutter. Feb 2026 LinkedIn/Indeed data shows the same lead in the US and Canada. Flutter edges RN in Stack Overflow's 2025 survey (about 9.12% vs 8.43%) and has more GitHub stars — [DEV Community 2025](https://dev.to/arshtechpro/flutter-vs-react-native-vs-native-2025-which-is-better-salary-job-comparison-3bpc); [DEV Community 2026](https://dev.to/techrajeshnandi/react-native-vs-flutter-which-is-future-proof-best-1ca6)
- Bangladesh signals: both frameworks show up in BD job posts and freelancer profiles. Some Dhaka employers ask specifically for Flutter, and many freelancers list RN alongside React/Node/MERN — [LinkedIn BD post](https://bd.linkedin.com/in/md-habibullah710); [Upwork BD React Native](https://www.upwork.com/hire/react-native-developers/bd/); [Upwork BD Flutter](https://www.upwork.com/hire/flutter-freelancers/bd/)
- A BD-focused guide argues RN is the better long-term bet for startups that may later add a web app, because it shares the React ecosystem — [Abu Sayed 2026](https://abusayed.com.bd/webstories/flutter-vs-react-native-hire-in-bangladesh-2026)
- Expo's own blog (Aug 2025) has an end-to-end PowerSync + Expo + Supabase offline app guide, so Expo officially backs the synced-SQLite pattern — [Expo blog](https://expo.dev/blog/what-synced-in-app-sqlite-brings-to-expo-apps)

### Inferences
- There is no hard BD hiring data (see Gaps). The anecdotal evidence suggests both RN and Flutter developers are easy to find in Dhaka. Since the owner/developer already knows JS, RN removes the language-learning cost and lets one person write the app, backend functions and admin web dashboard in TypeScript.
- Bluetooth printing is the riskiest area for RN. The mitigation is architectural: render memos as images, send raw ESC/POS bytes, and keep the transport layer small enough that a custom Kotlin module is a fallback (see Printing).
- iOS is optional. Classic-Bluetooth (SPP) thermal printers, most cheap Xprinter units, do not work on iOS without MFi. This applies to every framework, so iOS support depends on choosing BLE or Wi-Fi printers.

### Gaps
- No BDJobs posting counts or BD developer salary surveys for RN vs Flutter were found.
- No current Kotlin-vs-cross-platform cost comparison specific to Bangladesh was found.

## Offline-first data and sync options; conflict resolution

### Takeaway
Recommended: local SQLite (expo-sqlite or op-sqlite) synced by PowerSync to Supabase Postgres. Writes go through an upload queue to your own backend logic, which validates them. Model stock and customer dues (baki/ledger) as append-only movements and journal entries, never as mutable counters, so multi-device conflicts become merges, not overwrites. Avoid Realm/Atlas Device Sync (end of life). Avoid WatermelonDB for new Expo builds (maintenance and New Architecture concerns). Treat ElectricSQL as viable but reportedly in corporate flux.

### Cited Findings
- **Realm / Atlas Device Sync:** deprecated September 2024. End of life and removal was scheduled for **30 Sep 2025**. The on-device Realm database lives on as open source, but sync is gone. MongoDB pointed users to Ditto, PowerSync, ObjectBox and AWS AppSync — [MongoDB deprecation page](https://mongodb.com/docs/atlas/device-sdks/deprecation); [MongoDB forum](https://mongodb.com/community/forums/t/atlas-device-sync-end-of-life-and-deprecation/296687)
- **PowerSync:** a sync engine that keeps in-app SQLite in step with Postgres/Supabase. The RN SDK (`@powersync/react-native`, hooks in `@powersync/react`) works with Expo, and an official example uses the OP-SQLite driver. A community repo shows background sync with expo-background-task — [PowerSync RN docs](https://docs.powersync.com/client-sdk-references/react-native-and-expo); [Supabase + PowerSync guide](https://docs.powersync.com/integration-guides/supabase-+-powersync); [background sync repo](https://github.com/powersync-community/powersync-react-native-expo-background-sync)
- **PowerSync pricing:** Free tier: 2 GB synced/month, 500 MB hosted, 50 peak concurrent connections; projects **deactivate after 1 week of inactivity**. Pro starts at **$49/month** with 30 GB synced, then $1/GB, and no deactivation. Team is $599/month. Self-hosting (open edition, Docker) is also possible — [PowerSync pricing](https://powersync.com/pricing); [billing docs](https://docs.powersync.com/resources/usage-and-billing); [Expo blog, self-hosted Docker PowerSync](https://expo.dev/blog/what-synced-in-app-sqlite-brings-to-expo-apps)
- **ElectricSQL:** reached 1.0 GA in March 2025, with stable core sync APIs and no breaking changes in minor/patch releases — [Electric 1.0 blog](https://electric-sql.com/blog/2025/03/17/electricsql-1.0-released). An unverified Japanese article claims a Databricks merger was announced on 11 Aug 2026 and Electric Cloud shut down by late Sep 2026, with open source continuing — [issoh.co.jp](https://www.issoh.co.jp/md/tech/7220). These claims are UNVERIFIED and need checking.
- **WatermelonDB:** a competitor (RxDB) reports stagnant maintenance, build failures on RN 0.76+, and a last commit in Aug 2025 — [RxDB](https://rxdb.info/articles/alternatives/watermelondb-alternative.html). An Expo SDK 54 guide says it needs a community plugin, overrides and native patches, and that the New Architecture is untested — [DEV guide](https://dev.to/fasthedeveloper/watermelondb-expo-sdk-54-the-complete-mobile-offline-first-setup-guide-that-actually-works-5he5). Supabase's 2023 tutorial used WatermelonDB, but it is old — [Supabase blog](https://supabase.com/blog/react-native-offline-first-watermelon-db)
- **op-sqlite:** JSI-based, embeds the latest SQLite, and offers sync and async APIs. It succeeds the deprecated react-native-quick-sqlite and is faster than expo-sqlite on large datasets or complex joins — [PowerSync RN DB options](https://powersync.com/blog/react-native-local-database-options); [reactnativerelay 2026](https://reactnativerelay.com/article/building-offline-first-react-native-apps-2026-expo-sqlite-drizzle-orm-sync-strategies)
- **expo-sqlite:** the SDK 53 rewrite added a JSI-based async API compatible with the New Architecture, plus live queries and change listeners. It is the default for Expo apps and pairs with Drizzle ORM — [reactnativerelay 2026](https://reactnativerelay.com/hr/article/react-native-lokalne-baze-2026-sqlite-drizzle-watermelondb-op-sqlite); [pkgpulse](https://www.pkgpulse.com/guides/expo-sqlite-vs-watermelondb-vs-realm-react-native-local-2026)
- Sources conflict on New Architecture support. One 2026 guide claims all recommended libraries support it, which contradicts the WatermelonDB reports — [DEV 2026](https://dev.to/eira-wexford/best-sqlite-solutions-for-react-native-app-development-in-2026-3b5l)

### Inferences
- **Conflict design (most important):** with two or three devices (owner phone, counter phone, maybe a Sunmi), last-write-wins on a `stock_qty` column will lose sales. Device A sells 3 and Device B sells 2 offline, and LWW ends at -3 or -2 instead of -5. Instead:
  - `stock_movements(id uuid, product_id, qty_delta, reason[sale|purchase|return|adjust|damage], ref_id, device_id, created_at)`; current stock = SUM(qty_delta), or a server-maintained cache.
  - `ledger_entries(id uuid, party_id, debit, credit, memo_id, ...)` for customer baki and supplier dues; balance = SUM.
  - Use client-generated UUIDs (or UUIDv7) for every row and human-readable memo numbers per device (e.g. `A-000123`). Alternatively, assign the final number at server upload, but then printed offline memos need the device prefix.
  - Edits become reversal + new entry (accounting style), never in-place updates. This gives an audit trail for free.
  - LWW is fine only for low-stakes master data (product names, prices, customer phone).
- PowerSync fits this pattern well: reads come from local SQLite, and writes go to a CRUD queue your backend applies (e.g. a Supabase Edge Function or Postgres RPC) with validation, such as rejecting a negative-stock sale or flagging it for review.
- The free PowerSync tier's one-week inactivity deactivation is fine for a daily-use shop but risky during development pauses. For a single shop, budget either Pro ($49/mo) or a self-hosted PowerSync open edition on a small VPS.
- **Simplest viable alternative (no sync vendor):** expo-sqlite + Drizzle locally, plus a hand-written "outbox" table pushed to a Node/Supabase endpoint and a `since` cursor pull. This is feasible because the data model is append-only, but it takes more engineering.
- Firebase Firestore offline works and is mature, but it is a document store. Ledger aggregates (SUM by party) and reporting are awkward and get expensive per read. It is not recommended for accounting-style data.

### Gaps
- Not researched in this pass: RxDB current RN status, Turso/libSQL embedded replicas on RN (op-sqlite has a libsql option, but this was not verified), Firestore offline cache limits, and ObjectBox/Ditto pricing.
- No first-hand case study of a POS-style ledger on PowerSync was found.

## Backend: Supabase vs Firebase vs custom Node.js + PostgreSQL

### Takeaway
Supabase (Postgres + RLS + Edge Functions) plus PowerSync is the lowest-effort fit for a Node developer, and it scales to multi-shop SaaS with a `shop_id` column and RLS policies. Phone OTP through Supabase needs an SMS provider. Twilio-style international SMS to BD is costly, so use a local BD SMS gateway via a custom SMS hook or Edge Function, or skip OTP for staff and use email/PIN login.

### Cited Findings
- Supabase Pro is **$25/month** (100K MAU included). SMS charges go to your provider (Twilio, MessageBird, Vonage, TextLocal). Advanced MFA (Phone) is an extra $75/month for the first project — that is MFA, not basic phone login — [Supabase pricing](https://supabase.com/pricing); [Supabase MFA phone usage](https://supabase.com/docs/guides/platform/manage-your-usage/advanced-mfa-phone); [Supabase phone auth docs](https://supabase.com/docs/guides/auth/auth-twilio)
- BD local SMS gateways: Alpha SMS (sms.net.bd) charges about **0.33–0.40 BDT per OTP SMS (non-masking)** and about 0.56–0.64 BDT (masking), with a minimum recharge of 1,500 BDT for the basic tier — [sms.net.bd pricing](https://sms.net.bd/Pricing). D7 Networks quotes $0.025/SMS — [D7](https://d7networks.com/sms/bangladesh/). Non-masking SMS faces sending-hour restrictions and NDNC filtering under BTRC rules — [Telerivet blog](https://www.telerivet.com/blog/bangladesh-sms-compliance-btrc-masking)
- PowerSync has an official Supabase integration guide — [PowerSync docs](https://docs.powersync.com/integration-guides/supabase-+-powersync)

### Inferences
- Approximate monthly cost for one shop: Supabase Free ($0, but it pauses inactive projects — see Gaps) or Pro ($25), plus PowerSync Free or Pro ($0–49), plus SMS (a few hundred BDT). Realistic production cost is about $25–75/month (about 3,000–9,000 BDT). A cheaper route is a self-hosted Postgres + PowerSync open edition + Node API on a ~$6–12/month VPS, at the cost of operations work.
- Multi-role: tables carry `shop_id`, and a `memberships(user_id, shop_id, role[owner|manager|salesman])` table drives Supabase RLS policies. PowerSync sync rules (buckets) also filter by shop_id. This carries straight into multi-shop SaaS.
- A custom NestJS/Fastify backend makes sense only if you need on-premise/LAN-only operation or want to avoid vendor lock-in. Supabase is plain Postgres, so migrating off later is feasible.
- Firebase: good phone auth (Firebase Auth SMS works in BD), but Firestore is a poor fit for relational ledgers and reports (see above).

### Gaps
- Supabase Free tier pausing rules and Firebase phone-auth per-SMS pricing for BD were not verified in this pass.
- Whether Supabase's "Send SMS hook" works cleanly with BD gateways was not checked.

## Printing: ESC/POS thermal (58/80mm), Bangla text, A4/A5 PDF, POS handhelds

### Takeaway
**Bangla cannot be printed as text on cheap ESC/POS printers**, because their firmware fonts lack Bengali glyphs and do no complex-script shaping. The robust method is to render the whole memo (or the Bangla parts) as a monochrome bitmap on the phone, using a real Bangla font shaped by Android, then send it as an ESC/POS raster image (`GS v 0`). Do the same for A4/A5 by generating a PDF from HTML with embedded Bangla fonts (expo-print) and sharing it to WhatsApp. Choose a printing library that sends **raw bytes/images to generic printers**. Do not use tr3v3r/react-native-esc-pos-printer, which is **Epson TM only**.

### Cited Findings
- **Firmware fonts are ASCII-only, so render text as an image:** the android-printer-kit RN bridge states ESC/POS firmware fonts only cover ASCII. It recommends `printHtml()`, which renders HTML with a real font to a bitmap, dithers it, and sends it as an ESC/POS raster image. It explicitly supports Bangla over Bluetooth Classic (SPP), Wi-Fi/LAN (TCP 9100) and USB OTG, on Android only, RN 0.76+. It has **0 stars**, so treat it as a reference implementation, not a dependency — [DeveloperRejaul/react-native-printer-kit](https://github.com/DeveloperRejaul/react-native-printer-kit)
- A pos-printers RN/Expo library likewise offers a "raster mode for Unicode text" over Wi-Fi and Bluetooth — [ZafeirisKanakis/pos-printers](https://github.com/ZafeirisKanakis/pos-printers)
- The ESC/POS standard has raster bit-image commands. Other ecosystems have "text to image then print" helpers, e.g. Go `PrintTextImage` — [ESC-POS-.NET](https://fr.github.com/lukevp/ESC-POS-.NET); [cloudinn/escpos](https://beta.pkg.go.dev/github.com/cloudinn/escpos). Cheap printers vary in which bitmap command they accept (ESC * vs GS v 0 vs DC2 *), so test on the actual model — [Arduino forum](https://forum.arduino.cc/t/thermal-printer-not-printer-bitmap/1137891)
- The DantSu ESCPOS-ThermalPrinter-Android (Kotlin/Java) library converts a Bitmap to its image format with `PrinterTextParserImg.bitmapToHexadecimalString`. It is a common base for custom native modules — [DantSu GitHub](https://github.com/DantSu/ESCPOS-ThermalPrinter-Android)
- **tr3v3r/react-native-esc-pos-printer:** 284 stars, Expo (prebuild) and New Architecture compatible, BLE/USB/LAN/Wi-Fi, can print "from React Native views". It is an **unofficial wrapper for Epson TM printers only**, so it does not suit Xprinter/Rongta — [GitHub](https://github.com/tr3v3r/react-native-esc-pos-printer)
- **react-native-bluetooth-escpos-printer (januslo):** last npm publish about 7 years ago, effectively **abandoned**. Forks exist: @vardrz (v0.1.2, TypeScript, Android-only) and letstri/ccdilan — [npm](https://www.npmjs.com/package/react-native-bluetooth-escpos-printer); [@vardrz fork](https://www.npmjs.com/package/@vardrz/react-native-bluetooth-escpos-printer)
- Other RN options: `@finan-me/react-native-thermal-printer` (v1.0.9, Bluetooth/BLE/LAN) — [npm](https://www.npmjs.com/package/@finan-me/react-native-thermal-printer); `react-native-thermal-pos-printer` (updated Aug 2025, single maintainer) — [Socket](https://socket.dev/npm/package/react-native-thermal-pos-printer); `rn-escpos-printer` (Bluetooth, iOS and Android) — [GitHub](https://github.com/richardfariax/rn-escpos-printer)
- **Flutter:** `blue_thermal_printer` is described as deprecated by third parties, and `pos_universal_printer` positions itself as a replacement — [pub.dev pos_universal_printer](https://pub.dev/packages/pos_universal_printer). `print_bluetooth_thermal` requires `esc_pos_utils_plus` for byte generation. A fork, `print_bluetooth_thermal_plus`, fixes Android ANRs — [pub.dev print_bluetooth_thermal](https://pub.dev/documentation/print_bluetooth_thermal/latest/); [print_bluetooth_thermal_plus](https://pub.dev/packages/print_bluetooth_thermal_plus). Also `flutter_thermal_printer`, `thermal_printer_plus` and `bluetooth_print_plus` — [pub.dev](https://pub.dev/packages/flutter_thermal_printer/changelog)
- **BD printer prices:**
  - 58mm: Xprinter XP-P502A (58mm, USB+BT) ৳5,000 at Star Tech, ৳3,500 at BDStall — [Star Tech](https://www.startech.com.bd/xprinter-xp-p502a-receipt-printer); [BDStall](https://www.bdstall.com/details/xprinter-xp-p502a-mini-wireless-bluetooth-printer-135623/). Xprinter XP-58IIH Bluetooth ৳3,900 at Ultratech — [Ultratech](https://www.ultratech.com.bd/xprinter-xp-58iih-bluetooth-58mm-receipt-printer). XP-58IIL (USB/BT) about ৳4,500 — [BDStall](https://www.bdstall.com/details/xprinter-xp-58iil-mini-receipt-direct-thermal-pos-printer-42682). PT-210 portable BT 58mm ৳4,500 at Star Tech — [Star Tech](https://startech.com.bd/pt-210-portable-bluetooth-thermal-receipt-pos-printer)
  - 80mm: Xprinter XP-Q80A USB ৳6,100 — [BDStall](https://www.bdstall.com/details/xprinter-xp-q80a-usb-thermal-receipt-printer-137896/). XP-N160II ৳8,000–8,500 — [BDStall](https://www.bdstall.com/details/xprinter-xp-n160ii-160mms-thermal-receipt-pos-printer-41006/). Rongta RP328 is listed at Star Tech — [Star Tech](https://startech.com.bd/rongta-rp328-bu-thermal-receipt-printer)
- **Sunmi V2s handheld (Android + built-in 58mm printer) in BD:** about ৳12,900 (single BDStall seller); 1GB/8GB ৳17,400 at PC House; 2GB/16GB ৳24,500 at Star Tech to ৳28,000 at Tech Land; 3GB/32GB GMS ৳25,900–26,000 — [BDStall](https://www.bdstall.com/details/sunmi-v2s-smart-mobile-terminal-85959/); [PC House](https://www.pchouse.com.bd/sunmi-v2s-handheld-pos-terminal-with-printer-1gb-8gb); [Star Tech](https://www.startech.com.bd/sunmi-v2s-handheld-pos-terminal-3-32gb); [Tech Land](https://www.techlandbd.com/sunmi-v2s-pos-terminal-2gb-16gb-nfc-label). Star Tech also sells a Sunmi 58 thermal printer — [Star Tech](https://www.startech.com.bd/sunmi-58-thermal-receipt-printer)

### Inferences
- **Recommended printing pipeline (React Native):**
  1. Build the memo as a React component, or HTML with an embedded Bangla font such as Noto Sans Bengali, Hind Siliguri or SolaimanLipi. Make the width exactly 384 px (58mm at 203 dpi) or 576 px (80mm).
  2. Capture it to PNG with react-native-view-shot (or use a native HTML-to-bitmap path).
  3. Convert to 1-bit monochrome (threshold or dither) and chunk into `GS v 0` raster bands.
  4. Send bytes over Bluetooth SPP, TCP 9100 or USB, via a maintained transport library or a ~200-line custom Expo Kotlin module built on DantSu or Android BluetoothSocket.
  This works with any brand (Xprinter/Rongta/Gprinter) and sidesteps code pages entirely. Android handles Bangla shaping (conjuncts, matras) correctly when rendering text views.
- Image printing is slower than text on cheap Bluetooth printers. Keep memos compact, send the image in bands, and use text mode for pure-ASCII parts (numbers, the totals line) if speed matters.
- **Hardware recommendation:** a dual-mode (USB+BT) 58mm Xprinter for the counter (about ৳3,500–5,000) is enough for a hardware/sanitary shop. Choose 80mm (about ৳6,000–8,500) if memos list many line items. A Sunmi V2s (about ৳17,000–26,000) is an attractive all-in-one, being Android phone + printer + optional scanner. Its built-in printer is accessed through the Sunmi printer service/SDK, so it needs a Sunmi-specific code path (community RN/Flutter Sunmi packages exist; their maintenance was not verified).
- **A4/A5 memos and challans:** expo-print `printToFileAsync({ html })` produces a PDF via the Android WebView. Embed a Bangla font as base64 @font-face in the HTML for reliable shaping, then expo-sharing to share the PDF on WhatsApp. Flutter's `pdf` package historically had weak complex-script (Indic) shaping. This is a known reason to prefer HTML-to-PDF via WebView (`printing` package) for Bangla. It was not verified in this pass (see Gaps).
- For iOS, use BLE or Wi-Fi printers. Classic-BT SPP printers do not connect on iOS.

### Gaps
- No Stack Overflow/GitHub thread specifically on Bangla printing on Xprinter was found. The bitmap approach is confirmed generically and by the android-printer-kit README, but not by large-scale field reports.
- Ryans/Daraz prices were not captured, and Gprinter BD prices were not found.
- The maintenance status of RN Sunmi printer packages (e.g. react-native-sunmi-inner-printer) and of iMin SDKs, and how popular iMin is in BD, were not verified.
- Flutter `pdf` package Bengali shaping status in 2025–2026 was not verified.
- Whether expo-print's PDF output on Android shapes Bangla correctly was not tested. Field-test it.

## Barcode/QR scanning and label printing

### Takeaway
Use expo-camera's built-in barcode scanning (ML Kit on Android) for occasional scans, or react-native-vision-camera's code scanner for fast continuous scanning. Many sanitary/hardware items lack barcodes, so generate internal Code128/EAN-13 codes from SKU IDs and print labels on a thermal label printer, or as an image on the same ESC/POS printer.

### Cited Findings
- Sunmi V2s variants with label printing and scanner are sold in BD (e.g. "V2s T5940 label and scanner POS terminal") — [Star Tech](https://www.startech.com.bd/sunmi-v2s-t5940-label-and-scanner-pos-terminal)
- januslo's RN Bluetooth library historically supported TSC (label) commands as well as ESC/POS, but it is abandoned — [GitHub](https://github.com/januslo/react-native-bluetooth-escpos-printer)

### Inferences
- Labels can be rendered with the same bitmap pipeline (draw barcode + Bangla product name as an image). This avoids learning TSPL/ZPL. ESC/POS also has native `GS k` barcode commands for receipts.
- A USB/Bluetooth HID barcode gun (it acts like a keyboard) is the cheapest fast-scanning option at the counter and needs no camera code.

### Gaps
- Current docs for expo-camera barcode scanning and vision-camera v4 code-scanner status, and BD prices for label printers (e.g. Xprinter XP-365B), were not fetched in this pass.

## Backup/restore, export, distribution, OTA updates

### Takeaway
The cloud Postgres is the primary backup and the local SQLite is the offline copy. Add a manual "export .db / Excel" for owner peace of mind. Distribute through the Play Store (or a direct APK for a single shop). Use EAS Update for JS-only fixes: its free tier covers 1,000 monthly active installs, which is far more than a shop needs.

### Cited Findings
- EAS Update free plan: 1,000 MAU, 100 GiB bandwidth, unlimited updates. Free accounts are capped, not charged overage. An MAU is a unique install — [Expo pricing](https://expo.dev/pricing); [Expo billing FAQ](https://docs.expo.dev/billing/faq/)
- A self-hosted custom update server (expo-updates protocol) incurs no EAS charges — [Expo forums](https://forums.expo.dev/t/pricing-when-using-a-custom-update-server/64167)

### Inferences
- Exports: generate Excel with SheetJS (xlsx) in JS, PDF reports via expo-print, and share via expo-sharing. For a server-side daily backup, use Supabase PITR/daily backups (paid tiers) or a pg_dump cron to Google Drive.
- A sideloaded APK avoids Play review for one shop. Play Store is better for future SaaS and auto-updates, and is a one-time $25 developer fee (not verified here).
- OTA updates cannot change native code (printer modules), so ship those via new APK/Play builds.

### Gaps
- Supabase backup tiers/PITR pricing, Play Console fee, and the free-tier limits of EAS Build were not verified in this pass.
