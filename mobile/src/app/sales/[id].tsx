import { useCallback, useState } from 'react';
import { Text, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useSession } from '@/auth/session';
import { cancelSale } from '@/db/sales';
import { setSetting, SETTING } from '@/db/repo';
import { formatTaka, toBanglaDigits } from '@/domain/money';
import { formatQty } from '@/domain/quantity';
import { METHOD_BN, memoDateTime, type MemoData, type Paper } from '@/print/memo';
import { loadMemo, printMemo, shareMemoPdf } from '@/print/printMemo';
import { Button, Card, Chips, ErrorText, Field, Label, Screen, Title, errMsg, C, s } from '@/ui/kit';

const PAPERS: { value: Paper; label: string }[] = [
  { value: '58mm', label: '৫৮ মিমি' }, { value: '80mm', label: '৮০ মিমি' }, { value: 'a5', label: 'A5' },
];

export default function MemoView() {
  const { id, fresh } = useLocalSearchParams<{ id: string; fresh?: string }>();
  const { db, ctx, shop, user, can, reloadShop } = useSession();
  const [memo, setMemo] = useState<MemoData | null>(null);
  const [paper, setPaper] = useState<Paper>(shop?.memoPaper ?? '80mm');
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<'print' | 'share' | 'cancel' | null>(null);

  const load = useCallback(() => { loadMemo(db, id).then(setMemo); }, [db, id]);
  useFocusEffect(load);
  if (!memo || !shop || !ctx || !user) return <Screen><Text>…</Text></Screen>;

  const memoShop = {
    nameBn: shop.nameBn, nameEn: shop.nameEn, address: shop.address, phone: shop.phone, footer: shop.memoFooter,
    extraLine: shop.memoExtra,
  };

  async function choosePaper(p: Paper) {
    setPaper(p);
    if (can('settings.manage')) { await setSetting(db, SETTING.memoPaper, p); reloadShop(); }
  }
  async function run(kind: 'print' | 'share') {
    setErr(null);
    setBusy(kind);
    try {
      if (kind === 'print') await printMemo(memoShop, memo!, paper);
      else await shareMemoPdf(memoShop, memo!, paper);
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(null);
    }
  }
  async function doCancel() {
    setErr(null);
    setBusy('cancel');
    try {
      await cancelSale(db, ctx!, user!.role, id, reason);
      setCancelling(false);
      load();
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(null);
    }
  }

  const cancelled = memo.status === 'cancelled';
  const totalDue = memo.prevDue + memo.grandTotal - memo.paid;

  return (
    <Screen>
      {fresh ? (
        <Card style={{ backgroundColor: C.brandSoft }}>
          <Text style={{ color: C.ok, fontWeight: '700' }}>✓ মেমো সেভ হয়েছে · Memo saved</Text>
        </Card>
      ) : null}
      <Title bn={`মেমো ${memo.docNo}`} en={`${memoDateTime(memo.createdAt)} · ${memo.salesman}`} />
      {cancelled ? (
        <Card style={{ backgroundColor: C.dueSoft }}>
          <Text style={{ color: C.due, fontWeight: '700' }}>বাতিল · CANCELLED</Text>
          {memo.cancelReason ? <Text style={s.muted}>{memo.cancelReason}</Text> : null}
        </Card>
      ) : null}
      <ErrorText msg={err} />

      <Card>
        <Text style={s.strong}>{memo.customer.name || 'নগদ ক্রেতা · Walk-in'}</Text>
        {memo.customer.phone ? <Text style={s.muted}>{memo.customer.phone}</Text> : null}
        {memo.referrer ? <Text style={s.muted}>মিস্ত্রি: {memo.referrer}</Text> : null}
      </Card>

      <Card>
        {memo.lines.map((l, i) => (
          <View key={i} style={{ marginBottom: 8 }}>
            <Text>{toBanglaDigits(String(i + 1))}. {l.description}</Text>
            <View style={s.row}>
              <Text style={s.muted}>{toBanglaDigits(formatQty(l.qty))} {l.uom} × {formatTaka(l.unitPrice)}
                {l.lineDiscount + l.memoShare ? ` − ছাড় ${formatTaka(l.lineDiscount + l.memoShare)}` : ''}</Text>
              <Text style={{ fontWeight: '600' }}>{formatTaka(l.lineTotal)}</Text>
            </View>
          </View>
        ))}
        <View style={{ borderTopWidth: 1, borderColor: C.line, paddingTop: 8 }}>
          {memo.discount ? <View style={s.row}><Text style={s.muted}>ছাড়</Text><Text>− {formatTaka(memo.discount)}</Text></View> : null}
          <View style={s.row}>
            <Text style={s.strong}>সর্বমোট</Text>
            <Text style={{ fontSize: 20, fontWeight: '700', color: C.brand }}>{formatTaka(memo.grandTotal)}</Text>
          </View>
          {memo.payments.map((p, i) => (
            <View key={i} style={s.row}>
              <Text style={s.muted}>জমা · {METHOD_BN[p.method] ?? p.method}{p.trxId ? ` ${p.trxId}` : ''}</Text>
              <Text>{formatTaka(p.amount)}</Text>
            </View>
          ))}
          {memo.hasCustomer ? (
            <>
              <View style={s.row}><Text style={s.muted}>পূর্বের বাকি</Text><Text>{formatTaka(memo.prevDue)}</Text></View>
              <View style={s.row}>
                <Text style={[s.strong, { color: C.due }]}>মোট বাকি</Text>
                <Text style={{ fontWeight: '700', color: C.due }}>{formatTaka(totalDue)}</Text>
              </View>
            </>
          ) : null}
        </View>
      </Card>

      <Label bn="কাগজের মাপ" en="Paper size" />
      <Chips value={paper} onChange={choosePaper} options={PAPERS} />
      <View style={{ gap: 10 }}>
        <Button label="প্রিন্ট · Print" onPress={() => run('print')} busy={busy === 'print'} />
        <Button label="PDF শেয়ার (WhatsApp / RawBT) · Share" kind="secondary" onPress={() => run('share')}
          busy={busy === 'share'} />
        {memo.hasCustomer ? (
          <Button label="কাস্টমারের খাতা · Customer ledger" kind="secondary"
            onPress={() => loadMemoCustomer()} />
        ) : null}
        <Button label="নতুন মেমো · New memo" kind="secondary" onPress={() => router.replace('/sales/new')} />
      </View>
      <Text style={[s.muted, { marginTop: 8 }]}>
        ব্লুটুথ থার্মাল প্রিন্টারে: “PDF শেয়ার” চাপুন, তারপর RawBT অ্যাপ বেছে নিন।{'\n'}
        Bluetooth thermal printer: tap Share and pick the RawBT app (free on Play Store).
      </Text>

      {can('sale.void') && !cancelled ? (
        <View style={{ marginTop: 24 }}>
          {cancelling ? (
            <Card>
              <Field bn="বাতিলের কারণ" en="Reason (required)" value={reason} onChangeText={setReason} autoFocus />
              <Text style={[s.muted, { marginBottom: 8 }]}>
                মাল স্টকে ফিরবে, বাকি ঠিক হবে, নেওয়া টাকা ফেরত হিসেবে লেখা হবে। মেমো নম্বর থেকে যাবে।{'\n'}
                Stock returns, the ledger is reversed and any money taken is recorded as refunded.
              </Text>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Button style={{ flex: 1 }} kind="secondary" label="না" onPress={() => setCancelling(false)} />
                <Button style={{ flex: 2 }} kind="danger" label="মেমো বাতিল করুন" onPress={doCancel}
                  busy={busy === 'cancel'} disabled={!reason.trim()} />
              </View>
            </Card>
          ) : (
            <Button kind="danger" label="মেমো বাতিল · Cancel memo" onPress={() => setCancelling(true)} />
          )}
        </View>
      ) : null}
    </Screen>
  );

  async function loadMemoCustomer() {
    const r = await db.getFirstAsync<{ customer_id: string }>('SELECT customer_id FROM sales_document WHERE id = ?', [id]);
    if (r?.customer_id) router.push({ pathname: '/customers/[id]', params: { id: r.customer_id } });
  }
}
