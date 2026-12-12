import {
  createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode,
} from 'react';
import {
  ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet,
  Text, TextInput, View, type StyleProp, type TextInputProps, type TextProps, type TextStyle, type ViewStyle,
} from 'react-native';
import Animated, {
  Easing, FadeIn, FadeOut, interpolateColor, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withSpring, withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { color, motion, radius, space, textStyle, type TypeVariant } from './theme';
import { translate, useLang } from '@/i18n';

export { color, motion, radius, space, textStyle } from './theme';

/** Text style for the current language (font family differs for Bangla). */
export function useTextStyle() {
  const lang = useLang();
  return (v: TypeVariant) => textStyle(v, lang);
}
export type IconName = keyof typeof Ionicons.glyphMap;

// ---------------------------------------------------------------- text

export function T({
  v = 'body', c, style, ...props
}: TextProps & { v?: TypeVariant; c?: string; style?: StyleProp<TextStyle> }) {
  const lang = useLang();
  return <Text {...props} style={[textStyle(v, lang), { color: c ?? color.ink }, style]} />;
}

// ---------------------------------------------------------------- press feedback

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/** Pressable that dims briefly under the finger. Used by every tappable surface. */
export function Tap({
  children, onPress, onLongPress, style, haptic = false, disabled, accessibilityLabel,
}: {
  children: ReactNode; onPress?: () => void; onLongPress?: () => void; style?: StyleProp<ViewStyle>;
  haptic?: boolean; disabled?: boolean; accessibilityLabel?: string;
}) {
  const s = useSharedValue(1);
  const a = useAnimatedStyle(() => ({ opacity: s.value }));
  return (
    <AnimatedPressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      disabled={disabled}
      onPressIn={() => { s.set(withTiming(0.6, { duration: motion.press })); }}
      onPressOut={() => { s.set(withTiming(1, { duration: motion.fast })); }}
      onPress={() => {
        if (haptic) Haptics.selectionAsync().catch(() => {});
        onPress?.();
      }}
      onLongPress={onLongPress}
      style={[style, a]}
    >
      {children}
    </AnimatedPressable>
  );
}

// ---------------------------------------------------------------- buttons

type ButtonKind = 'primary' | 'secondary' | 'ghost' | 'danger' | 'quiet';

export function Button({
  label, onPress, kind = 'primary', icon, busy, disabled, style, size = 'md',
}: {
  label: string; onPress: () => void; kind?: ButtonKind; icon?: IconName; busy?: boolean; disabled?: boolean;
  style?: StyleProp<ViewStyle>; size?: 'md' | 'lg' | 'sm';
}) {
  const palette: Record<ButtonKind, { bg: string; fg: string; border?: string }> = {
    primary: { bg: color.cobalt, fg: '#fff' },
    secondary: { bg: color.surface, fg: color.cobalt, border: color.lineStrong },
    ghost: { bg: 'transparent', fg: color.cobalt },
    danger: { bg: color.khata, fg: '#fff' },
    quiet: { bg: color.cobaltSoft, fg: color.cobalt },
  };
  const p = palette[kind];
  const h = size === 'lg' ? 58 : size === 'sm' ? 38 : 50;
  return (
    <Tap
      onPress={onPress}
      disabled={disabled || busy}
      haptic={kind === 'primary'}
      style={[{
        height: h, borderRadius: size === 'sm' ? radius.sm : radius.md, backgroundColor: p.bg,
        borderWidth: p.border ? 1 : 0, borderColor: p.border, opacity: disabled ? 0.45 : 1,
        flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
        paddingHorizontal: size === 'sm' ? 12 : 18,
      }, style]}
    >
      {busy ? <ActivityIndicator color={p.fg} /> : (
        <>
          {icon ? <Ionicons name={icon} size={size === 'sm' ? 16 : 20} color={p.fg} /> : null}
          <T v={size === 'lg' ? 'heading' : size === 'sm' ? 'label' : 'bodyStrong'} c={p.fg} numberOfLines={1}>
            {label}
          </T>
        </>
      )}
    </Tap>
  );
}

export function IconButton({
  icon, onPress, tone = color.ink, bg = 'transparent', size = 22, label,
}: { icon: IconName; onPress: () => void; tone?: string; bg?: string; size?: number; label: string }) {
  return (
    <Tap onPress={onPress} accessibilityLabel={label}
      style={{ width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: bg }}>
      <Ionicons name={icon} size={size} color={tone} />
    </Tap>
  );
}

// ---------------------------------------------------------------- inputs

export function Field({
  label, hint, icon, style, suffix, ...props
}: TextInputProps & { label?: string; hint?: string; icon?: IconName; suffix?: string; style?: StyleProp<ViewStyle> }) {
  const [focused, setFocused] = useState(false);
  const ts = useTextStyle();
  return (
    <View style={[{ marginBottom: space.md }, style]}>
      {label ? <T v="label" c={color.inkSoft} style={{ marginBottom: 6 }}>{label}</T> : null}
      <Animated.View
        style={{
          flexDirection: 'row', alignItems: 'center', backgroundColor: color.surface, borderRadius: radius.md,
          borderWidth: 1.5, borderColor: focused ? color.cobalt : color.line, paddingHorizontal: 14,
          minHeight: 52, transitionProperty: 'borderColor', transitionDuration: motion.fast,
        }}
      >
        {icon ? <Ionicons name={icon} size={18} color={focused ? color.cobalt : color.faint} style={{ marginRight: 8 }} /> : null}
        <TextInput
          placeholderTextColor={color.faint}
          {...props}
          onFocus={(e) => { setFocused(true); props.onFocus?.(e); }}
          onBlur={(e) => { setFocused(false); props.onBlur?.(e); }}
          style={[ts('body'), { flex: 1, color: color.ink, paddingVertical: 10 }, props.multiline && { minHeight: 72, textAlignVertical: 'top' }]}
        />
        {suffix ? <T v="caption" c={color.muted}>{suffix}</T> : null}
      </Animated.View>
      {hint ? <T v="caption" c={color.muted} style={{ marginTop: 5 }}>{hint}</T> : null}
    </View>
  );
}

// ---------------------------------------------------------------- PIN

/** One PIN position: an empty ring that fills with a little pop (or shows the digit when choosing one). */
function PinDot({ digit, error, reveal }: { digit?: string; error?: boolean; reveal?: boolean }) {
  const lang = useLang();
  const filled = digit != null;
  const s = useSharedValue(filled ? 1 : 0);
  useEffect(() => {
    s.set(filled
      ? withSequence(withTiming(1.3, { duration: 90, easing: Easing.out(Easing.quad) }), withSpring(1, { damping: 11, stiffness: 260 }))
      : withTiming(0, { duration: 120 }));
  }, [filled, s]);
  const inner = useAnimatedStyle(() => ({ transform: [{ scale: s.value }], opacity: Math.min(1, s.value * 1.5) }));
  const size = reveal ? 44 : 18;
  const tone = error ? color.khata : color.ink;
  return (
    <View style={{
      width: size, height: size, borderRadius: size / 2, borderWidth: 2, alignItems: 'center', justifyContent: 'center',
      borderColor: error ? color.khata : filled ? tone : color.lineStrong,
    }}>
      <Animated.View style={[reveal
        ? { position: 'absolute', alignItems: 'center', justifyContent: 'center' }
        : { width: size - 2, height: size - 2, borderRadius: size / 2, backgroundColor: tone }, inner]}>
        {reveal && digit ? <T v="title" c={tone} style={{ fontSize: 22, lineHeight: 28 }}>{lang === 'bn' ? toBanglaDigit(digit) : digit}</T> : null}
      </Animated.View>
    </View>
  );
}

/** The PIN typed so far as a row of dots (digits with `reveal`); shakes when `error` turns on. */
export function PinDots({ value, length = 5, error, reveal }: { value: string; length?: number; error?: boolean; reveal?: boolean }) {
  const x = useSharedValue(0);
  useEffect(() => {
    if (!error) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
    x.set(withSequence(
      withTiming(-12, { duration: 45 }), withRepeat(withTiming(12, { duration: 70 }), 4, true), withTiming(0, { duration: 45 }),
    ));
  }, [error, x]);
  const shake = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  return (
    <Animated.View style={[{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: reveal ? 12 : 20, minHeight: 48 }, shake]}>
      {Array.from({ length }, (_, i) => <PinDot key={i} digit={value[i]} error={error} reveal={reveal} />)}
    </Animated.View>
  );
}

const KEY_SIZE = 72;

/** A round number key that sinks and tints while pressed, then springs back. */
function PadKey({ k, onPress, onLongPress, disabled }: { k: string; onPress: () => void; onLongPress?: () => void; disabled?: boolean }) {
  const lang = useLang();
  const p = useSharedValue(0);
  const del = k === 'del';
  const a = useAnimatedStyle(() => ({
    transform: [{ scale: 1 - p.value * 0.1 }],
    backgroundColor: del ? 'transparent' : interpolateColor(p.value, [0, 1], [color.surface, color.cobaltSoft]),
    borderColor: interpolateColor(p.value, [0, 1], [del ? 'transparent' : color.line, del ? 'transparent' : color.cobalt]),
  }));
  return (
    <AnimatedPressable
      accessibilityRole="button"
      accessibilityLabel={del ? 'Delete' : k}
      disabled={disabled}
      onPressIn={() => { p.set(withTiming(1, { duration: 70 })); Haptics.selectionAsync().catch(() => {}); }}
      onPressOut={() => { p.set(withSpring(0, { damping: 14, stiffness: 220 })); }}
      onPress={onPress}
      onLongPress={onLongPress}
      style={[{
        width: KEY_SIZE, height: KEY_SIZE, borderRadius: KEY_SIZE / 2, borderWidth: 1.5,
        alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.5 : 1,
      }, a]}
    >
      {del ? <Ionicons name="backspace-outline" size={28} color={color.inkSoft} />
        : <T v="title" style={{ fontSize: 28, lineHeight: 34 }}>{lang === 'bn' ? toBanglaDigit(k) : k}</T>}
    </AnimatedPressable>
  );
}

const PAD_ROWS = [['1', '2', '3'], ['4', '5', '6'], ['7', '8', '9'], ['', '0', 'del']] as const;

/** PIN dots with an on-screen round number pad (no system keyboard needed). */
export function PinPad({
  value, onChange, length = 5, onComplete, error, disabled, reveal,
}: {
  value: string; onChange: (v: string) => void; length?: number; onComplete?: (v: string) => void;
  error?: boolean; disabled?: boolean; reveal?: boolean;
}) {
  const press = (k: string) => {
    if (disabled) return;
    if (k === 'del') return onChange(value.slice(0, -1));
    if (value.length >= length) return;
    const next = value + k;
    onChange(next);
    if (next.length === length) onComplete?.(next);
  };
  return (
    <View>
      <PinDots value={value} length={length} error={error} reveal={reveal} />
      <View style={{ marginTop: space.xl, gap: 16, alignItems: 'center' }}>
        {PAD_ROWS.map((row, r) => (
          <View key={r} style={{ flexDirection: 'row', gap: 26 }}>
            {row.map((k, i) => (k === ''
              ? <View key={i} style={{ width: KEY_SIZE, height: KEY_SIZE }} />
              : <PadKey key={i} k={k} disabled={disabled} onPress={() => press(k)}
                  onLongPress={k === 'del' ? () => onChange('') : undefined} />))}
          </View>
        ))}
      </View>
    </View>
  );
}

const toBanglaDigit = (d: string) => '০১২৩৪৫৬৭৮৯'[Number(d)];

/** Pill options with an animated fill. */
export function Segmented<V extends string>({
  options, value, onChange, scroll = false, tone = color.cobalt,
}: { options: { value: V; label: string; icon?: IconName }[]; value: V; onChange: (v: V) => void; scroll?: boolean; tone?: string }) {
  const items = options.map((o) => {
    const on = o.value === value;
    return (
      <Tap key={o.value} haptic onPress={() => onChange(o.value)}>
        <Animated.View style={{
          flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, height: 38,
          borderRadius: radius.pill, borderWidth: 1, borderColor: on ? tone : color.line,
          backgroundColor: on ? tone : color.surface,
          transitionProperty: ['backgroundColor', 'borderColor'], transitionDuration: motion.fast,
        }}>
          {o.icon ? <Ionicons name={o.icon} size={15} color={on ? '#fff' : color.inkSoft} /> : null}
          <T v="label" c={on ? '#fff' : color.inkSoft}>{o.label}</T>
        </Animated.View>
      </Tap>
    );
  });
  if (scroll) {
    return (
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: space.md, flexGrow: 0 }}
        contentContainerStyle={{ gap: 8 }}>
        {items}
      </ScrollView>
    );
  }
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: space.md }}>{items}</View>;
}

