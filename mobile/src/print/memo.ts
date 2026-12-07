// Builds the printable memo as HTML. Rendered to PDF by the system WebView (expo-print), which
// shapes Bangla conjuncts correctly, unlike ESC/POS text mode on cheap thermal printers.

import { amountInWords, formatTaka, toBanglaDigits } from '../domain/money.ts';
import { formatQty } from '../domain/quantity.ts';

export type Paper = 'a5' | '80mm' | '58mm';

export interface MemoShop {
  nameBn: string;
  nameEn: string;
  address: string;
  phone: string;
  footer: string;
  extraLine?: string; // e.g. trade licence no., bKash merchant no.
}

export interface MemoData {
  docNo: string;
  status: 'posted' | 'cancelled';
  createdAt: number;
  salesman: string;
  customer: { name: string | null; phone: string | null; address: string | null };
  referrer: string | null;
  lines: { description: string; uom: string; uomEn?: string; qty: number; unitPrice: number; lineTotal: number;
    lineDiscount: number; memoShare: number }[];
  subtotal: number;      // gross before discounts
  discount: number;
  grandTotal: number;
  payments: { method: string; amount: number; trxId: string | null }[];
  paid: number;
  prevDue: number;       // customer's balance before this memo; 0 for walk-in
  hasCustomer: boolean;
  note: string | null;
  cancelReason: string | null;
}

export const METHOD_BN: Record<string, string> = {
  cash: 'নগদ', bkash: 'বিকাশ', nagad: 'নগদ (Nagad)', rocket: 'রকেট', upay: 'উপায়', bank: 'ব্যাংক',
  card: 'কার্ড', cheque: 'চেক',
};

