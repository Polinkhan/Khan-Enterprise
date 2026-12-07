import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useSession } from '@/auth/session';
import { isAuthError, isNetworkError } from '@/api/http';
import { createUser, listUsers, resetUser, setUserActive } from '@/api/shop';
import type { UserRow } from '@/db/repo';
import { MVP_ROLES, ROLE_LABEL, type Role } from '@/domain/permissions';
import { normalizeBdPhone } from '@/domain/phone';
import { useI18n, type StringKey } from '@/i18n';
import {
  Avatar, Button, Field, Group, IconTile, NoAccess, Notice, Pill, Row, Screen, Segmented, Sheet, T, color, space, useToast,
} from '@/ui/kit';

const ROLE_NOTE: Partial<Record<Role, StringKey>> = { manager: 'users.managerNote', salesman: 'users.salesmanNote' };

/**
 * Owner only. Accounts are made on the server (name, mobile, role) and start with password and PIN 00000;
 * the person must choose their own at first sign-in. Needs internet.
 */
export default function Users() {
  const toast = useToast();
  const { t, lang, digits, err: localErr } = useI18n();
  const { api, user, can } = useSession();
  const [users, setUsers] = useState<UserRow[]>([]);
  const [adding, setAdding] = useState(false);
  const [picked, setPicked] = useState<UserRow | null>(null);
  const [f, setF] = useState({ name: '', phone: '' });
  const [role, setRole] = useState<Role>('salesman');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => { listUsers(api).then(setUsers).catch(() => {}); }, [api]);
  useFocusEffect(load);
  if (!can('user.manage') || !user) return <NoAccess />;

  /** Runs a staff change on the server, then reloads the list. */
  async function run(task: () => Promise<unknown>, ok: string): Promise<boolean> {
    setErr(null);
    setBusy(true);
    try {
      await task();
      load();
      toast(ok);
      return true;
    } catch (e) {
      if (isAuthError(e)) {
        router.replace('/login');
      } else {
        setErr(isNetworkError(e) ? t('users.online') : localErr(e));
      }
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function add() {
    if (!f.name.trim()) return setErr(t('newCust.errName'));
    const phone = normalizeBdPhone(f.phone);
    if (!phone) return setErr(t('login.errPhone'));
    const done = await run(() => createUser(api, { name: f.name.trim(), phone, role }), t('users.added', { name: f.name.trim() }));
    if (done) {
      setF({ name: '', phone: '' });
      setAdding(false);
    }
  }

  async function reset(u: UserRow) {
    if (await run(() => resetUser(api, u.id), t('users.resetDone', { name: u.name }))) setPicked(null);
  }

  async function setActive(u: UserRow, active: boolean) {
    if (await run(() => setUserActive(api, u.id, active), t(active ? 'users.on' : 'users.off', { name: u.name }))) setPicked(null);
  }

  return (
    <Screen footer={<Button label={t('users.new')} icon="person-add" onPress={() => { setErr(null); setAdding(true); }} />}>
      <Group title={t('users.list')}>
        {users.map((u, i) => {
          const editable = u.role !== 'owner' && u.id !== user.id;
          return (
            <Row key={u.id} title={u.name} last={i === users.length - 1}
              subtitle={u.phone ? digits(u.phone) : undefined}
              titleColor={u.active ? undefined : color.faint}
              left={<Avatar name={u.name} />}
              right={
                <View style={{ alignItems: 'flex-end', gap: 4 }}>
                  <Pill label={ROLE_LABEL[u.role][lang]} tone={u.role === 'owner' ? color.brass : color.cobalt} />
                  {!u.active ? <T v="micro" c={color.khata}>{t('users.turnOff')}</T> : null}
                </View>
              }
              onPress={editable ? () => { setErr(null); setPicked(u); } : undefined} />
          );
        })}
      </Group>
      <T v="caption" c={color.muted} style={{ paddingHorizontal: 4 }}>{t('users.footnote')}</T>

      <Sheet visible={adding} onClose={() => setAdding(false)} title={t('users.new')}>
        <Notice text={err} />
        <Segmented value={role} onChange={setRole}
          options={MVP_ROLES.filter((r) => r !== 'owner').map((r) => ({ value: r, label: ROLE_LABEL[r][lang] }))} />
        {ROLE_NOTE[role] ? <T v="caption" c={color.muted} style={{ marginBottom: space.lg }}>{t(ROLE_NOTE[role]!)}</T> : null}
        <Field label={t('common.name')} value={f.name} onChangeText={(v) => setF({ ...f, name: v })} icon="person-outline" />
        <Field label={t('users.mobile')} value={f.phone} onChangeText={(v) => setF({ ...f, phone: v })} keyboardType="phone-pad"
          placeholder="01XXXXXXXXX" icon="call-outline" hint={t('users.addNote')} />
        <Button label={t('common.add')} icon="checkmark" onPress={add} busy={busy} style={{ marginTop: space.sm }} />
      </Sheet>

      <Sheet visible={!!picked} onClose={() => setPicked(null)} title={picked?.name ?? ''}>
        <Notice text={err} />
        {picked ? (
          <Group>
            <Row title={t('users.reset')} subtitle={t('users.resetSub')} left={<IconTile icon="key" tone={color.amber} />}
              onPress={busy ? undefined : () => reset(picked)} />
            <Row title={picked.active ? t('users.turnOff') : t('users.turnOn')} subtitle={t('users.turnOffSub')} last
              left={<IconTile icon={picked.active ? 'person-remove' : 'person-add'} tone={picked.active ? color.khata : color.ledger} />}
              onPress={busy ? undefined : () => setActive(picked, !picked.active)} />
          </Group>
        ) : null}
      </Sheet>
    </Screen>
  );
}
