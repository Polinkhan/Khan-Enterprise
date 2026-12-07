import { useCallback, useState } from 'react';
import { Alert, Linking, Text, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useSession } from '@/auth/session';
import { addDue, getParty, receivePayment, reverseLedgerEntry, type PayMethod } from '@/db/repo';
import { amountInWords, formatTaka, parseTaka, toBanglaDigits } from '@/domain/money';
import { Button, Card, Chips, ErrorText, Field, Label, Screen, Title, errMsg, C, s } from '@/ui/kit';
import { KIND_LABEL } from '@/ui/labels';

type Party = NonNullable<Awaited<ReturnType<typeof getParty>>>;

const METHODS: { value: PayMethod; label: string }[] = [
  { value: 'cash', label: 'নগদ' }, { value: 'bkash', label: 'বিকাশ' }, { value: 'nagad', label: 'নগদ (Nagad)' },
  { value: 'rocket', label: 'রকেট' }, { value: 'bank', label: 'ব্যাংক' }, { value: 'cheque', label: 'চেক' },
];
const ENTRY_LABEL: Record<string, string> = {
  opening: 'পুরনো বাকি · Opening', sale: 'বিক্রি · Sale', payment: 'জমা · Payment', return: 'ফেরত · Return',
  adjustment: 'বাকি যোগ · Due added', reversal: 'বাতিল · Reversal',
};