// ---------------------------------------------------------------- structure

/** A white grouped section; rows inside are separated by hairlines. */
export function Group({ title, action, children, style }: {
  title?: string; action?: ReactNode; children: ReactNode; style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[{ marginBottom: space.xl }, style]}>
      {title || action ? (
        <View style={[st.row, { marginBottom: space.sm, paddingHorizontal: 4 }]}>
          {title ? <T v="label" c={color.muted}>{title}</T> : <View />}
          {action}
        </View>
      ) : null}
      <View style={st.group}>{children}</View>
    </View>
  );
}

export function Row({
  title, subtitle, left, right, onPress, last, titleColor,
}: {
  title: string; subtitle?: string; left?: ReactNode; right?: ReactNode; onPress?: () => void; last?: boolean;
  titleColor?: string;
}) {
  const body = (
    <View style={[st.rowItem, !last && st.hairline]}>
      {left}
      <View style={{ flex: 1, minWidth: 0 }}>
        <T v="bodyStrong" c={titleColor} numberOfLines={1}>{title}</T>
        {subtitle ? <T v="caption" c={color.muted} numberOfLines={2}>{subtitle}</T> : null}
      </View>
      {right}
      {onPress ? <Ionicons name="chevron-forward" size={18} color={color.faint} /> : null}
    </View>
  );
  if (!onPress) return body;
  return <Tap onPress={onPress}>{body}</Tap>;
}

