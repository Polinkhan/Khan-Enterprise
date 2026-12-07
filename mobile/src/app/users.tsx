import { useCallback, useState } from 'react';
import { Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useSession, hashPin, newSalt } from '@/auth/session';
import { createUser, listUsers, setUserActive, type UserRow } from '@/db/repo';
import { MVP_ROLES, ROLE_LABEL, type Role } from '@/domain/permissions';
import { Button, Card, Chips, ErrorText, Field, Label, NoAccess, Screen, errMsg, C, s } from '@/ui/kit';

const ROLE_NOTE: Partial<Record<Role, string>> = {
  manager: 'বিক্রি, দাম পরিবর্তন, স্টক, সব বাকি ও রিপোর্ট দেখতে পারে · Can sell, edit prices, stock, see all dues & reports',
  salesman: 'শুধু বিক্রি ও নিজের কাস্টমার; ক্রয়মূল্য/লাভ দেখতে পারে না · Sells, own customers only; cannot see cost or profit',
};

export default function Users() {
  const { db, ctx, user, can } = useSession();
  const [users, setUsers] = useState<UserRow[]>([]);
  const [f, setF] = useState({ name: '', phone: '', pin: '' });
  const [role, setRole] = useState<Role>('salesman');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => { listUsers(db).then(setUsers); }, [db]);
  useFocusEffect(load);
  if (!can('user.manage') || !ctx) return <NoAccess />;

  async function add() {
    setErr(null);
    if (!f.name.trim()) return setErr('নাম দিন / Enter a name');
    if (!/^\d{4,6}$/.test(f.pin)) return setErr('পিন ৪–৬ সংখ্যার / PIN must be 4–6 digits');
    setBusy(true);
    try {
      await createUser(db, ctx!, { ...f, role }, hashPin, newSalt());
      setF({ name: '', phone: '', pin: '' });
      load();
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      {users.map((u) => (
        <Card key={u.id} style={!u.active ? { opacity: 0.5 } : undefined}>
          <View style={s.row}>
            <View>
              <Text style={s.strong}>{u.name}</Text>
              <Text style={s.muted}>{ROLE_LABEL[u.role].bn} · {ROLE_LABEL[u.role].en}{u.active ? '' : ' · বন্ধ'}</Text>
            </View>
            {u.role !== 'owner' && u.id !== user?.id ? (
              <Button kind={u.active ? 'danger' : 'secondary'} label={u.active ? 'বন্ধ' : 'চালু'}
                onPress={() => setUserActive(db, ctx!, u.id, !u.active).then(load)} />
            ) : null}
          </View>
        </Card>
      ))}

      <Card style={{ marginTop: 12 }}>
        <Label bn="নতুন স্টাফ" en="Add staff" />
        <ErrorText msg={err} />
        <Chips value={role} onChange={setRole}
          options={MVP_ROLES.filter((r) => r !== 'owner').map((r) => ({ value: r, label: ROLE_LABEL[r].bn }))} />
        <Text style={[s.muted, { marginBottom: 10 }]}>{ROLE_NOTE[role]}</Text>
        <Field bn="নাম" value={f.name} onChangeText={(v) => setF({ ...f, name: v })} />
        <Field bn="মোবাইল" value={f.phone} onChangeText={(v) => setF({ ...f, phone: v })} keyboardType="phone-pad" />
        <Field bn="পিন" en="4–6 digits; the staff member types this to log in" value={f.pin}
          onChangeText={(v) => setF({ ...f, pin: v })} keyboardType="number-pad" secureTextEntry maxLength={6} />
        <Button label="যোগ করুন · Add" onPress={add} busy={busy} />
      </Card>
      <Text style={[s.muted, { marginTop: 8, color: C.muted }]}>
        ৫ বার ভুল পিন দিলে অ্যাকাউন্ট সাময়িক লক হয়। অ্যাপ ৩ মিনিট বন্ধ থাকলে আবার পিন লাগে।{'\n'}
        5 wrong PINs locks the account for a while. The app asks for a PIN again after 3 minutes in the background.
      </Text>
    </Screen>
  );
}
