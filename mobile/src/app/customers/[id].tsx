import { useCallback, useState } from 'react';
import { Linking, View } from 'react-native';
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import Animated, { FadeIn } from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { useSession } from '@/auth/session';
import { addDue, getParty, receivePayment, reverseLedgerEntry, type LedgerRow, type PayMethod } from '@/db/repo';
import { amountInWords, formatTaka, parseTaka, toBanglaDigits } from '@/domain/money';
import { METHOD_BN } from '@/print/memo';
import { KIND_LABEL } from '@/ui/labels';
import {
  Avatar, Button, CountUp, EmptyState, Field, Group, IconButton, Notice, Pill, Screen, Segmented, Sheet, T, Tap,
  color, errMsg, radius, space, st, useToast,
} from '@/ui/kit';

type Party = NonNullable<Awaited<ReturnType<typeof getParty>>>;
const METHODS: PayMethod[] = ['cash', 'bkash', 'nagad', 'rocket', 'bank', 'cheque'];
const ENTRY: Record<string, { label: string; icon: React.ComponentProps<typeof Ionicons>['name'] }> = {
  opening: { label: 'পুরনো বাকি', icon: 'time-outline' },
  sale: { label: 'বিক্রি', icon: 'receipt-outline' },
  payment: { label: 'জমা', icon: 'wallet-outline' },
  return: { label: 'ফেরত', icon: 'return-down-back-outline' },
  adjustment: { label: 'বাকি যোগ', icon: 'add-circle-outline' },
  reversal: { label: 'বাতিল', icon: 'close-circle-outline' },
};

