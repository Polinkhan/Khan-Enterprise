import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SQLiteProvider } from 'expo-sqlite';
import { migrateDbIfNeeded } from '@/db/schema';
import { SessionProvider } from '@/auth/session';
import { C } from '@/ui/kit';

export default function RootLayout() {
  return (
    <SQLiteProvider databaseName="khan-shop.db" onInit={migrateDbIfNeeded}>
      <SessionProvider>
        <StatusBar style="light" />
        <Stack
          screenOptions={{
            headerStyle: { backgroundColor: C.brand },
            headerTintColor: '#fff',
            headerTitleStyle: { fontWeight: '700' },
            contentStyle: { backgroundColor: C.bg },
          }}
        >
          <Stack.Screen name="index" options={{ headerShown: false }} />
          <Stack.Screen name="setup" options={{ title: 'দোকান সেটআপ' }} />
          <Stack.Screen name="login" options={{ title: 'লগইন', headerBackVisible: false }} />
          <Stack.Screen name="home" options={{ title: 'খান এন্টারপ্রাইজ', headerBackVisible: false }} />
          <Stack.Screen name="products/index" options={{ title: 'পণ্য ও স্টক' }} />
          <Stack.Screen name="products/new" options={{ title: 'নতুন পণ্য' }} />
          <Stack.Screen name="products/[id]" options={{ title: 'পণ্যের বিবরণ' }} />
          <Stack.Screen name="customers/index" options={{ title: 'কাস্টমার ও বাকি' }} />
          <Stack.Screen name="customers/new" options={{ title: 'নতুন কাস্টমার' }} />
          <Stack.Screen name="customers/[id]" options={{ title: 'কাস্টমার খাতা' }} />
          <Stack.Screen name="users" options={{ title: 'স্টাফ ও রোল' }} />
          <Stack.Screen name="sales/index" options={{ title: 'বিক্রির মেমো' }} />
          <Stack.Screen name="sales/new" options={{ title: 'নতুন মেমো' }} />
          <Stack.Screen name="sales/[id]" options={{ title: 'মেমো' }} />
          <Stack.Screen name="settings" options={{ title: 'দোকান ও মেমো সেটিংস' }} />
        </Stack>
      </SessionProvider>
    </SQLiteProvider>
  );
}
