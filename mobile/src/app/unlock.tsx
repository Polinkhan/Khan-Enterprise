import { useState } from 'react';
import { Redirect, router } from 'expo-router';
import { View } from 'react-native';
import { ApiError, isAuthError, isNetworkError } from '@/api/http';
import { useSession } from '@/auth/session';
import { PIN_LENGTH } from '@/domain/phone';
import { ROLE_LABEL } from '@/domain/permissions';
import { useI18n } from '@/i18n';
import { AuthShell } from '@/ui/AuthShell';
import { Avatar, Notice, PinPad, Pill, T, color, space } from '@/ui/kit';

/** Day-to-day entry: the signed-in user only types their 5-digit PIN, checked by the server. */
export default function Unlock() {
  const { user, unlock, signOut, setPinLock } = useSession();
  const { t, lang, digits, err: localErr } = useI18n();
  const [pin, setPin] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!user) return <Redirect href="/login" />;

  async function check(value: string) {
    if (busy || value.length !== PIN_LENGTH) return;
    setBusy(true);
    setErr(null);
    try {
      await unlock(value);
      if (router.canDismiss()) router.dismissAll();
      router.replace('/home');
    } catch (e) {
      if (isAuthError(e)) { router.replace('/login'); return; }
      // The PIN was reset by the owner: there is nothing to check, so the lock turns off.
      if (e instanceof ApiError && e.code === 'no_pin') {
        await setPinLock(false);
        if (router.canDismiss()) router.dismissAll();
        router.replace('/home');
        return;
      }
      if (e instanceof ApiError && e.code === 'wrong_pin') setErr(t('login.wrong', { n: digits(e.attemptsLeft ?? 0) }));
      else setErr(isNetworkError(e) ? t('login.errServer') : localErr(e));
    } finally {
      setPin('');
      setBusy(false);
    }
  }

  async function leave() {
    await signOut();
    router.replace('/login');
  }

  return (
    <AuthShell icon="lock-closed" title={t('unlock.title', { name: user.name.split(' ')[0] })} sub={t('unlock.sub')}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, marginBottom: space.xl }}>
        <Avatar name={user.name} />
        <View style={{ flex: 1 }}>
          <T v="title">{user.name}</T>
          {user.phone ? <T v="caption" c={color.muted}>{digits(user.phone)}</T> : null}
        </View>
        <Pill label={ROLE_LABEL[user.role][lang]} tone={user.role === 'owner' ? color.brass : color.cobalt} />
      </View>
      <Notice text={err} />
      <PinPad value={pin} onChange={(v) => { setPin(v); setErr(null); }} onComplete={check} error={!!err && !pin} disabled={busy} />
      <T v="caption" c={color.muted} style={{ marginTop: space.xl }}>{t('unlock.forgot')}</T>
      <T v="label" c={color.cobalt} style={{ textAlign: 'center', marginTop: space.xl }} onPress={leave}>{t('unlock.signOut')}</T>
    </AuthShell>
  );
}
