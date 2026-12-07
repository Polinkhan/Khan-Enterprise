import type { ReactNode } from 'react';
import {
  ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View,
  type TextInputProps, type ViewStyle,
} from 'react-native';

export const C = {
  bg: '#F5F6F4',
  card: '#FFFFFF',
  ink: '#1B1F1D',
  muted: '#5F6B66',
  line: '#DCE1DE',
  brand: '#0F6E56',      // deep green
  brandSoft: '#E3F1EC',
  due: '#B3261E',        // red for baki
  dueSoft: '#FBE9E7',
  ok: '#1E7B34',
  warn: '#A15C00',
  warnSoft: '#FFF2DD',
};

export function Screen({ children, scroll = true }: { children: ReactNode; scroll?: boolean }) {
  if (!scroll) return <View style={s.screen}>{children}</View>;
  return (
    <ScrollView style={{ backgroundColor: C.bg }} contentContainerStyle={s.screen} keyboardShouldPersistTaps="handled">
      {children}
    </ScrollView>
  );
}

export function Title({ bn, en }: { bn: string; en?: string }) {
  return (
    <View style={{ marginBottom: 12 }}>
      <Text style={s.title}>{bn}</Text>
      {en ? <Text style={s.sub}>{en}</Text> : null}
    </View>
  );
}

export function Label({ bn, en }: { bn: string; en?: string }) {
  return (
    <Text style={s.label}>
      {bn}
      {en ? <Text style={s.labelEn}>  {en}</Text> : null}
    </Text>
  );
}

export function Field({ bn, en, hint, ...props }: { bn: string; en?: string; hint?: string } & TextInputProps) {
  return (
    <View style={{ marginBottom: 12 }}>
      <Label bn={bn} en={en} />
      <TextInput placeholderTextColor="#9AA5A0" style={s.input} {...props} />
      {hint ? <Text style={s.hint}>{hint}</Text> : null}
    </View>
  );
}

export function Button({
  label, onPress, kind = 'primary', disabled, busy, style,
}: {
  label: string; onPress: () => void; kind?: 'primary' | 'secondary' | 'danger'; disabled?: boolean; busy?: boolean;
  style?: ViewStyle;
}) {
  const bg = kind === 'primary' ? C.brand : kind === 'danger' ? C.due : C.card;
  const fg = kind === 'secondary' ? C.brand : '#fff';
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled || busy}
      style={({ pressed }) => [
        s.btn, { backgroundColor: bg, opacity: disabled ? 0.45 : pressed ? 0.85 : 1 },
        kind === 'secondary' && { borderWidth: 1, borderColor: C.brand }, style,
      ]}
    >
      {busy ? <ActivityIndicator color={fg} /> : <Text style={[s.btnText, { color: fg }]}>{label}</Text>}
    </Pressable>
  );
}

export function Card({ children, onPress, style }: { children: ReactNode; onPress?: () => void; style?: ViewStyle }) {
  if (onPress) {
    return (
      <Pressable onPress={onPress} style={({ pressed }) => [s.card, style, pressed && { backgroundColor: '#F0F3F1' }]}>
        {children}
      </Pressable>
    );
  }
  return <View style={[s.card, style]}>{children}</View>;
}

export function Chips<T extends string>({
  options, value, onChange,
}: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  return (
    <View style={s.chips}>
      {options.map((o) => (
        <Pressable
          key={o.value}
          onPress={() => onChange(o.value)}
          style={[s.chip, value === o.value && { backgroundColor: C.brand, borderColor: C.brand }]}
        >
          <Text style={{ color: value === o.value ? '#fff' : C.ink, fontSize: 14 }}>{o.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

export function ErrorText({ msg }: { msg: string | null }) {
  if (!msg) return null;
  return <Text style={s.error}>{msg}</Text>;
}

export function Empty({ text }: { text: string }) {
  return <Text style={{ color: C.muted, textAlign: 'center', marginTop: 32 }}>{text}</Text>;
}

export function NoAccess() {
  return (
    <Screen>
      <Empty text={'এই কাজের অনুমতি আপনার নেই\nYou do not have permission for this'} />
    </Screen>
  );
}

export const s = StyleSheet.create({
  screen: { padding: 16, paddingBottom: 48, backgroundColor: C.bg, flexGrow: 1 },
  title: { fontSize: 22, fontWeight: '700', color: C.ink },
  sub: { fontSize: 13, color: C.muted, marginTop: 2 },
  label: { fontSize: 15, color: C.ink, marginBottom: 6, fontWeight: '600' },
  labelEn: { fontSize: 12, color: C.muted, fontWeight: '400' },
  input: {
    backgroundColor: C.card, borderWidth: 1, borderColor: C.line, borderRadius: 10,
    paddingHorizontal: 12, paddingVertical: 10, fontSize: 17, color: C.ink, minHeight: 48,
  },
  hint: { fontSize: 12, color: C.muted, marginTop: 4 },
  btn: { minHeight: 50, borderRadius: 12, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  btnText: { fontSize: 17, fontWeight: '700' },
  card: {
    backgroundColor: C.card, borderRadius: 12, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: C.line,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  chip: {
    paddingHorizontal: 12, paddingVertical: 8, borderRadius: 20, borderWidth: 1, borderColor: C.line,
    backgroundColor: C.card,
  },
  error: { color: C.due, backgroundColor: C.dueSoft, padding: 10, borderRadius: 8, marginBottom: 12 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  muted: { color: C.muted, fontSize: 13 },
  strong: { fontSize: 17, fontWeight: '700', color: C.ink },
});

export function errMsg(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}