export default function CustomerLedger() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { db, ctx, shop, can } = useSession();
  const [data, setData] = useState<Party | null>(null);
  const [mode, setMode] = useState<'pay' | 'due' | null>(null);
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<PayMethod>('cash');
  const [trx, setTrx] = useState('');
  const [note, setNote] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => { getParty(db, id).then(setData); }, [db, id]);
  useFocusEffect(load);
  if (!data || !ctx || !shop) return <Screen><Text>…</Text></Screen>;
  const { party, ledger } = data;
  const bal = party.balance;

  async function submit() {
    setErr(null);
    const amt = parseTaka(amount);
    if (amt == null || amt <= 0) return setErr('টাকার পরিমাণ দিন / Enter amount');
    setBusy(true);
    try {
      if (mode === 'pay') await receivePayment(db, ctx!, { partyId: party.id, amount: amt, method, trxId: trx, note });
      else await addDue(db, ctx!, party.id, amt, note);
      setMode(null); setAmount(''); setTrx(''); setNote('');
      load();
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  function confirmReverse(entryId: string) {
    Alert.prompt?.('বাতিল করবেন?', 'কারণ লিখুন · Reason', (reason) => doReverse(entryId, reason ?? ''));
    if (!Alert.prompt) {
      // Android has no Alert.prompt: use the note field as the reason
      if (!note.trim()) return setErr('নিচে নোটে বাতিলের কারণ লিখে আবার চাপুন / Type the reason in the note field first');
      Alert.alert('বাতিল করবেন? · Reverse?', `কারণ: ${note}`, [
        { text: 'না' }, { text: 'হ্যাঁ, বাতিল', style: 'destructive', onPress: () => doReverse(entryId, note) },
      ]);
    }
  }
  async function doReverse(entryId: string, reason: string) {
    try {
      await reverseLedgerEntry(db, ctx!, entryId, reason);
      setNote('');
      load();
    } catch (e) {
      setErr(errMsg(e));
    }
  }

  function remind() {
    const msg = `${party.name}, ${shop!.nameBn}-এ আপনার বাকি ${formatTaka(bal)}। অনুগ্রহ করে পরিশোধ করুন। ${shop!.phone}`;
    const phone = (party.phone ?? '').replace(/^0/, '880');
    Linking.openURL(`https://wa.me/${phone}?text=${encodeURIComponent(msg)}`).catch(() =>
      setErr('WhatsApp খোলা যায়নি / Could not open WhatsApp'));
  }

  return (
    <Screen>
      <Title bn={party.name} en={`${KIND_LABEL[party.kind]}${party.phone ? ' · ' + party.phone : ''}${party.address ? ' · ' + party.address : ''}`} />
      <ErrorText msg={err} />
      <Card style={{ backgroundColor: bal > 0 ? C.dueSoft : C.brandSoft }}>
        <Text style={s.muted}>{bal > 0 ? 'মোট বাকি · Due' : bal < 0 ? 'অগ্রিম জমা · Advance' : 'কোনো বাকি নেই · Clear'}</Text>
        <Text style={{ fontSize: 28, fontWeight: '700', color: bal > 0 ? C.due : C.ok }}>{formatTaka(Math.abs(bal))}</Text>
        {bal !== 0 ? <Text style={s.muted}>{amountInWords(Math.abs(bal))}</Text> : null}
        {party.credit_limit != null ? <Text style={s.muted}>সীমা · Limit {formatTaka(party.credit_limit)}</Text> : null}
      </Card>

      <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
        {can('payment.receive') ? (
          <Button style={{ flex: 1 }} label="জমা নিন · Receive" onPress={() => { setMode('pay'); setErr(null); }} />
        ) : null}
        {can('customer.edit') ? (
          <Button style={{ flex: 1 }} kind="secondary" label="বাকি যোগ · Add due" onPress={() => { setMode('due'); setErr(null); }} />
        ) : null}
      </View>
      {bal > 0 && party.phone && can('payment.receive') ? (
        <Button kind="secondary" label="WhatsApp-এ রিমাইন্ডার · Remind" onPress={remind} style={{ marginBottom: 12 }} />
      ) : null}

      {mode ? (
        <Card>
          <Label bn={mode === 'pay' ? 'টাকা জমা' : 'বাকি যোগ'} en={mode === 'pay' ? 'Receive payment' : 'Add a due (e.g. old memo)'} />
          <Field bn="টাকা" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" autoFocus />
          {mode === 'pay' ? (
            <>
              <Chips value={method} onChange={setMethod} options={METHODS} />
              {method !== 'cash' && method !== 'cheque' ? (
                <Field bn="ট্রানজেকশন আইডি" en="TrxID" value={trx} onChangeText={setTrx} autoCapitalize="characters" />
              ) : null}
            </>
          ) : null}
          <Field bn="নোট" en={mode === 'due' ? 'Required, e.g. memo no.' : 'Optional'} value={note} onChangeText={setNote} />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button style={{ flex: 1 }} kind="secondary" label="বাদ" onPress={() => setMode(null)} />
            <Button style={{ flex: 2 }} label="নিশ্চিত · Confirm" onPress={submit} busy={busy} />
          </View>
        </Card>
      ) : null}

      <Label bn="খাতা" en="Ledger, newest first. Entries are never deleted; a wrong one is reversed." />
      {ledger.map((l) => (
        <Card key={l.id} style={l.reversed ? { opacity: 0.55 } : undefined}
          onPress={l.memo_id ? () => router.push({ pathname: '/sales/[id]', params: { id: l.memo_id! } }) : undefined}>
          <View style={s.row}>
            <Text style={{ fontWeight: '600' }}>{ENTRY_LABEL[l.entry_type] ?? l.entry_type}{l.reversed ? ' (বাতিল)' : ''}</Text>
            <Text style={{ fontWeight: '700', color: l.debit ? C.due : C.ok }}>
              {l.debit ? '+' + formatTaka(l.debit) : '−' + formatTaka(l.credit)}
            </Text>
          </View>
          <View style={s.row}>
            <Text style={[s.muted, { flex: 1 }]}>
              {toBanglaDigits(l.business_date)} · {l.created_by_name ?? ''}
              {l.method ? ` · ${METHODS.find((m) => m.value === l.method)?.label ?? l.method}` : ''}
              {l.trx_id ? ` · ${l.trx_id}` : ''}{l.note ? ` · ${l.note}` : ''}
            </Text>
            <Text style={s.muted}>ব্যালান্স {formatTaka(l.running)}</Text>
          </View>
          {l.memo_id ? <Text style={{ color: C.brand, marginTop: 4 }}>মেমো দেখুন ›</Text> : null}
          {can('sale.void') && !l.reversed && l.entry_type !== 'reversal' && !l.memo_id ? (
            <Text onPress={() => confirmReverse(l.id)} style={{ color: C.due, marginTop: 6 }}>বাতিল করুন · Reverse</Text>
          ) : null}
        </Card>
      ))}
    </Screen>
  );
}