export function IconTile({ icon, tone = color.cobalt, size = 38 }: { icon: IconName; tone?: string; size?: number }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size / 3.2, backgroundColor: tone + '14', alignItems: 'center', justifyContent: 'center' }}>
      <Ionicons name={icon} size={size * 0.52} color={tone} />
    </View>
  );
}

const AVATAR_TONES = [color.cobalt, color.brass, color.ledger, '#6B4FA0', '#0F7C8C', '#8A5A2B'];

export function Avatar({ name, size = 42, icon }: { name: string; size?: number; icon?: IconName }) {
  const code = [...name].reduce((a, ch) => a + ch.charCodeAt(0), 0);
  const tone = AVATAR_TONES[code % AVATAR_TONES.length];
  return (
    <View style={{
      width: size, height: size, borderRadius: size / 2.6, backgroundColor: tone + '1A',
      alignItems: 'center', justifyContent: 'center',
    }}>
      {icon ? <Ionicons name={icon} size={size * 0.48} color={tone} /> : (
        <T v="heading" c={tone} style={{ fontSize: size * 0.42, lineHeight: size * 0.6 }}>{[...name.trim()][0] ?? '?'}</T>
      )}
    </View>
  );
}

export function Pill({ label, tone = color.cobalt, bg }: { label: string; tone?: string; bg?: string }) {
  return (
    <View style={{ paddingHorizontal: 9, paddingVertical: 2, borderRadius: radius.pill, backgroundColor: bg ?? tone + '18', alignSelf: 'flex-start' }}>
      <T v="micro" c={tone}>{label}</T>
    </View>
  );
}

