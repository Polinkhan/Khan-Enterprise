import { useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import Constants from 'expo-constants';
import { changePassword, completeFirstSignIn } from '@/api/auth';
import { isNetworkError } from '@/api/http';
import { deviceToken, useSession } from '@/auth/session';
import { useFinishSignIn } from '@/auth/useFinishSignIn';
import { API_URL } from '@/config';
import { useI18n } from '@/i18n';
import { AuthShell } from '@/ui/AuthShell';
import { Button, Field, Notice, T, space, useToast } from '@/ui/kit';

const MIN_PASSWORD = 6;

/**
 * Set a new password. (The PIN is separate and optional: Security → PIN lock.)
 * - First sign-in (route has `token`): required before the account can do anything; then signs in.
 * - Later, from Security: needs the current password.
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
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save() {
    setErr(null);
    if (!firstTime && !current) return setErr(t('secure.errCurrent'));
    if (pw.length < MIN_PASSWORD) return setErr(t('secure.errPassword'));
    if (pw !== pw2) return setErr(t('secure.errPasswordMatch'));
    setBusy(true);
    try {
      if (firstTime) {
        const r = await completeFirstSignIn(API_URL, await deviceToken(), {
          changeToken: params.token!, password: pw, deviceName: Constants.deviceName ?? 'Phone',
        });
        await finish(r, params.phone ?? '');
      } else {
        await changePassword(API_URL, apiToken ?? '', { currentPassword: current, password: pw });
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
      <View style={{ height: space.lg }} />
      <Button label={t('secure.save')} icon="checkmark" size="lg" onPress={save} busy={busy} />
    </AuthShell>
  );
}
