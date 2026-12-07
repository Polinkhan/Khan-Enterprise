import { useEffect, useState } from 'react';
import { View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { T, Tap, type IconName } from './kit';
import { color, motion } from './theme';
import { useI18n, type StringKey } from '@/i18n';

const TABS: Record<string, { label: StringKey; icon: IconName; iconOn: IconName }> = {
  home: { label: 'tab.home', icon: 'home-outline', iconOn: 'home' },
  sales: { label: 'tab.memos', icon: 'receipt-outline', iconOn: 'receipt' },
  products: { label: 'tab.stock', icon: 'cube-outline', iconOn: 'cube' },
  customers: { label: 'tab.ledger', icon: 'book-outline', iconOn: 'book' },
};

const PILL_W = 60;
const SLOTS = 5; // four tabs + the centre memo button

/** Bottom bar: four tabs with a sliding highlight, and a raised button in the middle for a new memo. */
export function TabBar({ state, navigateToTab }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const { t } = useI18n();
  const [width, setWidth] = useState(0);
  const slotW = width / SLOTS;
  const slotOf = (i: number) => (i < 2 ? i : i + 1);
  const x = useSharedValue(0);

  useEffect(() => {
    if (!width) return;
    x.set(withTiming(slotOf(state.index) * slotW + (slotW - PILL_W) / 2, { duration: motion.base, easing: Easing.out(Easing.cubic) }));
  }, [state.index, width, slotW, x]);

  const pill = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));

  const tab = (routeIdx: number) => {
    const route = state.routes[routeIdx];
    const meta = TABS[route.name];
    if (!meta) return null;
    const focused = state.index === routeIdx;
    return (
      <Tap key={route.key} accessibilityLabel={t(meta.label)}
        style={{ width: slotW, alignItems: 'center', paddingTop: 8 }}
        onPress={() => {
          if (focused) return;
          Haptics.selectionAsync().catch(() => {});
          navigateToTab(route.key);
        }}>
        <View style={{ height: 32, justifyContent: 'center' }}>
          <Ionicons name={focused ? meta.iconOn : meta.icon} size={22} color={focused ? color.cobalt : color.muted} />
        </View>
        <T v="micro" c={focused ? color.cobalt : color.muted} style={{ marginTop: 2, fontSize: 12 }}>{t(meta.label)}</T>
      </Tap>
    );
  };

  return (
    <View
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      style={{
        flexDirection: 'row', backgroundColor: color.surface, paddingBottom: Math.max(insets.bottom, 10),
        borderTopWidth: 1, borderTopColor: color.line,
      }}
    >
      {width ? (
        <Animated.View pointerEvents="none" style={[{
          position: 'absolute', top: 8, left: 0, width: PILL_W, height: 32, borderRadius: 16,
          backgroundColor: color.cobaltSoft,
        }, pill]} />
      ) : null}
      {width ? (
        <>
          {tab(0)}
          {tab(1)}
          <View style={{ width: slotW, alignItems: 'center' }}>
            <Tap accessibilityLabel={t('tab.newMemo')}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
                router.push('/sales/new');
              }}
              style={{
                width: 60, height: 60, borderRadius: 22, marginTop: -22, backgroundColor: color.cobalt,
                alignItems: 'center', justifyContent: 'center', borderWidth: 4, borderColor: color.glaze,
                elevation: 6, shadowColor: color.cobaltDeep, shadowOpacity: 0.3, shadowRadius: 10,
                shadowOffset: { width: 0, height: 4 },
              }}>
              <Ionicons name="add" size={30} color="#fff" />
            </Tap>
            <T v="micro" c={color.cobalt} style={{ marginTop: 2, fontSize: 12 }}>{t('tab.newMemo')}</T>
          </View>
          {tab(2)}
          {tab(3)}
        </>
      ) : <View style={{ height: 56 }} />}
    </View>
  );
}
