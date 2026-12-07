import { useCallback, useState } from 'react';
import { Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useSession, hashPin } from '@/auth/session';
import { listUsers, verifyPin, type UserRow } from '@/db/repo';
import { ROLE_LABEL } from '@/domain/permissions';
import { Button, Card, ErrorText, Field, Screen, Title, C, s } from '@/ui/kit';

export default function Login() {
  const { db, shop, signIn } = useSession();
  const [users, setUsers] = useState<UserRow[]>([]);
  const [picked, setPicked] = useState<UserRow | null>(null);
  const [pin, setPin] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useFocusEffect(useCallback(() => {
    listUsers(db).then((u) => setUsers(u.filter((x) => x.active)));
  }, [db]));

  async function submit() {
    if (!picked) return;
    setBusy(true);
    setErr(null);
    const r = await verifyPin(db, picked.id, pin, hashPin);
    setBusy(false);
    setPin('');
    if (r.ok) {
      signIn(r.user);
      router.replace('/home');
    } else if (r.reason === 'locked') {
      const mins = Math.ceil(((r.lockedUntil ?? Date.now()) - Date.now()) / 60_000);
      setErr(`অনেকবার ভুল পিন। ${mins} মিনিট পরে চেষ্টা করুন / Too many wrong PINs. Try again in ${mins} min.`);
    } else if (r.reason === 'wrong_pin') {
      setErr(`ভুল পিন — আর ${r.attemptsLeft} বার চেষ্টা করা যাবে / Wrong PIN, ${r.attemptsLeft} tries left`);
    } else {
      setErr('এই অ্যাকাউন্ট বন্ধ / Account is inactive');
    }
  }

  return (
    <Screen>
      <Title bn={shop?.nameBn ?? ''} en={shop?.nameEn} />
      <Text style={[s.label, { marginBottom: 8 }]}>কে ব্যবহার করছেন? <Text style={s.labelEn}>Who is using the app?</Text></Text>
      {users.map((u) => (
        <Card key={u.id} onPress={() => { setPicked(u); setErr(null); setPin(''); }}
          style={picked?.id === u.id ? { borderColor: C.brand, borderWidth: 2 } : undefined}>
          <View style={s.row}>
            <Text style={s.strong}>{u.name}</Text>
            <Text style={s.muted}>{ROLE_LABEL[u.role].bn} · {ROLE_LABEL[u.role].en}</Text>
          </View>
        </Card>
      ))}
      {picked ? (
        <View style={{ marginTop: 8 }}>
          <ErrorText msg={err} />
          <Field bn="পিন" en="PIN" value={pin} onChangeText={setPin} keyboardType="number-pad" secureTextEntry
            maxLength={6} autoFocus onSubmitEditing={submit} />
          <Button label="প্রবেশ করুন" onPress={submit} busy={busy} disabled={pin.length < 4} />
        </View>
      ) : null}
    </Screen>
  );
}
