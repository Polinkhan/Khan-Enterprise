import { useEffect } from 'react';
import { router, Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { View } from 'react-native';
import {
  useFonts as useInter, Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold,
} from '@expo-google-fonts/inter';
import {
  useFonts as useHind, HindSiliguri_400Regular, HindSiliguri_500Medium, HindSiliguri_600SemiBold, HindSiliguri_700Bold,
} from '@expo-google-fonts/hind-siliguri';
import { SessionProvider, useSession } from '@/auth/session';
import { useI18n } from '@/i18n';
import { ToastProvider } from '@/ui/kit';
import { OfflineBar } from '@/ui/OfflineBar';
import { color, fontFor } from '@/ui/theme';

function AppStack() {
  const { t, lang } = useI18n();
  const { user, locked } = useSession();
  // Locked while signed in (idle, or "Lock"): close whatever was open and ask for the PIN.
  useEffect(() => {
    if (!user || !locked) return;
    if (router.canDismiss()) router.dismissAll();
    router.replace('/unlock');
  }, [user, locked]);
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: color.glaze },
        headerShadowVisible: false,
        headerTintColor: color.ink,
        headerTitleStyle: { fontFamily: fontFor(lang, 'semibold'), fontSize: 17 },
        contentStyle: { backgroundColor: color.glaze },
        animation: 'fade',
      }}
    >
      <Stack.Screen name="index" options={{ headerShown: false }} />
      <Stack.Screen name="login" options={{ headerShown: false }} />
      <Stack.Screen name="unlock" options={{ headerShown: false, gestureEnabled: false }} />
      <Stack.Screen name="secure" options={{ headerShown: false }} />
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="products/new" options={{ title: t('stock.newItem') }} />
      <Stack.Screen name="products/[id]" options={{ title: '' }} />
      <Stack.Screen name="customers/new" options={{ title: t('home.quick.newCustomer') }} />
      <Stack.Screen name="customers/[id]" options={{ title: '' }} />
      <Stack.Screen name="sales/new" options={{ title: t('tab.newMemo') }} />
      <Stack.Screen name="sales/[id]" options={{ title: '' }} />
      <Stack.Screen name="users" options={{ title: t('users.title') }} />
      <Stack.Screen name="settings" options={{ title: t('settings.title') }} />
      <Stack.Screen name="security" options={{ title: t('sec.title') }} />
      <Stack.Screen name="pin" options={{ title: t('sec.pinLock') }} />
      <Stack.Screen name="categories" options={{ title: t('cat.title') }} />
      <Stack.Screen name="brands" options={{ title: t('brand.title') }} />
      <Stack.Screen name="units" options={{ title: t('unit.title') }} />
    </Stack>
  );
}

export default function RootLayout() {
  const [interLoaded] = useInter({ Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold });
  const [hindLoaded] = useHind({
    HindSiliguri_400Regular, HindSiliguri_500Medium, HindSiliguri_600SemiBold, HindSiliguri_700Bold,
  });
  if (!interLoaded || !hindLoaded) return <View style={{ flex: 1, backgroundColor: color.glaze }} />;

  return (
    <SessionProvider>
      <ToastProvider>
        <StatusBar style="dark" />
        <AppStack />
        <OfflineBar />
      </ToastProvider>
    </SessionProvider>
  );
}
