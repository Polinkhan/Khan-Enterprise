import type { ReactNode } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Perforation, T, color, space, type IconName } from './kit';

/** Shared frame for sign-in, unlock and password screens: a cobalt memo-head, then the form. */
export function AuthShell({ icon, title, sub, children }: { icon: IconName; title: string; sub?: string; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, backgroundColor: color.glaze }}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: insets.bottom + 32 }}>
        <View style={{ backgroundColor: color.cobalt, paddingTop: insets.top + 28, paddingHorizontal: space.xl }}>
          <View style={{ width: 52, height: 52, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.14)', alignItems: 'center', justifyContent: 'center', marginBottom: 14 }}>
            <Ionicons name={icon} size={26} color="#fff" />
          </View>
          <T v="display" c="#fff">{title}</T>
          {sub ? <T v="body" c="#C9D8EE" style={{ marginTop: 4 }}>{sub}</T> : null}
          <View style={{ height: space.xl }} />
          <Perforation />
        </View>
        <View style={{ padding: space.xl }}>{children}</View>
      </ScrollView>
    </View>
  );
}
