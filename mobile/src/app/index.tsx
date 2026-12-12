import { useEffect, useState } from 'react';
import { Redirect } from 'expo-router';
import { ActivityIndicator, View } from 'react-native';
import { useSession } from '@/auth/session';
import { useI18n } from '@/i18n';
import { Button, T, color, space } from '@/ui/kit';

/**
 * Where the app starts. Not signed in: mobile number + password. PIN lock on: the PIN.
 * Otherwise Home, but only once the shop's details are loaded (Home needs them); a phone that opens
 * straight in, without the PIN screen, loads them here.
 */
export default function Index() {
  const { ready, user, locked, shop, reloadShop } = useSession();
  const { t } = useI18n();
  const [failed, setFailed] = useState(false);
  const needShop = ready && !!user && !locked && !shop;

  useEffect(() => {
    if (needShop) reloadShop().catch(() => setFailed(true));
  }, [needShop, reloadShop]);

  if (ready && !user) return <Redirect href="/login" />;
  if (ready && user && locked) return <Redirect href="/unlock" />;
  if (ready && shop) return <Redirect href="/home" />;
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: color.glaze, padding: space.xl }}>
      {failed ? (
        <>
          <T v="body" c={color.muted} style={{ textAlign: 'center', marginBottom: space.lg }}>{t('login.errServer')}</T>
          <Button label={t('index.retry')} icon="refresh" kind="secondary"
            onPress={() => { setFailed(false); reloadShop().catch(() => setFailed(true)); }} />
        </>
      ) : <ActivityIndicator color={color.cobalt} size="large" />}
    </View>
  );
}
