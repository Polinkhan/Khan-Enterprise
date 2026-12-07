import { useCallback, useState } from 'react';
import { Switch, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useSession, hashPin, newSalt } from '@/auth/session';
import { createUser, listUsers, setUserActive, type UserRow } from '@/db/repo';
import { MVP_ROLES, ROLE_LABEL, type Role } from '@/domain/permissions';
import {
  Avatar, Button, Field, Group, NoAccess, Notice, Pill, Row, Screen, Segmented, Sheet, T, color, errMsg, space, useToast,
} from '@/ui/kit';

const ROLE_NOTE: Partial<Record<Role, string>> = {
  manager: 'বিক্রি, দাম পরিবর্তন, স্টক, সব কাস্টমারের বাকি ও লাভ দেখতে পারেন। আজকের মেমো বাতিল করতে পারেন।',
  salesman: 'শুধু মেমো করতে ও কাস্টমার যোগ করতে পারেন। ক্রয়মূল্য, লাভ বা অন্যের কাস্টমার দেখতে পারেন না। ছাড় সর্বোচ্চ ৩%।',
};

export default function Users() {
  const toast = useToast();
  const { db, ctx, user, can } = useSession();
  const [users, setUsers] = useState<UserRow[]>([]);
  const [adding, setAdding] = useState(false);
  const [f, setF] = useState({ name: '', phone: '', pin: '' });
  const [role, setRole] = useState<Role>('salesman');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => { listUsers(db).then(setUsers); }, [db]);
  useFocusEffect(load);
  if (!can('user.manage') || !ctx) return <NoAccess />;

  async function add() {
    setErr(null);
    if (!f.name.trim()) return setErr('নাম দিন।');
    if (!/^\d{4,6}$/.test(f.pin)) return setErr('পিন ৪ থেকে ৬ সংখ্যার হতে হবে।');
    setBusy(true);
    try {
      await createUser(db, ctx!, { ...f, role }, hashPin, newSalt());
      toast(`${f.name.trim()} যোগ হয়েছেন`);
      setF({ name: '', phone: '', pin: '' });
      setAdding(false);
      load();
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen footer={<Button label="নতুন স্টাফ" icon="person-add" onPress={() => setAdding(true)} />}>
      <Group title="যারা অ্যাপ ব্যবহার করেন">
        {users.map((u, i) => (
          <Row key={u.id} title={u.name} last={i === users.length - 1}
            subtitle={u.phone ?? undefined}
            titleColor={u.active ? undefined : color.faint}
            left={<Avatar name={u.name} />}
            right={
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Pill label={ROLE_LABEL[u.role].bn} tone={u.role === 'owner' ? color.brass : color.cobalt} />
                {u.role !== 'owner' && u.id !== user?.id ? (
                  <Switch value={!!u.active} trackColor={{ true: color.cobalt, false: color.lineStrong }} thumbColor="#fff"
                    onValueChange={(v) => setUserActive(db, ctx!, u.id, v).then(() => {
                      toast(v ? `${u.name} চালু` : `${u.name} বন্ধ`, 'info');
                      load();
                    })} />
                ) : null}
              </View>
            } />
        ))}
      </Group>
      <T v="caption" c={color.muted} style={{ paddingHorizontal: 4 }}>
        ৫ বার ভুল পিন দিলে অ্যাকাউন্ট কিছুক্ষণ লক থাকে। অ্যাপ ৩ মিনিট বন্ধ থাকলে আবার পিন চায়। বন্ধ করা স্টাফ লগইন করতে পারেন না, তবে তাঁর আগের কাজ খাতায় থাকে।
      </T>

      <Sheet visible={adding} onClose={() => setAdding(false)} title="নতুন স্টাফ">
        <Notice text={err} />
        <Segmented value={role} onChange={setRole}
          options={MVP_ROLES.filter((r) => r !== 'owner').map((r) => ({ value: r, label: ROLE_LABEL[r].bn }))} />
        <T v="caption" c={color.muted} style={{ marginBottom: space.lg }}>{ROLE_NOTE[role]}</T>
        <Field label="নাম" value={f.name} onChangeText={(v) => setF({ ...f, name: v })} icon="person-outline" />
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Field style={{ flex: 1 }} label="মোবাইল" value={f.phone} onChangeText={(v) => setF({ ...f, phone: v })} keyboardType="phone-pad" />
          <Field style={{ flex: 1 }} label="পিন" value={f.pin} onChangeText={(v) => setF({ ...f, pin: v })}
            keyboardType="number-pad" secureTextEntry maxLength={6} placeholder="৪–৬ সংখ্যা" />
        </View>
        <Button label="যোগ করুন" icon="checkmark" onPress={add} busy={busy} />
      </Sheet>
    </Screen>
  );
}
