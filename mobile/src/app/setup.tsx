import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useSession, newId, hashPin, newSalt } from '@/auth/session';
import { runFirstSetup } from '@/db/repo';
import { Button, Field, Group, Notice, Perforation, T, color, space, errMsg } from '@/ui/kit';

export default function Setup() {
  const insets = useSafeAreaInsets();
  const { db, reloadShop } = useSession();
  const [f, setF] = useState({
    shopNameBn: 'খান এন্টারপ্রাইজ', shopNameEn: 'Khan Enterprise', address: '', phone: '',
    ownerName: '', ownerPin: '', pin2: '', devicePrefix: 'A',
  });
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (v: string) => setF({ ...f, [k]: v });

  async function submit() {
    setErr(null);
    if (!f.shopNameBn.trim()) return setErr('দোকানের নাম দিন।');
    if (!f.ownerName.trim()) return setErr('মালিকের নাম দিন।');
    if (!/^\d{4,6}$/.test(f.ownerPin)) return setErr('পিন ৪ থেকে ৬ সংখ্যার হতে হবে।');
    if (f.ownerPin !== f.pin2) return setErr('দুইবার দেওয়া পিন মেলেনি।');
    if (!/^[A-Za-z]$/.test(f.devicePrefix)) return setErr('ফোনের কোড একটি ইংরেজি অক্ষর হবে, যেমন A।');
    setBusy(true);
    try {
      await runFirstSetup(db, f, newId, hashPin, newSalt());
      await reloadShop();
      router.replace('/login');
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: color.glaze }}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: insets.bottom + 32 }}>
        <View style={{ backgroundColor: color.cobalt, paddingTop: insets.top + 28, paddingHorizontal: space.xl }}>
          <View style={{ width: 52, height: 52, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.14)', alignItems: 'center', justifyContent: 'center', marginBottom: 14 }}>
            <Ionicons name="storefront" size={26} color="#fff" />
          </View>
          <T v="display" c="#fff">দোকান চালু করুন</T>
          <T v="body" c="#C9D8EE" style={{ marginBottom: space.xl }}>
            একবারই লাগবে। যিনি সেটআপ করছেন তিনিই হবেন মালিক।
          </T>
          <Perforation />
        </View>

        <View style={{ padding: space.lg }}>
          <Notice text={err} />
          <Group title="দোকান">
            <View style={{ padding: space.lg, paddingBottom: 4 }}>
              <Field label="দোকানের নাম (বাংলা)" value={f.shopNameBn} onChangeText={set('shopNameBn')} />
              <Field label="দোকানের নাম (ইংরেজি)" value={f.shopNameEn} onChangeText={set('shopNameEn')} />
              <Field label="ঠিকানা" value={f.address} onChangeText={set('address')} placeholder="বাজার, এলাকা, জেলা" multiline />
              <Field label="মোবাইল" value={f.phone} onChangeText={set('phone')} keyboardType="phone-pad" placeholder="01XXXXXXXXX" icon="call-outline" />
            </View>
          </Group>
          <Group title="মালিক">
            <View style={{ padding: space.lg, paddingBottom: 4 }}>
              <Field label="আপনার নাম" value={f.ownerName} onChangeText={set('ownerName')} icon="person-outline" />
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <Field style={{ flex: 1 }} label="পিন" value={f.ownerPin} onChangeText={set('ownerPin')}
                  keyboardType="number-pad" secureTextEntry maxLength={6} placeholder="৪–৬ সংখ্যা" />
                <Field style={{ flex: 1 }} label="পিন আবার" value={f.pin2} onChangeText={set('pin2')}
                  keyboardType="number-pad" secureTextEntry maxLength={6} />
              </View>
            </View>
          </Group>
          <Group title="এই ফোন">
            <View style={{ padding: space.lg, paddingBottom: 4 }}>
              <Field label="ফোনের কোড" value={f.devicePrefix} onChangeText={set('devicePrefix')} maxLength={1}
                autoCapitalize="characters"
                hint="প্রতিটি ফোনের আলাদা অক্ষর (A, B, C)। এই ফোনের মেমো নম্বর হবে A-000001, A-000002…" />
            </View>
          </Group>
          <Button label="দোকান চালু করুন" size="lg" icon="checkmark" onPress={submit} busy={busy} />
          <T v="caption" c={color.muted} style={{ textAlign: 'center', marginTop: space.md }}>
            সব হিসাব এই ফোনেই থাকে। ইন্টারনেট লাগে না।
          </T>
        </View>
      </ScrollView>
    </View>
  );
}
