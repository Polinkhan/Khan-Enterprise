import { useCallback, useState } from 'react';
import { Linking, View } from 'react-native';
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import Animated, { FadeIn } from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { useSession } from '@/auth/session';
import { addDue, getParty, receivePayment, reverseLedgerEntry } from '@/api/shop';
import type { LedgerRow, PayMethod } from '@/db/repo';
import { amountInWords, parseTaka } from '@/domain/money';
import { useI18n, type StringKey } from '@/i18n';
import { KIND_KEY, METHOD_KEY, methodKey } from '@/ui/labels';
import {
  Avatar, Button, EmptyState, Field, Group, IconButton, Notice, Pill, Screen, Segmented, Sheet, T, Tap,
  color, radius, space, st, useToast,
} from '@/ui/kit';
import { motion } from '@/ui/theme';

type Party = NonNullable<Awaited<ReturnType<typeof getParty>>>;
const METHODS: PayMethod[] = ['cash', 'bkash', 'nagad', 'rocket', 'bank', 'cheque'];
const ENTRY: Record<string, { label: StringKey; icon: React.ComponentProps<typeof Ionicons>['name'] }> = {
  opening: { label: 'cust.entry.opening', icon: 'time-outline' },
  sale: { label: 'cust.entry.sale', icon: 'receipt-outline' },
  payment: { label: 'cust.entry.payment', icon: 'wallet-outline' },
  return: { label: 'cust.entry.return', icon: 'return-down-back-outline' },
  adjustment: { label: 'cust.entry.adjustment', icon: 'add-circle-outline' },
  reversal: { label: 'cust.entry.reversal', icon: 'close-circle-outline' },
};

