// Choosing or changing the PIN, one step at a time on the round number pad.
// - mode=enable: turning the PIN lock on. No PIN yet → choose + confirm. Has one → enter it.
// - mode=change: current PIN → new PIN → confirm.
// New PINs are shown as digits while typed (so typos are visible); existing ones only as dots.
import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { pinStatus, setPin, unlock } from '@/api/auth';
import { ApiError, isNetworkError } from '@/api/http';
import { useSession } from '@/auth/session';
import { API_URL } from '@/config';
import { PIN_LENGTH } from '@/domain/phone';
import { useI18n, type StringKey } from '@/i18n';
import { Notice, PinPad, Screen, T, color, space, useToast } from '@/ui/kit';

type Step = 'loading' | 'verify' | 'current' | 'new' | 'confirm';
const TEXT: Record<Exclude<Step, 'loading'>, [StringKey, StringKey]> = {
  verify: ['pin.verifyTitle', 'pin.verifySub'],
  current: ['pin.currentTitle', 'pin.currentSub'],
  new: ['pin.setTitle', 'pin.setSub'],
  confirm: ['pin.confirmTitle', 'pin.confirmSub'],
};
const easyPin = (p: string) => p === '00000' || p === '12345' || /^(\d)\1{4}$/.test(p);

export default function PinScreen() {
  const { mode } = useLocalSearchParams<{ mode?: 'enable' | 'change' }>();
  const toast = useToast();
  const { t, digits, err: localErr } = useI18n();
  const { apiToken, setPinLock } = useSession();
  const [step, setStep] = useState<Step>(mode === 'change' ? 'current' : 'loading');
  const [value, setValue] = useState('');
  const [current, setCurrent] = useState('');
  const [first, setFirst] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const token = apiToken ?? '';

  useEffect(() => {
    if (mode === 'change') return;
    pinStatus(API_URL, token).then((r) => setStep(r.hasPin ? 'verify' : 'new')).catch((e) => setErr(localErr(e)));
  }, [mode, token, localErr]);

  const fail = (msg: string) => { setErr(msg); setValue(''); };
  const message = (e: unknown) => (isNetworkError(e) ? t('login.errServer') : localErr(e));

  async function done(msg: string) {
    if (mode !== 'change') await setPinLock(true);
    toast(msg);
    router.back();
  }

  async function complete(v: string) {
    if (busy) return;
    setErr(null);
    if (step === 'current') { setCurrent(v); setValue(''); setStep('new'); return; }
    if (step === 'new') {
      if (easyPin(v)) return fail(t('secure.errEasyPin'));
      setFirst(v); setValue(''); setStep('confirm'); return;
    }
    setBusy(true);
    try {
      if (step === 'verify') {
        await unlock(API_URL, token, v);
        await done(t('sec.on'));
      } else if (step === 'confirm') {
        if (v !== first) { setFirst(''); setStep('new'); fail(t('pin.mismatch')); return; }
        await setPin(API_URL, token, { pin: v, currentPin: mode === 'change' ? current : undefined });
        await done(mode === 'change' ? t('pin.changed') : t('sec.on'));
      }
    } catch (e) {
      if (e instanceof ApiError && e.code === 'wrong_pin') {
        // A wrong current PIN while changing: start over from the current-PIN step.
        if (mode === 'change') { setCurrent(''); setFirst(''); setStep('current'); }
        fail(e.attemptsLeft != null ? t('login.wrong', { n: digits(e.attemptsLeft) }) : t('pin.wrongCurrent'));
      } else {
        fail(message(e));
      }
    } finally {
      setBusy(false);
    }
  }

  if (step === 'loading') {
    return <Screen><Notice text={err} />{err ? null : <ActivityIndicator color={color.cobalt} style={{ marginTop: 40 }} />}</Screen>;
  }
  const [title, sub] = TEXT[step];
  const reveal = step === 'new' || step === 'confirm';
  return (
    <Screen>
      <View style={{ alignItems: 'center', paddingTop: space.lg }}>
        <T v="title" style={{ textAlign: 'center' }}>{t(title)}</T>
        <T v="body" c={color.muted} style={{ textAlign: 'center', marginTop: 6, marginBottom: space.xl, maxWidth: 300 }}>{t(sub)}</T>
      </View>
      <Notice text={err} />
      <PinPad key={step} value={value} length={PIN_LENGTH} reveal={reveal} disabled={busy} error={!!err && !value}
        onChange={(v) => { setValue(v); if (v) setErr(null); }} onComplete={complete} />
    </Screen>
  );
}
