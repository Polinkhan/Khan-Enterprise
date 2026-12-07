import { useState } from 'react';
import { Text } from 'react-native';
import { useSession } from '@/auth/session';
import { updateShopSettings } from '@/db/repo';
import type { Paper } from '@/print/memo';
import { Button, Chips, ErrorText, Field, Label, NoAccess, Screen, errMsg, C, s } from '@/ui/kit';

export default function Settings() {
  const { db, ctx, shop, can, reloadShop } = useSession();
  const [f, setF] = useState({
    shopNameBn: shop?.nameBn ?? '', shopNameEn: shop?.nameEn ?? '', shopAddress: shop?.address ?? '',
    shopPhone: shop?.phone ?? '', memoFooter: shop?.memoFooter ?? '', memoExtra: shop?.memoExtra ?? '',
  });
  const [paper, setPaper] = useState<Paper>(shop?.memoPaper ?? '80mm');
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!can('settings.manage') || !ctx) return <NoAccess />;
  const set = (k: keyof typeof f) => (v: string) => setF({ ...f, [k]: v });

  async function save() {
    setErr(null); setMsg(null);
    if (!f.shopNameBn.trim()) return setErr('দোকানের নাম দিন');
    setBusy(true);
    try {
      await updateShopSettings(db, ctx!, { ...f, memoPaper: paper });
      await reloadShop();
      setMsg('সেভ হয়েছে · Saved');
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <ErrorText msg={err} />
      {msg ? <Text style={{ color: C.ok, marginBottom: 10 }}>{msg}</Text> : null}
      <Label bn="মেমোর উপরের অংশ" en="Memo header" />
      <Field bn="দোকানের নাম (বাংলা)" value={f.shopNameBn} onChangeText={set('shopNameBn')} />
      <Field bn="দোকানের নাম (ইংরেজি)" value={f.shopNameEn} onChangeText={set('shopNameEn')} />
      <Field bn="ঠিকানা" value={f.shopAddress} onChangeText={set('shopAddress')} multiline />
      <Field bn="মোবাইল" value={f.shopPhone} onChangeText={set('shopPhone')} keyboardType="phone-pad" />
      <Field bn="অতিরিক্ত লাইন" en="e.g. Trade licence no., bKash merchant no."
        value={f.memoExtra} onChangeText={set('memoExtra')} />
      <Label bn="মেমোর নিচের লেখা" en="Memo footer" />
      <Field bn="শর্ত / নোট" value={f.memoFooter} onChangeText={set('memoFooter')} multiline />
      <Label bn="সাধারণ কাগজের মাপ" en="Default paper" />
      <Chips value={paper} onChange={setPaper} options={[
        { value: '58mm', label: '৫৮ মিমি থার্মাল' }, { value: '80mm', label: '৮০ মিমি থার্মাল' }, { value: 'a5', label: 'A5' },
      ]} />
      <Button label="সেভ করুন · Save" onPress={save} busy={busy} />
      <Text style={[s.muted, { marginTop: 10 }]}>সব পরিবর্তন অডিট লগে থাকে · Changes are recorded in the audit log.</Text>
    </Screen>
  );
}
