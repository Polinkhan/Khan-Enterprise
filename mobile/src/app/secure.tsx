import { useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import Constants from 'expo-constants';
import { changeCredentials, completeFirstSignIn } from '@/api/auth';
import { isNetworkError } from '@/api/http';
import { deviceToken, useSession } from '@/auth/session';
import { useFinishSignIn } from '@/auth/useFinishSignIn';
import { API_URL } from '@/config';
import { isValidPin, PIN_LENGTH } from '@/domain/phone';
import { useI18n } from '@/i18n';
import { AuthShell } from '@/ui/AuthShell';
import { Button, Field, Notice, PinBoxes, T, color, space, useToast } from '@/ui/kit';

const MIN_PASSWORD = 6;
const easyPin = (p: string) => p === '00000' || p === '12345' || /^(\d)\1{4}$/.test(p);

/**
 * Set a new password and PIN.
 * - First sign-in (route has `token`): required before the account can do anything; then signs in.
 * - Later, from the More menu: needs the current password.
 */
export default function Secure() {
  const params = useLocalSearchParams<{ token?: string; name?: string; phone?: string }>();
  const firstTime = !!params.token;
  const toast = useToast();
  const { t, err: localErr } = useI18n();
  const { apiToken } = useSession();
  const finish = useFinishSignIn();
  const [current, setCurrent] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [pin, setPin] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save() {
    setErr(null);
    if (!firstTime && !current) return setErr(t('secure.errCurrent'));
    if (pw.length < MIN_PASSWORD) return setErr(t('secure.errPassword'));
    if (pw !== pw2) return setErr(t('secure.errPasswordMatch'));
    if (!isValidPin(pin)) return setErr(t('setup.errPin'));
    if (easyPin(pin)) return setErr(t('secure.errEasyPin'));
    setBusy(true);
    try {
      if (firstTime) {
        const r = await completeFirstSignIn(API_URL, await deviceToken(), {
          changeToken: params.token!, password: pw, pin, deviceName: Constants.deviceName ?? 'Phone',
        });
        await finish(r, params.phone ?? '');
      } else {
        await changeCredentials(API_URL, apiToken ?? '', { currentPassword: current, password: pw, pin });
        toast(t('secure.saved'));
        router.back();
      }
    } catch (e) {
      setErr(isNetworkError(e) ? t('login.errServer') : localErr(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell icon="shield-checkmark" title={firstTime ? t('secure.title') : t('secure.changeTitle')}
      sub={firstTime ? t('secure.sub') : t('secure.changeSub')}>
      {params.name ? <T v="title" style={{ marginBottom: space.lg }}>{params.name}</T> : null}
      <Notice text={err} />
      {!firstTime ? (
        <Field label={t('secure.current')} value={current} onChangeText={setCurrent} secureTextEntry autoCapitalize="none"
          autoCorrect={false} icon="key-outline" textContentType="password" />
      ) : null}
      <Field label={t('secure.newPassword')} value={pw} onChangeText={setPw} secureTextEntry autoCapitalize="none"
        autoCorrect={false} icon="lock-closed-outline" textContentType="newPassword" autoComplete="new-password" />
      <Field label={t('secure.confirmPassword')} value={pw2} onChangeText={setPw2} secureTextEntry autoCapitalize="none"
        autoCorrect={false} icon="lock-closed-outline" textContentType="newPassword" />
      <T v="label" c={color.inkSoft} style={{ marginBottom: 6, marginTop: space.sm }}>{t('secure.newPin')}</T>
      <PinBoxes value={pin} onChange={setPin} length={PIN_LENGTH} reveal />
      <T v="caption" c={color.muted} style={{ marginTop: 6 }}>{t('secure.pinHint')}</T>
      <View style={{ height: space.xl }} />
      <Button label={t('secure.save')} icon="checkmark" size="lg" onPress={save} busy={busy} />
    </AuthShell>
  );
}
