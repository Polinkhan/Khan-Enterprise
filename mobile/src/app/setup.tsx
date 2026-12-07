import { useState } from 'react';
import { Text } from 'react-native';
import { router } from 'expo-router';
import { useSession, newId, hashPin, newSalt } from '@/auth/session';
import { runFirstSetup } from '@/db/repo';
import { Button, ErrorText, Field, Screen, Title, errMsg, s } from '@/ui/kit';

export default function Setup() {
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
    if (!f.ownerName.trim()) return setErr('মালিকের নাম দিন / Enter owner name');
    if (!/^\d{4,6}$/.test(f.ownerPin)) return setErr('পিন ৪–৬ সংখ্যার হতে হবে / PIN must be 4–6 digits');
    if (f.ownerPin !== f.pin2) return setErr('দুইটি পিন মিলছে না / PINs do not match');
    if (!/^[A-Za-z]$/.test(f.devicePrefix)) return setErr('ডিভাইস কোড একটি ইংরেজি অক্ষর / Device code is one letter');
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
    <Screen>
      <Title bn="প্রথমবার সেটআপ" en="First-time setup. The person setting this up becomes the Owner." />
      <ErrorText msg={err} />
      <Field bn="দোকানের নাম (বাংলা)" en="Shop name, Bangla" value={f.shopNameBn} onChangeText={set('shopNameBn')} />
      <Field bn="দোকানের নাম (ইংরেজি)" en="Shop name, English" value={f.shopNameEn} onChangeText={set('shopNameEn')} />
      <Field bn="ঠিকানা" en="Address" value={f.address} onChangeText={set('address')} multiline />
      <Field bn="মোবাইল" en="Phone" value={f.phone} onChangeText={set('phone')} keyboardType="phone-pad" />
      <Field bn="মালিকের নাম" en="Owner name" value={f.ownerName} onChangeText={set('ownerName')} />
      <Field bn="মালিকের পিন" en="Owner PIN (4–6 digits)" value={f.ownerPin} onChangeText={set('ownerPin')}
        keyboardType="number-pad" secureTextEntry maxLength={6} />
      <Field bn="পিন আবার দিন" en="Confirm PIN" value={f.pin2} onChangeText={set('pin2')}
        keyboardType="number-pad" secureTextEntry maxLength={6} />
      <Field bn="ডিভাইস কোড" en="Device letter" value={f.devicePrefix} onChangeText={set('devicePrefix')} maxLength={1}
        autoCapitalize="characters"
        hint="প্রতিটি ফোনের আলাদা অক্ষর (A, B, C…) — মেমো নম্বর A-000123 এভাবে হবে / Each phone gets its own letter so memo numbers never clash." />
      <Button label="সেটআপ সম্পন্ন করুন" onPress={submit} busy={busy} />
      <Text style={[s.muted, { marginTop: 12 }]}>
        সব তথ্য এই ফোনেই থাকে। ক্লাউড সিঙ্ক পরের ধাপে যুক্ত হবে। / All data stays on this phone for now.
      </Text>
    </Screen>
  );
}
