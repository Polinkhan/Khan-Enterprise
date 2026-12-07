import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SQLiteProvider } from 'expo-sqlite';
import { View } from 'react-native';
import {
  useFonts, HindSiliguri_300Light, HindSiliguri_400Regular, HindSiliguri_500Medium, HindSiliguri_600SemiBold,
  HindSiliguri_700Bold,
} from '@expo-google-fonts/hind-siliguri';
import { migrateDbIfNeeded } from '@/db/schema';
import { SessionProvider } from '@/auth/session';
import { ToastProvider } from '@/ui/kit';
import { color, font } from '@/ui/theme';

export default function RootLayout() {
  const [fontsLoaded] = useFonts({
    HindSiliguri_300Light, HindSiliguri_400Regular, HindSiliguri_500Medium, HindSiliguri_600SemiBold, HindSiliguri_700Bold,
  });
  if (!fontsLoaded) return <View style={{ flex: 1, backgroundColor: color.glaze }} />;

  return (
    <SQLiteProvider databaseName="khan-shop.db" onInit={migrateDbIfNeeded}>
      <SessionProvider>
        <ToastProvider>
          <StatusBar style="dark" />
          <Stack
            screenOptions={{
              headerStyle: { backgroundColor: color.glaze },
              headerShadowVisible: false,
              headerTintColor: color.ink,
              headerTitleStyle: { fontFamily: font.semibold, fontSize: 18 },
              contentStyle: { backgroundColor: color.glaze },
              animation: 'slide_from_right',
            }}
          >
            <Stack.Screen name="index" options={{ headerShown: false, animation: 'fade' }} />
            <Stack.Screen name="setup" options={{ headerShown: false }} />
            <Stack.Screen name="login" options={{ headerShown: false, animation: 'fade' }} />
            <Stack.Screen name="(tabs)" options={{ headerShown: false, animation: 'fade' }} />
            <Stack.Screen name="products/new" options={{ title: 'নতুন পণ্য', animation: 'slide_from_bottom' }} />
            <Stack.Screen name="products/[id]" options={{ title: '' }} />
            <Stack.Screen name="customers/new" options={{ title: 'নতুন কাস্টমার', animation: 'slide_from_bottom' }} />
            <Stack.Screen name="customers/[id]" options={{ title: '' }} />
            <Stack.Screen name="sales/new" options={{ title: 'নতুন মেমো', animation: 'slide_from_bottom' }} />
            <Stack.Screen name="sales/[id]" options={{ title: '' }} />
            <Stack.Screen name="users" options={{ title: 'স্টাফ ও রোল' }} />
            <Stack.Screen name="settings" options={{ title: 'দোকান ও মেমো' }} />
          </Stack>
        </ToastProvider>
      </SessionProvider>
    </SQLiteProvider>
  );
}
