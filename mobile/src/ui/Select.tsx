// A select box: looks like a text field, opens a sheet with a search box and the list of options.
// Used instead of horizontal chip rows, which hid options off-screen once the list grew.
import { useMemo, useState } from 'react';
import { ScrollView, View, type StyleProp, type ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useI18n } from '@/i18n';
import { fromBanglaDigits } from '@/domain/money';
import { SearchBar, Sheet, T, Tap, color, radius, space, type IconName } from './kit';

export interface SelectOption<V extends string> {
  value: V;
  label: string;
  /** Second line in the list, also searched (e.g. the parent category). */
  subtitle?: string;
  /** Shown in the closed box instead of `label` (e.g. "Sanitary › Pipe"). */
  display?: string;
  icon?: IconName;
  /** Drawn indented under the option before it. */
  indent?: boolean;
}

/** Search box appears once a list is longer than this. */
const SEARCH_FROM = 6;

const norm = (s: string) => fromBanglaDigits(s).toLowerCase().trim();

export function Select<V extends string>({
  label, value, options, onChange, placeholder, hint, title, style, tone = color.cobalt, addLabel, onAdd,
}: {
  label?: string; value: V; options: SelectOption<V>[]; onChange: (v: V) => void; placeholder?: string; hint?: string;
  /** A last row like "+ New brand"; the sheet closes, then onAdd runs (e.g. opens the setup page). */
  addLabel?: string; onAdd?: () => void;
  /** Sheet title; defaults to the label. */
  title?: string; style?: StyleProp<ViewStyle>; tone?: string;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const picked = options.find((o) => o.value === value);
  const shown = useMemo(() => {
    const n = norm(q);
    if (!n) return options;
    return options.filter((o) => norm(o.label).includes(n) || (o.subtitle ? norm(o.subtitle).includes(n) : false));
  }, [options, q]);
  const searching = !!norm(q);

  function choose(v: V) {
    setOpen(false);
    setQ('');
    if (v !== value) onChange(v);
  }

  return (
    <View style={[{ marginBottom: space.md }, style]}>
      {label ? <T v="label" c={color.inkSoft} style={{ marginBottom: 6 }}>{label}</T> : null}
      <Tap haptic onPress={() => setOpen(true)} accessibilityLabel={label ?? title ?? placeholder}>
        <View style={{
          flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: color.surface, borderRadius: radius.md,
          borderWidth: 1.5, borderColor: open ? tone : color.line, paddingHorizontal: 14, minHeight: 52,
        }}>
          {picked?.icon ? <Ionicons name={picked.icon} size={18} color={tone} /> : null}
          <T v="body" c={picked ? color.ink : color.faint} numberOfLines={1} style={{ flex: 1 }}>
            {picked ? (picked.display ?? picked.label) : (placeholder ?? t('select.choose'))}
          </T>
          <Ionicons name="chevron-down" size={18} color={color.muted} />
        </View>
      </Tap>
      {hint ? <T v="caption" c={color.muted} style={{ marginTop: 5 }}>{hint}</T> : null}

      <Sheet visible={open} onClose={() => { setOpen(false); setQ(''); }} title={title ?? label} tall={options.length > SEARCH_FROM}>
        {options.length > SEARCH_FROM ? (
          <SearchBar value={q} onChangeText={setQ} placeholder={t('select.search')} />
        ) : null}
        <ScrollView keyboardShouldPersistTaps="handled" style={{ flexShrink: 1 }} contentContainerStyle={{ paddingBottom: space.md }}>
          <View style={{ backgroundColor: color.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: color.line, overflow: 'hidden' }}>
            {shown.map((o, i) => {
              const on = o.value === value;
              return (
                <Tap key={o.value} onPress={() => choose(o.value)}>
                  <View style={{
                    flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 52, paddingVertical: 10,
                    paddingRight: space.lg, paddingLeft: o.indent && !searching ? space.lg + 22 : space.lg,
                    borderTopWidth: i ? 1 : 0, borderColor: color.line, backgroundColor: on ? tone + '10' : undefined,
                  }}>
                    {o.indent && !searching ? <Ionicons name="return-down-forward" size={15} color={color.faint} /> : null}
                    {o.icon ? <Ionicons name={o.icon} size={18} color={on ? tone : color.inkSoft} /> : null}
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <T v={on ? 'bodyStrong' : 'body'} c={on ? tone : color.ink} numberOfLines={1}>{o.label}</T>
                      {o.subtitle && (searching || !o.indent) ? <T v="caption" c={color.muted} numberOfLines={1}>{o.subtitle}</T> : null}
                    </View>
                    {on ? <Ionicons name="checkmark-circle" size={20} color={tone} /> : null}
                  </View>
                </Tap>
              );
            })}
            {!shown.length ? (
              <View style={{ padding: space.xl, alignItems: 'center' }}>
                <T v="body" c={color.muted}>{t('select.empty')}</T>
              </View>
            ) : null}
          </View>
          {addLabel && onAdd ? (
            <Tap onPress={() => { setOpen(false); setQ(''); onAdd(); }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: space.lg, paddingHorizontal: 4 }}>
                <Ionicons name="add-circle" size={20} color={color.cobalt} />
                <T v="bodyStrong" c={color.cobalt}>{addLabel}</T>
              </View>
            </Tap>
          ) : null}
        </ScrollView>
      </Sheet>
    </View>
  );
}