export default function CustomerLedger() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const toast = useToast();
  const { t, lang, money, digits, day, err: localErr } = useI18n();
  const { api, shop, can } = useSession();
  const [data, setData] = useState<Party | null>(null);
  const [mode, setMode] = useState<'pay' | 'due' | null>(null);
  const [reversing, setReversing] = useState<LedgerRow | null>(null);
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<PayMethod>('cash');
  const [trx, setTrx] = useState('');
  const [note, setNote] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => { getParty(api, id).then(setData).catch(() => {}); }, [api, id]);
  useFocusEffect(load);
  if (!data || !shop) return <Screen><View /></Screen>;
  const { party, ledger } = data;
  const bal = party.balance;
  const entryLabel = (type: string) => (ENTRY[type] ? t(ENTRY[type].label) : type);

  function close() {
    setMode(null); setReversing(null); setAmount(''); setTrx(''); setNote(''); setErr(null);
  }

  async function submit() {
    setErr(null);
    const amt = parseTaka(amount);
    if (amt == null || amt <= 0) return setErr(t('cust.errAmount'));
    setBusy(true);
    try {
      if (mode === 'pay') await receivePayment(api, { partyId: party.id, amount: amt, method, trxId: trx, note });
      else await addDue(api, party.id, amt, note);
      toast(mode === 'pay' ? t('cust.paidToast', { amount: money(amt) }) : t('cust.dueToast'));
      close();
      load();
    } catch (e) {
      setErr(localErr(e));
    } finally {
      setBusy(false);
    }
  }

  async function doReverse() {
    if (!reversing) return;
    setBusy(true);
    try {
      await reverseLedgerEntry(api, reversing.id, note);
      toast(t('cust.reversedToast'), 'info');
      close();
      load();
    } catch (e) {
      setErr(localErr(e));
    } finally {
      setBusy(false);
    }
  }

  function remind() {
    const shopName = lang === 'bn' ? shop!.nameBn : shop!.nameEn || shop!.nameBn;
    const msg = t('cust.remindMsg', { name: party.name, shop: shopName, amount: money(bal), phone: shop!.phone });
    const phone = (party.phone ?? '').replace(/^0/, '880');
    Linking.openURL(`https://wa.me/${phone}?text=${encodeURIComponent(msg)}`).catch(() => toast(t('cust.waFail'), 'error'));
  }

  const tone = bal > 0 ? color.khata : bal < 0 ? color.ledger : color.inkSoft;

  return (
    <Screen>
      <Stack.Screen options={{ title: '' }} />
      <View style={{ alignItems: 'center', marginBottom: space.xl }}>
        <Avatar name={party.name} size={64} />
        <T v="title" style={{ marginTop: space.sm }}>{party.name}</T>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 4, flexWrap: 'wrap', justifyContent: 'center' }}>
          <Pill label={t(KIND_KEY[party.kind])} tone={color.cobalt} />
          {party.phone ? <Pill label={digits(party.phone)} tone={color.inkSoft} /> : null}
        </View>
        {party.address ? <T v="caption" c={color.muted} style={{ marginTop: 6 }}>{party.address}</T> : null}
      </View>

      <View style={{ backgroundColor: bal > 0 ? color.khataSoft : color.ledgerSoft, borderRadius: radius.xl, padding: space.xl, marginBottom: space.lg }}>
        <T v="label" c={tone}>{t(bal > 0 ? 'cust.due' : bal < 0 ? 'cust.advance' : 'cust.clear')}</T>
        <T v="hero" c={tone} numberOfLines={1} adjustsFontSizeToFit>{money(Math.abs(bal))}</T>
        {bal !== 0 ? <T v="caption" c={tone}>{amountInWords(Math.abs(bal), lang)}</T> : null}
        {party.credit_limit != null ? (
          <T v="caption" c={color.muted} style={{ marginTop: 6 }}>{t('cust.limit', { amount: money(party.credit_limit) })}</T>
        ) : null}
      </View>

      <View style={{ flexDirection: 'row', gap: 10, marginBottom: space.xl }}>
        {can('payment.receive') ? (
          <Button style={{ flex: 1 }} label={t('cust.receive')} icon="wallet" onPress={() => setMode('pay')} />
        ) : null}
        {can('customer.edit') ? (
          <Button style={{ flex: 1 }} kind="secondary" label={t('cust.addDue')} icon="add" onPress={() => setMode('due')} />
        ) : null}
        {bal > 0 && party.phone && can('payment.receive') ? (
          <IconButton icon="logo-whatsapp" label={t('cust.remind')} tone={color.ledger} bg={color.ledgerSoft} onPress={remind} />
        ) : null}
      </View>

      <Group title={t('cust.history')}>
        {ledger.length ? ledger.map((l, i) => {
          const meta = ENTRY[l.entry_type] ?? { label: 'cust.entry.adjustment' as StringKey, icon: 'ellipse-outline' as const };
          const debit = l.debit > 0;
          const canReverse = can('sale.void') && !l.reversed && l.entry_type !== 'reversal' && !l.memo_id;
          return (
            <Tap key={l.id}
              onPress={l.memo_id ? () => router.push({ pathname: '/sales/[id]', params: { id: l.memo_id! } }) : undefined}
              onLongPress={canReverse ? () => setReversing(l) : undefined}>
              <View style={[st.rowItem, i < ledger.length - 1 && st.hairline, l.reversed ? { opacity: 0.45 } : null]}>
                <View style={{ width: 36, height: 36, borderRadius: 12, backgroundColor: debit ? color.khataSoft : color.ledgerSoft, alignItems: 'center', justifyContent: 'center' }}>
                  <Ionicons name={meta.icon} size={18} color={debit ? color.khata : color.ledger} />
                </View>
                <View style={{ flex: 1 }}>
                  <T v="bodyStrong" style={l.reversed ? { textDecorationLine: 'line-through' } : undefined}>
                    {entryLabel(l.entry_type)}{l.method ? `, ${t(methodKey(l.method))}` : ''}
                  </T>
                  <T v="caption" c={color.muted} numberOfLines={2}>
                    {[day(l.business_date), l.trx_id, l.note, l.created_by_name].filter(Boolean).join('   ')}
                  </T>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <T v="bodyStrong" c={debit ? color.khata : color.ledger}>
                    {debit ? '+' : '−'}{money(debit ? l.debit : l.credit)}
                  </T>
                  <T v="micro" c={color.faint}>{t('cust.balance', { amount: money(l.running) })}</T>
                </View>
              </View>
            </Tap>
          );
        }) : <EmptyState icon="document-text-outline" title={t('cust.noHistory')} />}
      </Group>
      {can('sale.void') && ledger.length ? (
        <T v="caption" c={color.faint} style={{ textAlign: 'center', marginTop: -12 }}>{t('cust.hint')}</T>
      ) : null}

      <Sheet visible={mode !== null} onClose={close} title={t(mode === 'pay' ? 'cust.payTitle' : 'cust.dueTitle')}>
        <Notice text={err} />
        <Field label={t('common.amount')} value={amount} onChangeText={setAmount} keyboardType="decimal-pad" autoFocus suffix="৳"
          hint={mode === 'pay' && bal > 0 ? t('cust.currentDue', { amount: money(bal) }) : undefined} />
        {mode === 'pay' ? (
          <>
            <Segmented scroll value={method} onChange={setMethod} options={METHODS.map((m) => ({ value: m, label: t(METHOD_KEY[m]) }))} />
            {method !== 'cash' && method !== 'cheque' ? (
              <Animated.View entering={FadeIn.duration(motion.fast)}>
                <Field label={t('common.trxId')} value={trx} onChangeText={setTrx} autoCapitalize="characters" />
              </Animated.View>
            ) : null}
          </>
        ) : null}
        <Field label={t('common.note')} value={note} onChangeText={setNote} placeholder={mode === 'due' ? t('cust.duePh') : t('common.optional')} />
        <Button label={t(mode === 'pay' ? 'cust.confirmPay' : 'cust.confirmDue')} icon="checkmark" onPress={submit} busy={busy} />
      </Sheet>

      <Sheet visible={reversing !== null} onClose={close} title={t('cust.reverseTitle')}>
        <Notice text={err} />
        {reversing ? (
          <T v="body" c={color.inkSoft} style={{ marginBottom: space.lg }}>
            {t('cust.reverseBody', { label: entryLabel(reversing.entry_type), amount: money(reversing.debit || reversing.credit) })}
          </T>
        ) : null}
        <Field label={t('common.reason')} value={note} onChangeText={setNote} autoFocus placeholder={t('cust.reversePh')} />
        <Button label={t('cust.reverseBtn')} kind="danger" onPress={doReverse} busy={busy} disabled={!note.trim()} />
      </Sheet>
    </Screen>
  );
}