export function Notice({ text, tone = 'error' }: { text: string | null; tone?: 'error' | 'info' | 'ok' | 'warn' }) {
  if (!text) return null;
  const p = {
    error: [color.khata, color.khataSoft, 'alert-circle'], info: [color.cobalt, color.cobaltSoft, 'information-circle'],
    ok: [color.ledger, color.ledgerSoft, 'checkmark-circle'], warn: [color.amber, color.amberSoft, 'warning'],
  }[tone] as [string, string, IconName];
  return (
    <Animated.View entering={FadeIn.duration(motion.fast)} exiting={FadeOut.duration(motion.fast)}
      style={{ flexDirection: 'row', gap: 10, backgroundColor: p[1], padding: 12, borderRadius: radius.md, marginBottom: space.md }}>
      <Ionicons name={p[2]} size={20} color={p[0]} />
      <T v="label" c={p[0]} style={{ flex: 1 }}>{text}</T>
    </Animated.View>
  );
}

export function EmptyState({ icon, title, body, action }: {
  icon: IconName; title: string; body?: string; action?: ReactNode;
}) {
  return (
    <View style={{ alignItems: 'center', paddingVertical: 48, paddingHorizontal: 24 }}>
      <View style={{ width: 72, height: 72, borderRadius: 28, backgroundColor: color.cobaltSoft, alignItems: 'center', justifyContent: 'center', marginBottom: 16 }}>
        <Ionicons name={icon} size={32} color={color.cobalt} />
      </View>
      <T v="heading" style={{ textAlign: 'center' }}>{title}</T>
      {body ? <T v="body" c={color.muted} style={{ textAlign: 'center', marginTop: 4, maxWidth: 300 }}>{body}</T> : null}
      {action ? <View style={{ marginTop: 20, alignSelf: 'stretch' }}>{action}</View> : null}
    </View>
  );
}

