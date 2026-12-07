import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import Animated, { FadeIn, ZoomIn } from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { useSession } from '@/auth/session';
import { cancelSale } from '@/db/sales';
import { setSetting, SETTING } from '@/db/repo';
import { amountInWords, formatTaka, toBanglaDigits } from '@/domain/money';
import { formatQty } from '@/domain/quantity';
import { METHOD_BN, memoDateTime, type MemoData, type Paper } from '@/print/memo';
import { loadMemo, printMemo, shareMemoPdf } from '@/print/printMemo';
import {
  Button, Dashes, Field, Notice, Perforation, Pill, Screen, Segmented, Sheet, T, color, errMsg, radius, space, st,
  useToast,
} from '@/ui/kit';

const PAPERS: { value: Paper; label: string; icon: 'receipt-outline' | 'document-outline' }[] = [
  { value: '58mm', label: '৫৮ মিমি', icon: 'receipt-outline' },
  { value: '80mm', label: '৮০ মিমি', icon: 'receipt-outline' },
  { value: 'a5', label: 'A5 কাগজ', icon: 'document-outline' },
];

export default function MemoView() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const toast = useToast();
  const { db, ctx, shop, user, can, reloadShop } = useSession();
  const [memo, setMemo] = useState<MemoData | null>(null);
  const [customerId, setCustomerId] = useState<string | null>(null);
  const [paper, setPaper] = useState<Paper>(shop?.memoPaper ?? '80mm');
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<'print' | 'share' | 'cancel' | null>(null);

  const load = useCallback(() => {
    loadMemo(db, id).then(setMemo);
    db.getFirstAsync<{ customer_id: string | null }>('SELECT customer_id FROM sales_document WHERE id = ?', [id])
      .then((r) => setCustomerId(r?.customer_id ?? null));
  }, [db, id]);
  useFocusEffect(load);
  if (!memo || !shop || !ctx || !user) return <Screen><View /></Screen>;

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
    setBusy('cancel');
    try {
      await cancelSale(db, ctx!, user!.role, id, reason);
      setCancelling(false);
      setReason('');
      toast('মেমো বাতিল হয়েছে', 'info');
      load();
    } catch (e) {
      setCancelling(false);
      setErr(errMsg(e));
    } finally {
      setBusy(null);
    }
  }

  const cancelled = memo.status === 'cancelled';
  const totalDue = memo.prevDue + memo.grandTotal - memo.paid;

  return (
    <Screen>
      <Stack.Screen options={{ title: memo.docNo }} />
      <Notice text={err} />

      {/* The memo as a paper slip */}
      <Animated.View entering={FadeIn.duration(250)} style={{ marginBottom: space.xl }}>
        <View style={{ paddingHorizontal: 6 }}><Perforation bg={color.glaze} /></View>
        <View style={{ backgroundColor: color.surface, paddingHorizontal: space.xl, paddingTop: space.xl, paddingBottom: space.lg, borderRadius: 4 }}>
          <View style={{ alignItems: 'center' }}>
            <T v="heading">{shop.nameBn}</T>
            {shop.address ? <T v="caption" c={color.muted} style={{ textAlign: 'center' }}>{shop.address}</T> : null}
          </View>
          <View style={[st.row, { marginTop: space.lg }]}>
            <View style={{ backgroundColor: color.brassSoft, paddingHorizontal: 10, paddingVertical: 3, borderRadius: radius.sm }}>
              <T v="label" c={color.brass}>মেমো {memo.docNo}</T>
            </View>
            <T v="caption" c={color.muted}>{memoDateTime(memo.createdAt)}</T>
          </View>
          {cancelled ? (
            <Animated.View entering={ZoomIn.springify().damping(14)} style={{ alignSelf: 'center', marginTop: space.md, borderWidth: 2, borderColor: color.khata, borderRadius: radius.sm, paddingHorizontal: 14, paddingVertical: 2, transform: [{ rotate: '-4deg' }] }}>
              <T v="heading" c={color.khata}>বাতিল</T>
            </Animated.View>
          ) : null}

          <View style={{ marginTop: space.lg }}>
            <T v="bodyStrong">{memo.customer.name || 'নগদ ক্রেতা'}</T>
            {memo.customer.phone ? <T v="caption" c={color.muted}>{toBanglaDigits(memo.customer.phone)}</T> : null}
            {memo.referrer ? <T v="caption" c={color.muted}>মিস্ত্রি: {memo.referrer}</T> : null}
          </View>
          <Dashes />

          {memo.lines.map((l, i) => (
            <View key={i} style={{ marginBottom: space.md }}>
              <T v="body">{l.description}</T>
              <View style={st.row}>
                <T v="caption" c={color.muted}>
                  {toBanglaDigits(formatQty(l.qty))} {l.uom} × {formatTaka(l.unitPrice)}
                  {l.lineDiscount + l.memoShare ? `   ছাড় ${formatTaka(l.lineDiscount + l.memoShare)}` : ''}
                </T>
                <T v="bodyStrong">{formatTaka(l.lineTotal)}</T>
              </View>
            </View>
          ))}
          <Dashes />

          {memo.discount ? <SumRow label="মোট ছাড়" value={`− ${formatTaka(memo.discount)}`} /> : null}
          <View style={[st.row, { marginVertical: 4 }]}>
            <T v="heading">সর্বমোট</T>
            <T v="title" c={color.cobalt}>{formatTaka(memo.grandTotal)}</T>
          </View>
          <T v="caption" c={color.muted} style={{ marginBottom: space.sm }}>{amountInWords(memo.grandTotal)}</T>
          {memo.payments.map((p, i) => (
            <SumRow key={i} label={`জমা, ${METHOD_BN[p.method] ?? p.method}${p.trxId ? ` ${p.trxId}` : ''}`} value={formatTaka(p.amount)} />
          ))}
          {memo.hasCustomer ? (
            <View style={{ marginTop: space.sm, padding: space.md, borderRadius: radius.md, backgroundColor: totalDue > 0 ? color.khataSoft : color.ledgerSoft }}>
              <SumRow label="এই মেমোর বাকি" value={formatTaka(memo.grandTotal - memo.paid)} />
              <SumRow label="আগের বাকি" value={formatTaka(memo.prevDue)} />
              <View style={[st.row, { marginTop: 4 }]}>
                <T v="bodyStrong" c={totalDue > 0 ? color.khata : color.ledger}>মোট বাকি</T>
                <T v="heading" c={totalDue > 0 ? color.khata : color.ledger}>{formatTaka(totalDue)}</T>
              </View>
            </View>
          ) : null}
          {memo.note ? <T v="caption" c={color.muted} style={{ marginTop: space.md }}>নোট: {memo.note}</T> : null}
          {cancelled && memo.cancelReason ? (
            <T v="caption" c={color.khata} style={{ marginTop: space.sm }}>বাতিলের কারণ: {memo.cancelReason}</T>
          ) : null}
          <T v="caption" c={color.faint} style={{ marginTop: space.md }}>বিক্রেতা: {memo.salesman}</T>
        </View>
        <View style={{ paddingHorizontal: 6, transform: [{ rotate: '180deg' }] }}><Perforation bg={color.glaze} /></View>
      </Animated.View>

      <T v="label" c={color.muted} style={{ marginBottom: space.sm, paddingHorizontal: 4 }}>কাগজের মাপ</T>
      <Segmented value={paper} onChange={choosePaper} options={PAPERS} />
      <View style={{ flexDirection: 'row', gap: 10, marginBottom: space.md }}>
        <Button style={{ flex: 1 }} label="প্রিন্ট" icon="print-outline" onPress={() => run('print')} busy={busy === 'print'} />
        <Button style={{ flex: 1 }} label="শেয়ার" icon="logo-whatsapp" kind="secondary" onPress={() => run('share')} busy={busy === 'share'} />
      </View>
      <View style={{ flexDirection: 'row', gap: 10, backgroundColor: color.cobaltSoft, padding: space.md, borderRadius: radius.md, marginBottom: space.xl }}>
        <Ionicons name="bluetooth" size={18} color={color.cobalt} />
        <T v="caption" c={color.cobalt} style={{ flex: 1 }}>
          ব্লুটুথ থার্মাল প্রিন্টারে ছাপতে «শেয়ার» চেপে RawBT অ্যাপ বেছে নিন।
        </T>
      </View>

      <View style={{ gap: 10 }}>
        {customerId ? (
          <Button label="কাস্টমারের খাতা" icon="book-outline" kind="secondary"
            onPress={() => router.push({ pathname: '/customers/[id]', params: { id: customerId } })} />
        ) : null}
        <Button label="আরেকটি মেমো" icon="add" kind="quiet" onPress={() => router.replace('/sales/new')} />
        {can('sale.void') && !cancelled ? (
          <Button label="মেমো বাতিল করুন" icon="close-circle-outline" kind="ghost" onPress={() => setCancelling(true)} />
        ) : null}
      </View>

      <Sheet visible={cancelling} onClose={() => setCancelling(false)} title="মেমো বাতিল">
        <View style={{ flexDirection: 'row', gap: 8, marginBottom: space.lg }}>
          <Pill label={memo.docNo} tone={color.brass} />
          <Pill label={formatTaka(memo.grandTotal)} tone={color.khata} />
        </View>
        <T v="body" c={color.inkSoft} style={{ marginBottom: space.lg }}>
          মাল স্টকে ফিরবে, কাস্টমারের বাকি ঠিক হবে, আর নেওয়া টাকা ফেরত হিসেবে লেখা থাকবে। মেমো নম্বরটি «বাতিল» ছাপ সহ থেকে যাবে।
        </T>
        <Field label="বাতিলের কারণ" value={reason} onChangeText={setReason} autoFocus placeholder="যেমন: ভুল মাল লেখা হয়েছে" />
        <Button label="মেমো বাতিল করুন" kind="danger" icon="close-circle" onPress={doCancel} busy={busy === 'cancel'}
          disabled={!reason.trim()} />
      </Sheet>
    </Screen>
  );
}

function SumRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={[st.row, { marginVertical: 2 }]}>
      <T v="caption" c={color.inkSoft} style={{ flex: 1 }}>{label}</T>
      <T v="label">{value}</T>
    </View>
  );
}
