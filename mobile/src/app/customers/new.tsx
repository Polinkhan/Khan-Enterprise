import { useState } from 'react';
import { Switch, View } from 'react-native';
import { router } from 'expo-router';
import { useSession } from '@/auth/session';
import { createParty, type PartyKind } from '@/db/repo';
import { parseTaka } from '@/domain/money';
import {
  Button, Field, Group, NoAccess, Notice, Screen, Segmented, T, color, errMsg, space, st, useToast,
} from '@/ui/kit';

export default function NewCustomer() {
  const toast = useToast();
  const { db, ctx, can } = useSession();
  const [kind, setKind] = useState<PartyKind>('customer');
  const [f, setF] = useState({ name: '', phone: '', address: '', note: '', openingDue: '', creditLimit: '' });
  const [dueSide, setDueSide] = useState<'owes' | 'advance'>('owes');
  const [consent, setConsent] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (v: string) => setF({ ...f, [k]: v });
  if (!can('customer.create') || !ctx) return <NoAccess />;

  async function save() {
    setErr(null);
    if (!f.name.trim()) return setErr('নাম দিন।');
    const phone = f.phone.replace(/\D/g, '');
    if (phone && !/^(?:88)?01[3-9]\d{8}$/.test(phone)) return setErr('মোবাইল নম্বর ঠিক নেই। ১১ সংখ্যার নম্বর দিন, যেমন 01712345678।');
    const opening = parseTaka(f.openingDue || '0');
    const limit = f.creditLimit ? parseTaka(f.creditLimit) : null;
    if (opening == null || (f.creditLimit && limit == null)) return setErr('টাকার পরিমাণ ঠিক নেই।');
    setBusy(true);
    try {
      const id = await createParty(db, ctx!, {
        kind, name: f.name, phone: phone.replace(/^88/, ''), address: f.address, note: f.note, creditLimit: limit,
        smsConsent: consent, openingDue: dueSide === 'owes' ? opening : -opening,
      });
      toast(`${f.name.trim()} খাতায় যোগ হয়েছে`);
      router.replace({ pathname: '/customers/[id]', params: { id } });
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen footer={<Button label="খাতায় যোগ করুন" icon="checkmark" size="lg" onPress={save} busy={busy} />}>
      <Notice text={err} />
      <Segmented scroll value={kind} onChange={setKind} options={[
        { value: 'customer', label: 'কাস্টমার', icon: 'person-outline' },
        { value: 'mistri', label: 'মিস্ত্রি / ঠিকাদার', icon: 'hammer-outline' },
        { value: 'supplier', label: 'সাপ্লায়ার', icon: 'business-outline' },
        { value: 'both', label: 'দুটোই' },
      ]} />
      <Group title="পরিচয়">
        <View style={{ padding: space.lg, paddingBottom: 4 }}>
          <Field label="নাম" value={f.name} onChangeText={set('name')} icon="person-outline" autoFocus />
          <Field label="মোবাইল" value={f.phone} onChangeText={set('phone')} keyboardType="phone-pad" placeholder="01XXXXXXXXX" icon="call-outline" />
          <Field label="ঠিকানা বা সাইট" value={f.address} onChangeText={set('address')} icon="location-outline" />
          <Field label="নোট" value={f.note} onChangeText={set('note')} />
        </View>
      </Group>

      <Group title="পুরনো হিসাব (কাগজের খাতা থেকে)">
        <View style={{ padding: space.lg, paddingBottom: 4 }}>
          <Segmented value={dueSide} onChange={setDueSide} tone={dueSide === 'owes' ? color.khata : color.ledger} options={[
            { value: 'owes', label: 'উনি বাকি রেখেছেন' }, { value: 'advance', label: 'উনার অগ্রিম জমা' },
          ]} />
          <Field label="টাকা" value={f.openingDue} onChangeText={set('openingDue')} keyboardType="decimal-pad" placeholder="0" suffix="৳" />
          {can('sale.credit_over_limit') ? (
            <Field label="বাকির সীমা (ঐচ্ছিক)" value={f.creditLimit} onChangeText={set('creditLimit')} keyboardType="decimal-pad"
              suffix="৳" hint="এর বেশি বাকি হলে মালিক বা ম্যানেজারের অনুমতি লাগবে।" />
          ) : null}
        </View>
      </Group>

      <Group>
        <View style={[st.rowItem, { alignItems: 'flex-start' }]}>
          <View style={{ flex: 1 }}>
            <T v="bodyStrong">SMS পেতে রাজি</T>
            <T v="caption" c={color.muted}>
              বাকির রিমাইন্ডার ও জমার রসিদ SMS-এ পাঠানো যাবে। নাম, মোবাইল ও ঠিকানা শুধু দোকানের হিসাবের জন্য রাখা হয়।
            </T>
          </View>
          <Switch value={consent} onValueChange={setConsent} trackColor={{ true: color.cobalt, false: color.lineStrong }} thumbColor="#fff" />
        </View>
      </Group>
    </Screen>
  );
}