/** The punched edge of a memo pad leaf. Circles in the background colour bite into the card. */
export function Perforation({ bg = color.glaze, count = 18 }: { bg?: string; count?: number }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginHorizontal: -6, height: 12, marginBottom: -6 }}>
      {Array.from({ length: count }, (_, i) => (
        <View key={i} style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: bg }} />
      ))}
    </View>
  );
}

/** Dashed rule, like the tear line on a memo. */
export function Dashes({ tone = color.lineStrong }: { tone?: string }) {
  return <View style={{ borderTopWidth: 1, borderStyle: 'dashed', borderColor: tone, marginVertical: space.md }} />;
}

// ---------------------------------------------------------------- screens

/** Body for stack screens (native header above). */
export function Screen({ children, scroll = true, footer }: { children: ReactNode; scroll?: boolean; footer?: ReactNode }) {
  const insets = useSafeAreaInsets();
  const content = scroll ? (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: space.lg, paddingBottom: footer ? 24 : 48 + insets.bottom }}
      keyboardShouldPersistTaps="handled">
      {children}
    </ScrollView>
  ) : <View style={{ flex: 1, padding: space.lg }}>{children}</View>;
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: color.glaze }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      {content}
      {footer ? (
        <View style={{ padding: space.lg, paddingBottom: space.lg + insets.bottom, backgroundColor: color.surface, borderTopWidth: 1, borderColor: color.line }}>
          {footer}
        </View>
      ) : null}
    </KeyboardAvoidingView>
  );
}

/** Large-title header used by the tab screens (no native header). */
export function TabHeader({ title, subtitle, right }: { title: string; subtitle?: string; right?: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={{ paddingTop: insets.top + 12, paddingHorizontal: space.lg, paddingBottom: space.md, backgroundColor: color.glaze, flexDirection: 'row', alignItems: 'flex-end' }}>
      <View style={{ flex: 1 }}>
        <T v="display">{title}</T>
        {subtitle ? <T v="caption" c={color.muted}>{subtitle}</T> : null}
      </View>
      {right}
    </View>
  );
}

export function SearchBar({ value, onChangeText, placeholder, autoFocus }: {
  value: string; onChangeText: (v: string) => void; placeholder: string; autoFocus?: boolean;
}) {
  const ts = useTextStyle();
  const lang = useLang();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: color.surface, borderRadius: radius.md, borderWidth: 1, borderColor: color.line, paddingHorizontal: 12, height: 48, marginBottom: space.md }}>
      <Ionicons name="search" size={18} color={color.faint} />
      <TextInput value={value} onChangeText={onChangeText} placeholder={placeholder} placeholderTextColor={color.faint}
        autoFocus={autoFocus} returnKeyType="search" style={[ts('body'), { flex: 1, marginLeft: 8, color: color.ink }]} />
      {value ? <IconButton icon="close-circle" tone={color.faint} size={18} label={translate(lang, 'common.clear')} onPress={() => onChangeText('')} /> : null}
    </View>
  );
}

export function NoAccess() {
  const lang = useLang();
  return (
    <View style={{ flex: 1, backgroundColor: color.glaze, justifyContent: 'center' }}>
      <EmptyState icon="lock-closed" title={translate(lang, 'noAccess.title')} body={translate(lang, 'noAccess.body')} />
    </View>
  );
}

// ---------------------------------------------------------------- bottom sheet

