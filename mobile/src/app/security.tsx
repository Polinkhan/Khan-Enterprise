// Security for the signed-in user on this phone: the PIN lock switch (off by default), changing the
// PIN, and changing the password. Turning the lock on the first time asks them to choose a PIN.
import { useCallback, useState } from 'react';
import { Switch, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { pinStatus } from '@/api/auth';
import { useSession } from '@/auth/session';
import { API_URL } from '@/config';
import { useI18n } from '@/i18n';
import { Group, IconTile, Notice, Row, Screen, T, color, space, useToast } from '@/ui/kit';

export default function SecurityScreen() {
  const toast = useToast();
  const { t, err: localErr } = useI18n();
  const { apiToken, pinLock, setPinLock } = useSession();
  const [hasPin, setHasPin] = useState<boolean | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useFocusEffect(useCallback(() => {
    if (apiToken) pinStatus(API_URL, apiToken).then((r) => setHasPin(r.hasPin)).catch((e) => setErr(localErr(e)));
  }, [apiToken, localErr]));

  async function toggle(on: boolean) {
    setErr(null);
    if (!on) {
      await setPinLock(false);
      toast(t('sec.off'));
      return;
    }
    // Turning on: choose a PIN first (or confirm the one they already have) on the PIN screen.
    router.push({ pathname: '/pin', params: { mode: 'enable' } });
  }

  return (
    <Screen>
      <Notice text={err} />
      <Group>
        <Row title={t('sec.pinLock')} subtitle={t('sec.pinLockSub')} left={<IconTile icon="lock-closed" tone={color.brass} />}
          right={<Switch value={pinLock} onValueChange={toggle} disabled={hasPin === null}
            trackColor={{ true: color.cobalt, false: color.lineStrong }} thumbColor="#fff" />}
          last={!(pinLock && hasPin)} />
        {pinLock && hasPin ? (
          <Row title={t('sec.changePin')} subtitle={t('sec.changePinSub')} left={<IconTile icon="keypad" />} last
            onPress={() => router.push({ pathname: '/pin', params: { mode: 'change' } })} />
        ) : null}
      </Group>
      <T v="caption" c={color.muted} style={{ marginTop: -space.md, marginBottom: space.xl, paddingHorizontal: 4 }}>{t('sec.pinLockHint')}</T>
      <Group>
        <Row title={t('sec.changePassword')} subtitle={t('sec.changePasswordSub')} left={<IconTile icon="key" />} last
          onPress={() => router.push('/secure')} />
      </Group>
      <View />
    </Screen>
  );
}
