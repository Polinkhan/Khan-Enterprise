import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import Animated, {
  FadeIn, useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useSession, hashPin } from '@/auth/session';
import { listUsers, verifyPin, type UserRow } from '@/db/repo';
import { toBanglaDigits } from '@/domain/money';
import { ROLE_LABEL } from '@/domain/permissions';
import { Avatar, Perforation, T, Tap, color, radius, space } from '@/ui/kit';

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'del', '0', 'ok'];

function Dot({ filled }: { filled: boolean }) {
  const s = useSharedValue(1);
  useEffect(() => {
    if (filled) s.set(withSequence(withTiming(1.35, { duration: 90 }), withSpring(1, { damping: 12 })));
  }, [filled, s]);
  const a = useAnimatedStyle(() => ({ transform: [{ scale: s.value }] }));
  return (
    <Animated.View style={[{
      width: 16, height: 16, borderRadius: 8, borderWidth: 2, borderColor: color.cobalt,
      backgroundColor: filled ? color.cobalt : 'transparent',
    }, a]} />
  );
}

function minutesUntil(ts: number | undefined): number {
  const now = Date.now();
  return Math.max(1, Math.ceil(((ts ?? now) - now) / 60_000));
}

export default function Login() {
  const insets = useSafeAreaInsets();
  const { db, shop, signIn } = useSession();
  const [users, setUsers] = useState<UserRow[]>([]);
  const [picked, setPicked] = useState<UserRow | null>(null);
  const [pin, setPin] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const shake = useSharedValue(0);
  const shakeStyle = useAnimatedStyle(() => ({ transform: [{ translateX: shake.value }] }));

  useFocusEffect(useCallback(() => {
    listUsers(db).then((u) => {
      const active = u.filter((x) => x.active);
      setUsers(active);
      if (active.length === 1) setPicked(active[0]);
    });
  }, [db]));

  async function check(full: string) {
    if (!picked) return;
    setBusy(true);
    const r = await verifyPin(db, picked.id, full, hashPin);
    setBusy(false);
    if (r.ok) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      signIn(r.user);
      router.replace('/home');
      return;
    }
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
    shake.set(withSequence(
      withTiming(-12, { duration: 50 }), withTiming(12, { duration: 50 }), withTiming(-8, { duration: 50 }),
      withTiming(8, { duration: 50 }), withTiming(0, { duration: 50 }),
    ));
    setPin('');
    if (r.reason === 'locked') {
      const mins = minutesUntil(r.lockedUntil);
      setErr(`অনেকবার ভুল হয়েছে। ${toBanglaDigits(String(mins))} মিনিট পরে আবার চেষ্টা করুন।`);
    } else if (r.reason === 'wrong_pin') {
      setErr(`পিন মেলেনি। আর ${toBanglaDigits(String(r.attemptsLeft ?? 0))} বার চেষ্টা করা যাবে।`);
    } else {
      setErr('এই অ্যাকাউন্ট বন্ধ করা আছে।');
    }
  }

  function press(k: string) {
    if (busy || !picked) return;
    setErr(null);
    if (k === 'del') { setPin((p) => p.slice(0, -1)); return; }
    if (k === 'ok') { if (pin.length >= 4) check(pin); return; }
    if (pin.length >= 6) return;
    Haptics.selectionAsync().catch(() => {});
    setPin(pin + k);
  }

  return (
    <View style={{ flex: 1, backgroundColor: color.glaze }}>
      <View style={{ backgroundColor: color.cobalt, paddingTop: insets.top + 28, paddingHorizontal: space.xl }}>
        <View style={{ width: 52, height: 52, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.14)', alignItems: 'center', justifyContent: 'center', marginBottom: 14 }}>
          <Ionicons name="construct" size={26} color="#fff" />
        </View>
        <T v="display" c="#fff">{shop?.nameBn}</T>
        <T v="body" c="#C9D8EE" style={{ marginBottom: space.xl }}>{shop?.nameEn}</T>
        <Perforation />
      </View>

      <ScrollView contentContainerStyle={{ padding: space.xl, paddingBottom: insets.bottom + 16 }}>
        <T v="label" c={color.muted} style={{ marginBottom: space.md }}>কে ব্যবহার করছেন?</T>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingBottom: 4 }}>
          {users.map((u) => {
            const on = picked?.id === u.id;
            return (
              <Tap key={u.id} haptic onPress={() => { setPicked(u); setPin(''); setErr(null); }} scaleTo={0.94}>
                <Animated.View style={{
                  width: 104, alignItems: 'center', padding: 12, borderRadius: radius.lg, borderWidth: 2,
                  borderColor: on ? color.cobalt : color.line, backgroundColor: on ? color.cobaltSoft : color.surface,
                  transitionProperty: ['borderColor', 'backgroundColor'], transitionDuration: 180,
                }}>
                  <Avatar name={u.name} size={46} />
                  <T v="label" numberOfLines={1} style={{ marginTop: 6 }}>{u.name}</T>
                  <T v="micro" c={color.muted}>{ROLE_LABEL[u.role].bn}</T>
                </Animated.View>
              </Tap>
            );
          })}
        </ScrollView>

        {picked ? (
          <Animated.View entering={FadeIn.duration(220)} style={{ alignItems: 'center', marginTop: space.xl }}>
            <T v="body" c={color.inkSoft}>{picked.name}, আপনার পিন দিন</T>
            <Animated.View style={[{ flexDirection: 'row', gap: 16, marginVertical: space.lg, height: 24, alignItems: 'center' }, shakeStyle]}>
              {Array.from({ length: Math.max(4, pin.length) }, (_, i) => <Dot key={i} filled={i < pin.length} />)}
            </Animated.View>
            <T v="label" c={color.khata} style={{ minHeight: 20, textAlign: 'center' }}>{err ?? ''}</T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', width: 288, marginTop: space.sm }}>
              {KEYS.map((k, i) => (
                <View key={i} style={{ width: '33.33%', alignItems: 'center', paddingVertical: 6 }}>
                  <Tap onPress={() => press(k)} scaleTo={0.88} disabled={k === 'ok' && pin.length < 4}
                    accessibilityLabel={k === 'del' ? 'মুছুন' : k === 'ok' ? 'প্রবেশ করুন' : k}
                    style={{
                      width: 76, height: 64, borderRadius: 20, alignItems: 'center', justifyContent: 'center',
                      backgroundColor: k === 'del' ? 'transparent' : k === 'ok' ? color.cobalt : color.surface,
                      opacity: k === 'ok' && pin.length < 4 ? 0.35 : 1,
                    }}>
                    {k === 'del' ? <Ionicons name="backspace-outline" size={26} color={color.inkSoft} />
                      : k === 'ok' ? (busy ? <ActivityIndicator color="#fff" /> : <Ionicons name="arrow-forward" size={26} color="#fff" />)
                        : <T v="title">{toBanglaDigits(k)}</T>}
                  </Tap>
                </View>
              ))}
            </View>
          </Animated.View>
        ) : null}
      </ScrollView>
    </View>
  );
}
