import { useEffect, useState } from 'react';
import { router } from 'expo-router';
import Constants from 'expo-constants';
import { login } from '@/api/auth';
import { isNetworkError } from '@/api/http';
import { deviceToken, lastPhone, useSession } from '@/auth/session';
import { useFinishSignIn } from '@/auth/useFinishSignIn';
import { API_URL } from '@/config';
import { normalizeBdPhone } from '@/domain/phone';
import { useI18n } from '@/i18n';
import { AuthShell } from '@/ui/AuthShell';
import { Button, Field, Notice, T, color, space } from '@/ui/kit';

/**
 * Sign in with mobile number and password. The server finds the user and their role.
 * A brand-new account (password 00000) goes on to set its own password and PIN.
 * After this the phone only asks for the PIN, until the user signs out.
 */
export default function Login() {
  const { shop } = useSession();
  const { t, lang, err: localErr } = useI18n();
  const finish = useFinishSignIn();
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    lastPhone().then((p) => { if (p) setPhone(p); });
  }, []);

  const shopName = shop ? (lang === 'bn' ? shop.nameBn : shop.nameEn || shop.nameBn) : 'Khan Enterprise';

  async function submit() {
    setErr(null);
    if (!normalizeBdPhone(phone)) return setErr(t('login.errPhone'));
    if (!password) return;
    setBusy(true);
    try {
      const r = await login(API_URL, await deviceToken(), { phone, password, deviceName: Constants.deviceName ?? 'Phone' });
      if ('mustChange' in r) {
        router.push({ pathname: '/secure', params: { token: r.changeToken, name: r.user.name, phone } });
      } else {
        await finish(r, phone);
      }
    } catch (e) {
      setErr(isNetworkError(e) ? t('login.errServer') : localErr(e));
    } finally {
      setPassword('');
      setBusy(false);
    }
  }

  return (
    <AuthShell icon="construct" title={shopName} sub={t('login.sub')}>
      <T v="title" style={{ marginBottom: space.lg }}>{t('login.title')}</T>
      <Notice text={err} />
      <Field label={t('login.mobile')} value={phone} onChangeText={setPhone} placeholder="01XXXXXXXXX"
        keyboardType="phone-pad" icon="call-outline" autoComplete="tel" textContentType="telephoneNumber" />
      <Field label={t('login.password')} value={password} onChangeText={(v) => { setPassword(v); setErr(null); }}
        secureTextEntry autoCapitalize="none" autoCorrect={false} icon="key-outline" autoComplete="current-password"
        textContentType="password" returnKeyType="go" onSubmitEditing={submit} />
      <Button label={busy ? t('login.signingIn') : t('login.enter')} icon="log-in-outline" size="lg" style={{ marginTop: space.md }}
        onPress={submit} busy={busy} disabled={!password || !phone.trim()} />
      <T v="caption" c={color.muted} style={{ textAlign: 'center', marginTop: space.xl }}>{t('login.noAccount')}</T>
    </AuthShell>
  );
}