export function Sheet({ visible, onClose, title, children, tall }: {
  visible: boolean; onClose: () => void; title?: string; children: ReactNode; tall?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const lang = useLang();
  const [mounted, setMounted] = useState(visible);
  const y = useSharedValue(800);
  const fade = useSharedValue(0);
  if (visible && !mounted) setMounted(true);

  useEffect(() => {
    if (!mounted) return;
    if (visible) {
      y.set(withTiming(0, { duration: motion.sheet, easing: Easing.out(Easing.cubic) }));
      fade.set(withTiming(1, { duration: motion.base }));
    } else {
      fade.set(withTiming(0, { duration: motion.fast }));
      y.set(withTiming(800, { duration: motion.base, easing: Easing.in(Easing.cubic) }, (done) => {
        if (done) scheduleOnRN(setMounted, false);
      }));
    }
  }, [visible, mounted, y, fade]);

  const sheetStyle = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  const scrimStyle = useAnimatedStyle(() => ({ opacity: fade.value }));
  if (!mounted) return null;
  return (
    <Modal transparent visible statusBarTranslucent navigationBarTranslucent onRequestClose={onClose} animationType="none">
      <KeyboardAvoidingView style={{ flex: 1, justifyContent: 'flex-end' }} behavior="padding">
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: color.scrim }, scrimStyle]}>
          <Pressable style={{ flex: 1 }} onPress={onClose} accessibilityLabel={translate(lang, 'common.close')} />
        </Animated.View>
        <Animated.View style={[{
          backgroundColor: color.glaze, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl,
          maxHeight: '88%', minHeight: tall ? '70%' : undefined, paddingBottom: insets.bottom + space.md,
        }, sheetStyle]}>
          <View style={{ alignItems: 'center', paddingTop: 10 }}>
            <View style={{ width: 40, height: 5, borderRadius: 3, backgroundColor: color.lineStrong }} />
          </View>
          {title ? (
            <View style={[st.row, { paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: space.sm }]}>
              <T v="title">{title}</T>
              <IconButton icon="close" label={translate(lang, 'common.close')} onPress={onClose} bg={color.surface} />
            </View>
          ) : null}
          <View style={{ paddingHorizontal: space.lg, flexShrink: 1 }}>{children}</View>
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

// ---------------------------------------------------------------- toast

type ToastTone = 'ok' | 'error' | 'info';
const ToastCtx = createContext<(msg: string, tone?: ToastTone) => void>(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const [toast, setToast] = useState<{ id: number; msg: string; tone: ToastTone } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const show = useCallback((msg: string, tone: ToastTone = 'ok') => {
    if (timer.current) clearTimeout(timer.current);
    setToast({ id: Date.now(), msg, tone });
    if (tone === 'ok') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    if (tone === 'error') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
    timer.current = setTimeout(() => setToast(null), 2600);
  }, []);
  const tone = toast?.tone ?? 'ok';
  const bg = tone === 'ok' ? color.ledger : tone === 'error' ? color.khata : color.ink;
  const icon: IconName = tone === 'ok' ? 'checkmark-circle' : tone === 'error' ? 'alert-circle' : 'information-circle';
  return (
    <ToastCtx.Provider value={show}>
      {children}
      {toast ? (
        <Animated.View key={toast.id} entering={FadeIn.duration(motion.fast)} exiting={FadeOut.duration(motion.fast)}
          pointerEvents="none"
          style={{ position: 'absolute', top: insets.top + 8, left: 16, right: 16, backgroundColor: bg, borderRadius: radius.lg, paddingVertical: 12, paddingHorizontal: 16, flexDirection: 'row', gap: 10, alignItems: 'center', elevation: 6, shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 12, shadowOffset: { width: 0, height: 4 } }}>
          <Ionicons name={icon} size={22} color="#fff" />
          <T v="bodyStrong" c="#fff" style={{ flex: 1 }}>{toast.msg}</T>
        </Animated.View>
      ) : null}
    </ToastCtx.Provider>
  );
}

/** One row of a grouped list rendered by a FlatList: rounds the first and last rows. */
export function GroupItem({ index, count, children }: { index: number; count: number; children: ReactNode }) {
  const first = index === 0;
  const last = index === count - 1;
  return (
    <View style={{
      backgroundColor: color.surface, borderColor: color.line, borderLeftWidth: 1, borderRightWidth: 1,
      borderTopWidth: first ? 1 : 0, borderBottomWidth: last ? 1 : 0,
      borderTopLeftRadius: first ? radius.lg : 0, borderTopRightRadius: first ? radius.lg : 0,
      borderBottomLeftRadius: last ? radius.lg : 0, borderBottomRightRadius: last ? radius.lg : 0,
      overflow: 'hidden',
    }}>
      {children}
    </View>
  );
}

// ---------------------------------------------------------------- misc

export const st = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  group: { backgroundColor: color.surface, borderRadius: radius.lg, overflow: 'hidden', borderWidth: 1, borderColor: color.line },
  rowItem: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 12, backgroundColor: color.surface, minHeight: 60 },
  hairline: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: color.lineStrong },
});

export function errMsg(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

