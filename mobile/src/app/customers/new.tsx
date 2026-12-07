import { useState } from 'react';
import { Switch, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useSession } from '@/auth/session';
import { createParty, type PartyKind } from '@/db/repo';
import { parseTaka } from '@/domain/money';
import { Button, Card, Chips, ErrorText, Field, Label, NoAccess, Screen, errMsg, C, s } from '@/ui/kit';

export default function NewCustomer() {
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
    if (!f.name.trim()) return setErr('নাম দিন / Enter a name');
    const phone = f.phone.replace(/\D/g, '');
    if (phone && !/^(?:88)?01[3-9]\d{8}$/.test(phone)) return setErr('মোবাইল নম্বর সঠিক নয় (01XXXXXXXXX) / Invalid BD mobile');
    const opening = parseTaka(f.openingDue || '0');
    const limit = f.creditLimit ? parseTaka(f.creditLimit) : null;
    if (opening == null || (f.creditLimit && limit == null)) return setErr('টাকার পরিমাণ সঠিক নয় / Invalid amount');
    setBusy(true);
    try {
      const id = await createParty(db, ctx!, {
        kind, name: f.name, phone: phone.replace(/^88/, ''), address: f.address, note: f.note, creditLimit: limit,
        smsConsent: consent, openingDue: dueSide === 'owes' ? opening : -opening,
      });
      router.replace({ pathname: '/customers/[id]', params: { id } });
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <ErrorText msg={err} />
      <Chips value={kind} onChange={setKind} options={[
        { value: 'customer', label: 'কাস্টমার' }, { value: 'mistri', label: 'মিস্ত্রি / ঠিকাদার' },
        { value: 'supplier', label: 'সাপ্লায়ার' }, { value: 'both', label: 'দুটোই' },
      ]} />
      <Field bn="নাম" en="Name" value={f.name} onChangeText={set('name')} />
      <Field bn="মোবাইল" en="Mobile" value={f.phone} onChangeText={set('phone')} keyboardType="phone-pad"
        placeholder="01XXXXXXXXX" />
      <Field bn="ঠিকানা / সাইট" en="Address or site" value={f.address} onChangeText={set('address')} multiline />
      <Field bn="নোট" en="Note" value={f.note} onChangeText={set('note')} />

      <Card>
        <Label bn="পুরনো হিসাব (খাতা থেকে)" en="Opening balance from the paper khata" />
        <Chips value={dueSide} onChange={setDueSide} options={[
          { value: 'owes', label: 'উনি আমাদের কাছে বাকি' }, { value: 'advance', label: 'আমরা উনার কাছে (অগ্রিম)' },
        ]} />
        <Field bn="টাকা" value={f.openingDue} onChangeText={set('openingDue')} keyboardType="decimal-pad" placeholder="0" />
        {can('sale.credit_over_limit') ? (
          <Field bn="বাকির সীমা" en="Credit limit (optional)" value={f.creditLimit} onChangeText={set('creditLimit')}
            keyboardType="decimal-pad" />
        ) : null}
      </Card>

      <Card style={{ backgroundColor: C.brandSoft }}>
        <View style={s.row}>
          <Text style={{ flex: 1, paddingRight: 8, color: C.ink }}>
            কাস্টমার বাকির রিমাইন্ডার ও রসিদ SMS পেতে সম্মত হয়েছেন{'\n'}
            <Text style={s.muted}>Customer agreed to receive due reminders and receipts by SMS</Text>
          </Text>
          <Switch value={consent} onValueChange={setConsent} />
        </View>
        <Text style={[s.muted, { marginTop: 6 }]}>
          নাম, মোবাইল ও ঠিকানা শুধু দোকানের হিসাবের জন্য রাখা হয়। / Name, phone and address are kept only for the shop’s accounts.
        </Text>
      </Card>
      <Button label="সংরক্ষণ করুন · Save" onPress={save} busy={busy} />
    </Screen>
  );
}
