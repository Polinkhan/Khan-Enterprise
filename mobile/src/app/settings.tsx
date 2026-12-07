import { useState } from 'react';
import { View } from 'react-native';
import { useSession } from '@/auth/session';
import { updateShopSettings } from '@/db/repo';
import type { Paper } from '@/print/memo';
import { Button, Field, Group, NoAccess, Notice, Screen, Segmented, T, color, errMsg, space, useToast } from '@/ui/kit';

export default function Settings() {
  const toast = useToast();
  const { db, ctx, shop, can, reloadShop } = useSession();
  const [f, setF] = useState({
    shopNameBn: shop?.nameBn ?? '', shopNameEn: shop?.nameEn ?? '', shopAddress: shop?.address ?? '',
    shopPhone: shop?.phone ?? '', memoFooter: shop?.memoFooter ?? '', memoExtra: shop?.memoExtra ?? '',
  });
  const [paper, setPaper] = useState<Paper>(shop?.memoPaper ?? '80mm');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!can('settings.manage') || !ctx) return <NoAccess />;
  const set = (k: keyof typeof f) => (v: string) => setF({ ...f, [k]: v });

  async function save() {
    setErr(null);
    if (!f.shopNameBn.trim()) return setErr('দোকানের নাম দিন।');
    setBusy(true);
    try {
      await updateShopSettings(db, ctx!, { ...f, memoPaper: paper });
      await reloadShop();
      toast('সেটিংস সেভ হয়েছে');
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen footer={<Button label="সেভ করুন" icon="checkmark" size="lg" onPress={save} busy={busy} />}>
      <Notice text={err} />
      <Group title="মেমোর মাথায়">
        <View style={{ padding: space.lg, paddingBottom: 4 }}>
          <Field label="দোকানের নাম (বাংলা)" value={f.shopNameBn} onChangeText={set('shopNameBn')} />
          <Field label="দোকানের নাম (ইংরেজি)" value={f.shopNameEn} onChangeText={set('shopNameEn')} />
          <Field label="ঠিকানা" value={f.shopAddress} onChangeText={set('shopAddress')} multiline />
          <Field label="মোবাইল" value={f.shopPhone} onChangeText={set('shopPhone')} keyboardType="phone-pad" icon="call-outline" />
          <Field label="অতিরিক্ত লাইন" value={f.memoExtra} onChangeText={set('memoExtra')}
            placeholder="ট্রেড লাইসেন্স নং, বিকাশ মার্চেন্ট নং" />
        </View>
      </Group>
      <Group title="মেমোর নিচে">
        <View style={{ padding: space.lg, paddingBottom: 4 }}>
          <Field label="শর্ত বা ধন্যবাদ" value={f.memoFooter} onChangeText={set('memoFooter')} multiline />
        </View>
      </Group>
      <Group title="সাধারণত কোন কাগজে ছাপবেন">
        <View style={{ padding: space.lg, paddingBottom: 4 }}>
          <Segmented value={paper} onChange={setPaper} options={[
            { value: '58mm', label: '৫৮ মিমি', icon: 'receipt-outline' }, { value: '80mm', label: '৮০ মিমি', icon: 'receipt-outline' },
            { value: 'a5', label: 'A5', icon: 'document-outline' },
          ]} />
        </View>
      </Group>
      <T v="caption" c={color.muted} style={{ paddingHorizontal: 4 }}>সব পরিবর্তন অডিট লগে লেখা থাকে।</T>
    </Screen>
  );
}