const esc = (s: string | null | undefined) =>
  (s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const tk = (p: number) => formatTaka(p, 'bn', false);
const n = (x: number) => toBanglaDigits(formatQty(x));

/** Dhaka-time date + time, e.g. ০৭/১২/২০২৬ ০৪:৩৫ PM. Memos print in Bangla; screens pass their language. */
export function memoDateTime(ms: number, lang: 'bn' | 'en' = 'bn'): string {
  const d = new Date(ms + 6 * 3600_000);
  const p = (x: number) => String(x).padStart(2, '0');
  const h = d.getUTCHours();
  const s = `${p(d.getUTCDate())}/${p(d.getUTCMonth() + 1)}/${d.getUTCFullYear()} ${p(h % 12 || 12)}:${p(d.getUTCMinutes())} ${h < 12 ? 'AM' : 'PM'}`;
  return lang === 'bn' ? toBanglaDigits(s) : s;
}

/** Page size in points (1/72 inch) for expo-print. Thermal paper is one long page. */
export function pageSize(paper: Paper, lineCount: number): { width: number; height: number } {
  if (paper === 'a5') return { width: 420, height: 595 };
  const width = paper === '80mm' ? 227 : 164;
  const perLine = paper === '80mm' ? 26 : 34;
  return { width, height: Math.max(360, 300 + lineCount * perLine) };
}

export function memoHtml(shop: MemoShop, m: MemoData, paper: Paper): string {
  const thermal = paper !== 'a5';
  const narrow = paper === '58mm';
  const base = narrow ? 8 : thermal ? 9 : 11;
  const totalDue = m.prevDue + m.grandTotal - m.paid;
  const cancelled = m.status === 'cancelled';

  const rows = m.lines.map((l, i) => {
    const disc = l.lineDiscount + l.memoShare;
    if (narrow) {
      // 58mm: description on its own row, numbers below
      return `<tr><td colspan="3" class="desc">${n(i + 1)}. ${esc(l.description)}</td></tr>
        <tr class="nums"><td>${n(l.qty)} ${esc(l.uom)} × ${tk(l.unitPrice)}</td><td></td>
        <td class="r">${tk(l.lineTotal)}</td></tr>`;
    }
    return `<tr>
      <td class="c">${n(i + 1)}</td>
      <td>${esc(l.description)}${disc ? `<div class="small">ছাড় ${tk(disc)}</div>` : ''}</td>
      <td class="r">${n(l.qty)} ${esc(l.uom)}</td>
      <td class="r">${tk(l.unitPrice)}</td>
      <td class="r">${tk(l.lineTotal)}</td></tr>`;
  }).join('');

  const head = narrow
    ? '<tr><th colspan="2">বিবরণ</th><th class="r">টাকা</th></tr>'
    : '<tr><th class="c">ক্র.</th><th>বিবরণ</th><th class="r">পরিমাণ</th><th class="r">দর</th><th class="r">টাকা</th></tr>';

  const payLines = m.payments.map((p) =>
    `<tr><td>জমা (${METHOD_BN[p.method] ?? p.method}${p.trxId ? ' ' + esc(p.trxId) : ''})</td><td class="r">${tk(p.amount)}</td></tr>`,
  ).join('');

  const customerName = m.customer.name || 'নগদ ক্রেতা';

  return `<!doctype html><html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
  @page { margin: ${thermal ? '2mm' : '8mm'}; }
  * { box-sizing: border-box; }
  body { font-family: 'Noto Sans Bengali', 'Hind Siliguri', 'Kalpurush', sans-serif; font-size: ${base}pt;
         color: #000; margin: 0; line-height: 1.35; }
  .center { text-align: center; }
  .shop { font-size: ${base + (thermal ? 5 : 8)}pt; font-weight: 700; }
  .shop-en { font-size: ${base}pt; font-weight: 600; letter-spacing: .5px; }
  .small { font-size: ${base - 1}pt; }
  .meta { display: flex; justify-content: space-between; flex-wrap: wrap; gap: 2px 8px; margin: 4px 0; }
  hr { border: 0; border-top: 1px dashed #000; margin: 4px 0; }
  table { width: 100%; border-collapse: collapse; }
  th { text-align: left; border-bottom: 1px solid #000; font-weight: 700; padding: 2px; }
  td { padding: 2px; vertical-align: top; }
  .r { text-align: right; white-space: nowrap; }
  .c { text-align: center; }
  .desc { padding-top: 4px; }
  .nums td { border-bottom: 1px dotted #888; }
  ${thermal ? '' : 'tbody tr td { border-bottom: 1px solid #ddd; }'}
  .totals td { padding: 1px 2px; }
  .grand td { font-weight: 700; font-size: ${base + 2}pt; border-top: 1px solid #000; }
  .due td { font-weight: 700; font-size: ${base + 1}pt; }
  .words { margin-top: 4px; font-style: italic; }
  .sign { display: flex; justify-content: space-between; margin-top: 36px; }
  .sign div { border-top: 1px solid #000; padding-top: 2px; width: 40%; text-align: center; }
  .stamp { position: fixed; top: 35%; left: 0; right: 0; text-align: center; font-size: ${base + 18}pt;
           font-weight: 800; color: rgba(200,0,0,.35); transform: rotate(-18deg); border: 4px solid rgba(200,0,0,.35); }
</style></head><body>
${cancelled ? '<div class="stamp">বাতিল / CANCELLED</div>' : ''}
<div class="center">
  <div class="shop">${esc(shop.nameBn)}</div>
  ${shop.nameEn ? `<div class="shop-en">${esc(shop.nameEn)}</div>` : ''}
  ${shop.address ? `<div class="small">${esc(shop.address)}</div>` : ''}
  ${shop.phone ? `<div class="small">মোবাইল: ${esc(toBanglaDigits(shop.phone))}</div>` : ''}
  ${shop.extraLine ? `<div class="small">${esc(shop.extraLine)}</div>` : ''}
  <div style="margin-top:3px;font-weight:700">ক্যাশ মেমো</div>
</div>
<hr>
<div class="meta"><span>মেমো নং: <b>${esc(m.docNo)}</b></span><span>${memoDateTime(m.createdAt)}</span></div>
<div class="meta"><span>ক্রেতা: <b>${esc(customerName)}</b></span>${m.customer.phone ? `<span>${esc(toBanglaDigits(m.customer.phone))}</span>` : ''}</div>
${m.customer.address ? `<div class="small">ঠিকানা: ${esc(m.customer.address)}</div>` : ''}
${m.referrer ? `<div class="small">মিস্ত্রি: ${esc(m.referrer)}</div>` : ''}
<hr>
<table><thead>${head}</thead><tbody>${rows}</tbody></table>
<hr>
<table class="totals">
  <tr><td>মোট</td><td class="r">${tk(m.subtotal)}</td></tr>
  ${m.discount ? `<tr><td>ছাড়</td><td class="r">- ${tk(m.discount)}</td></tr>` : ''}
  <tr class="grand"><td>সর্বমোট</td><td class="r">৳ ${tk(m.grandTotal)}</td></tr>
  ${payLines}
  ${m.hasCustomer ? `
  <tr><td>এই মেমোর বাকি</td><td class="r">${tk(m.grandTotal - m.paid)}</td></tr>
  <tr><td>পূর্বের বাকি</td><td class="r">${tk(m.prevDue)}</td></tr>
  <tr class="due"><td>মোট বাকি</td><td class="r">৳ ${tk(totalDue)}</td></tr>` : ''}
</table>
<div class="words small">কথায়: ${esc(amountInWords(m.grandTotal, 'bn'))}</div>
${m.note ? `<div class="small">নোট: ${esc(m.note)}</div>` : ''}
${cancelled && m.cancelReason ? `<div class="small"><b>বাতিলের কারণ:</b> ${esc(m.cancelReason)}</div>` : ''}
<hr>
<div class="small">বিক্রেতা: ${esc(m.salesman)}</div>
${shop.footer ? `<div class="center small" style="margin-top:4px">${esc(shop.footer)}</div>` : ''}
${thermal ? '<div class="center small" style="margin-top:4px">ধন্যবাদ, আবার আসবেন</div>' : `
<div class="sign"><div>ক্রেতার স্বাক্ষর</div><div>বিক্রেতার স্বাক্ষর</div></div>`}
</body></html>`;
}
