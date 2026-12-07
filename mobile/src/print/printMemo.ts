import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import type { Db } from '@/db/repo';
import { getSale } from '@/db/sales';
import { memoHtml, pageSize, type MemoData, type MemoShop, type Paper } from './memo';

export async function loadMemo(db: Db, docId: string): Promise<MemoData | null> {
  const s = await getSale(db, docId);
  if (!s) return null;
  const d = s.doc;
  return {
    docNo: d.doc_no,
    status: d.status,
    createdAt: d.created_at,
    salesman: d.salesman_name,
    customer: {
      name: d.customer_name ?? d.walkin_name,
      phone: d.customer_phone ?? d.walkin_phone,
      address: d.customer_address ?? d.walkin_address,
    },
    referrer: d.referrer_name,
    lines: s.lines.map((l) => ({
      description: l.description, uom: l.uom_name, qty: l.qty, unitPrice: l.unit_price, lineTotal: l.line_total,
      lineDiscount: l.line_discount, memoShare: l.memo_discount_share,
    })),
    subtotal: d.subtotal,
    discount: d.discount,
    grandTotal: d.grand_total,
    payments: s.payments.filter((p) => p.direction === 'in').map((p) => ({ method: p.method, amount: p.amount, trxId: p.trx_id })),
    paid: d.paid,
    prevDue: d.prev_due,
    hasCustomer: !!d.customer_id,
    note: d.note,
    cancelReason: d.cancel_reason,
  };
}

/** Opens Android's print dialog: works with Wi-Fi/USB A4/A5 printers, thermal printers that have
 *  an Android print-service plugin, and "Save as PDF". */
export async function printMemo(shop: MemoShop, memo: MemoData, paper: Paper): Promise<void> {
  const { width, height } = pageSize(paper, memo.lines.length);
  await Print.printAsync({ html: memoHtml(shop, memo, paper), width, height });
}

/** Makes a PDF and opens the share sheet: WhatsApp to the customer, or a Bluetooth printing app
 *  such as RawBT for a cheap ESC/POS thermal printer. */
export async function shareMemoPdf(shop: MemoShop, memo: MemoData, paper: Paper): Promise<void> {
  const { width, height } = pageSize(paper, memo.lines.length);
  const { uri } = await Print.printToFileAsync({ html: memoHtml(shop, memo, paper), width, height });
  if (!(await Sharing.isAvailableAsync())) throw new Error('এই ফোনে শেয়ার করা যায় না / Sharing is not available');
  await Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: `মেমো ${memo.docNo}`, UTI: 'com.adobe.pdf' });
}