export default function CustomerLedger() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const toast = useToast();
  const { db, ctx, shop, can } = useSession();
  const [data, setData] = useState<Party | null>(null);
  const [mode, setMode] = useState<'pay' | 'due' | null>(null);
  const [reversing, setReversing] = useState<LedgerRow | null>(null);
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<PayMethod>('cash');
  const [trx, setTrx] = useState('');
  const [note, setNote] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => { getParty(db, id).then(setData); }, [db, id]);
  useFocusEffect(load);
  if (!data || !ctx || !shop) return <Screen><View /></Screen>;
  const { party, ledger } = data;
  const bal = party.balance;

  function close() {
    setMode(null); setReversing(null); setAmount(''); setTrx(''); setNote(''); setErr(null);
  }

  async function submit() {
    setErr(null);
    const amt = parseTaka(amount);
    if (amt == null || amt <= 0) return setErr('টাকার পরিমাণ দিন।');
    setBusy(true);
    try {
      if (mode === 'pay') await receivePayment(db, ctx!, { partyId: party.id, amount: amt, method, trxId: trx, note });
      else await addDue(db, ctx!, party.id, amt, note);
      toast(mode === 'pay' ? `${formatTaka(amt)} জমা হয়েছে` : 'বাকি যোগ হয়েছে');
      close();
      load();
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  async function doReverse() {
    if (!reversing) return;
    setBusy(true);
    try {
      await reverseLedgerEntry(db, ctx!, reversing.id, note);
      toast('এন্ট্রি বাতিল হয়েছে', 'info');
      close();
      load();
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  function remind() {
    const msg = `${party.name}, ${shop!.nameBn}-এ আপনার বাকি ${formatTaka(bal)}। অনুগ্রহ করে পরিশোধ করুন। ${shop!.phone}`;
    const phone = (party.phone ?? '').replace(/^0/, '880');
    Linking.openURL(`https://wa.me/${phone}?text=${encodeURIComponent(msg)}`).catch(() =>
      toast('WhatsApp খোলা যায়নি', 'error'));
  }

  const tone = bal > 0 ? color.khata : bal < 0 ? color.ledger : color.inkSoft;

  return (
    <Screen>
      <Stack.Screen options={{ title: '' }} />
      <View style={{ alignItems: 'center', marginBottom: space.xl }}>
        <Avatar name={party.name} size={64} />
        <T v="title" style={{ marginTop: space.sm }}>{party.name}</T>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 4, flexWrap: 'wrap', justifyContent: 'center' }}>
          <Pill label={KIND_LABEL[party.kind]} tone={color.cobalt} />
          {party.phone ? <Pill label={toBanglaDigits(party.phone)} tone={color.inkSoft} /> : null}
        </View>
        {party.address ? <T v="caption" c={color.muted} style={{ marginTop: 6 }}>{party.address}</T> : null}
      </View>

      <View style={{ backgroundColor: bal > 0 ? color.khataSoft : color.ledgerSoft, borderRadius: radius.xl, padding: space.xl, marginBottom: space.lg }}>
        <T v="label" c={tone}>{bal > 0 ? 'মোট বাকি' : bal < 0 ? 'অগ্রিম জমা আছে' : 'কোনো বাকি নেই'}</T>
        <CountUp value={Math.abs(bal)} format={(n) => formatTaka(n)} c={tone} v="hero" />
        {bal !== 0 ? <T v="caption" c={tone}>{amountInWords(Math.abs(bal))}</T> : null}
        {party.credit_limit != null ? (
          <T v="caption" c={color.muted} style={{ marginTop: 6 }}>বাকির সীমা {formatTaka(party.credit_limit)}</T>
        ) : null}
      </View>

      <View style={{ flexDirection: 'row', gap: 10, marginBottom: space.xl }}>
        {can('payment.receive') ? (
          <Button style={{ flex: 1 }} label="জমা নিন" icon="wallet" onPress={() => setMode('pay')} />
        ) : null}
        {can('customer.edit') ? (
          <Button style={{ flex: 1 }} kind="secondary" label="বাকি যোগ" icon="add" onPress={() => setMode('due')} />
        ) : null}
        {bal > 0 && party.phone && can('payment.receive') ? (
          <IconButton icon="logo-whatsapp" label="WhatsApp-এ মনে করিয়ে দিন" tone={color.ledger} bg={color.ledgerSoft} onPress={remind} />
        ) : null}
      </View>

      <Group title="খাতার হিসাব">
        {ledger.length ? ledger.map((l, i) => {
          const meta = ENTRY[l.entry_type] ?? { label: l.entry_type, icon: 'ellipse-outline' as const };
          const debit = l.debit > 0;
          const canReverse = can('sale.void') && !l.reversed && l.entry_type !== 'reversal' && !l.memo_id;
          return (
            <Tap key={l.id} scaleTo={0.985}
              onPress={l.memo_id ? () => router.push({ pathname: '/sales/[id]', params: { id: l.memo_id! } }) : undefined}
              onLongPress={canReverse ? () => setReversing(l) : undefined}>
              <View style={[st.rowItem, i < ledger.length - 1 && st.hairline, l.reversed ? { opacity: 0.45 } : null]}>
                <View style={{ width: 36, height: 36, borderRadius: 12, backgroundColor: debit ? color.khataSoft : color.ledgerSoft, alignItems: 'center', justifyContent: 'center' }}>
                  <Ionicons name={meta.icon} size={18} color={debit ? color.khata : color.ledger} />
                </View>
                <View style={{ flex: 1 }}>
                  <T v="bodyStrong" style={l.reversed ? { textDecorationLine: 'line-through' } : undefined}>
                    {meta.label}{l.method ? `, ${METHOD_BN[l.method] ?? l.method}` : ''}
                  </T>
                  <T v="caption" c={color.muted} numberOfLines={2}>
                    {[toBanglaDigits(l.business_date.split('-').reverse().join('/')), l.trx_id, l.note, l.created_by_name].filter(Boolean).join('   ')}
                  </T>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <T v="bodyStrong" c={debit ? color.khata : color.ledger}>
                    {debit ? '+' : '−'}{formatTaka(debit ? l.debit : l.credit)}
                  </T>
                  <T v="micro" c={color.faint}>ব্যালান্স {formatTaka(l.running)}</T>
                </View>
              </View>
            </Tap>
          );
        }) : <EmptyState icon="document-text-outline" title="এখনও কোনো লেনদেন নেই" />}
      </Group>
      {can('sale.void') && ledger.length ? (
        <T v="caption" c={color.faint} style={{ textAlign: 'center', marginTop: -12 }}>
          ভুল এন্ট্রি বাতিল করতে চেপে ধরে রাখুন। মেমোর এন্ট্রিতে চাপলে মেমো খুলবে।
        </T>
      ) : null}

      <Sheet visible={mode !== null} onClose={close} title={mode === 'pay' ? 'জমা নিন' : 'বাকি যোগ করুন'}>
        <Notice text={err} />
        <Field label="টাকা" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" autoFocus suffix="৳"
          hint={mode === 'pay' && bal > 0 ? `বর্তমান বাকি ${formatTaka(bal)}` : undefined} />
        {mode === 'pay' ? (
          <>
            <Segmented scroll value={method} onChange={setMethod} options={METHODS.map((m) => ({ value: m, label: METHOD_BN[m] }))} />
            {method !== 'cash' && method !== 'cheque' ? (
              <Animated.View entering={FadeIn.duration(160)}>
                <Field label="ট্রানজেকশন আইডি" value={trx} onChangeText={setTrx} autoCapitalize="characters" />
              </Animated.View>
            ) : null}
          </>
        ) : null}
        <Field label="নোট" value={note} onChangeText={setNote} placeholder={mode === 'due' ? 'যেমন: পুরনো মেমো ১২৩' : 'ঐচ্ছিক'} />
        <Button label={mode === 'pay' ? 'জমা নিশ্চিত করুন' : 'বাকি যোগ করুন'} icon="checkmark" onPress={submit} busy={busy} />
      </Sheet>

      <Sheet visible={reversing !== null} onClose={close} title="এন্ট্রি বাতিল">
        <Notice text={err} />
        {reversing ? (
          <T v="body" c={color.inkSoft} style={{ marginBottom: space.lg }}>
            {ENTRY[reversing.entry_type]?.label} {formatTaka(reversing.debit || reversing.credit)}, এর উল্টো এন্ট্রি দিয়ে বাতিল হবে। আগের এন্ট্রিটি খাতায় দেখা যাবে।
          </T>
        ) : null}
        <Field label="কারণ" value={note} onChangeText={setNote} autoFocus placeholder="যেমন: ভুল কাস্টমারে লেখা হয়েছিল" />
        <Button label="বাতিল করুন" kind="danger" onPress={doReverse} busy={busy} disabled={!note.trim()} />
      </Sheet>
    </Screen>
  );
}
