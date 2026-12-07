import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import Animated, { Easing, FadeIn, FadeOut, LinearTransition } from 'react-native-reanimated';
import { useSession } from '@/auth/session';
import { createProduct, listUoms } from '@/api/shop';
import type { AltUnitInput, UomRow } from '@/db/repo';
import { fromBanglaDigits, parseTaka } from '@/domain/money';
import { useI18n } from '@/i18n';
import { Button, Field, Group, IconButton, NoAccess, Notice, Screen, Segmented, T, color, space, useToast } from '@/ui/kit';
import { motion } from '@/ui/theme';

const rowLayout = LinearTransition.duration(motion.base).easing(Easing.out(Easing.cubic));

function num(v: string): number {
  const n = Number(fromBanglaDigits(v).replace(/,/g, ''));
  return Number.isFinite(n) ? n : NaN;
}

export default function NewProduct() {
  const toast = useToast();
  const { t, unitName, err: localErr } = useI18n();
  const { api, can } = useSession();
  const [uoms, setUoms] = useState<UomRow[]>([]);
  const [f, setF] = useState({
    name: '', brand: '', category: '', size: '', grade: '', color: '', sku: '', barcode: '',
    baseUom: 'pcs', salePrice: '', minPrice: '', reorderLevel: '', openingQty: '', openingCost: '',
  });
  const [alts, setAlts] = useState<{ key: number; uom: string; factor: string; price: string }[]>([]);
  const [more, setMore] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (v: string) => setF({ ...f, [k]: v });

  useEffect(() => { listUoms(api).then(setUoms).catch(() => {}); }, [api]);
  if (!can('product.edit')) return <NoAccess />;
  const canPrice = can('product.edit_price');
  const showCost = can('cost.view');
  const uName = (c: string) => { const u = uoms.find((x) => x.code === c); return u ? unitName(u) : c; };
  const unitOptions = (exclude: string[] = []) =>
    uoms.filter((u) => !exclude.includes(u.code)).map((u) => ({ value: u.code, label: unitName(u) }));
  const base = uName(f.baseUom);

  async function save() {
    setErr(null);
    const sale = parseTaka(f.salePrice || '0');
    const min = parseTaka(f.minPrice || '0');
    const cost = parseTaka(f.openingCost || '0');
    const opening = num(f.openingQty || '0');
    const reorder = num(f.reorderLevel || '0');
    if (!f.name.trim()) return setErr(t('prod.errName'));
    if (sale == null || min == null || cost == null) return setErr(t('prod.errPrice'));
    if (Number.isNaN(opening) || opening < 0 || Number.isNaN(reorder)) return setErr(t('prod.errQty'));
    const baseRow = uoms.find((u) => u.code === f.baseUom);
    if (baseRow?.must_be_whole && !Number.isInteger(opening)) return setErr(t('prod.errWhole', { unit: base }));
    if (opening > 0 && showCost && cost === 0) return setErr(t('prod.errCost'));
    const altUnits: AltUnitInput[] = [];
    for (const a of alts) {
      const factor = num(a.factor);
      if (!(factor > 0)) return setErr(t('prod.errFactor', { base, alt: uName(a.uom) }));
      const price = a.price ? parseTaka(a.price) : null;
      if (a.price && price == null) return setErr(t('prod.errUnitPrice'));
      altUnits.push({ uom: a.uom, factorToBase: factor, salePrice: price });
    }
    setBusy(true);
    try {
      const id = await createProduct(api, {
        ...f, salePrice: sale, minPrice: min, reorderLevel: reorder, openingQty: opening, openingCost: cost, altUnits,
      });
      toast(t('prod.toast'));
      router.replace({ pathname: '/products/[id]', params: { id } });
    } catch (e) {
      setErr(localErr(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen footer={<Button label={t('prod.save')} icon="checkmark" size="lg" onPress={save} busy={busy} />}>
      <Notice text={err} />
      <Group title={t('prod.section')}>
        <View style={{ padding: space.lg, paddingBottom: 4 }}>
          <Field label={t('common.name')} value={f.name} onChangeText={set('name')} placeholder={t('prod.namePh')} autoFocus />
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Field style={{ flex: 1 }} label={t('prod.brand')} value={f.brand} onChangeText={set('brand')} placeholder="RFL" />
            <Field style={{ flex: 1 }} label={t('prod.size')} value={f.size} onChangeText={set('size')} placeholder={t('prod.sizePh')} />
          </View>
          <Field label={t('prod.category')} value={f.category} onChangeText={set('category')} placeholder={t('prod.categoryPh')} />
          {more ? (
            <Animated.View entering={FadeIn.duration(motion.fast)}>
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <Field style={{ flex: 1 }} label={t('prod.grade')} value={f.grade} onChangeText={set('grade')} />
                <Field style={{ flex: 1 }} label={t('prod.color')} value={f.color} onChangeText={set('color')} />
              </View>
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <Field style={{ flex: 1 }} label={t('prod.sku')} value={f.sku} onChangeText={set('sku')} />
                <Field style={{ flex: 1 }} label={t('prod.barcode')} value={f.barcode} onChangeText={set('barcode')} />
              </View>
            </Animated.View>
          ) : (
            <T v="label" c={color.cobalt} style={{ marginBottom: space.md }} onPress={() => setMore(true)}>{t('prod.moreFields')}</T>
          )}
        </View>
      </Group>

      <Group title={t('prod.baseUnit')}>
        <View style={{ padding: space.lg, paddingBottom: 4 }}>
          <Segmented scroll value={f.baseUom} onChange={(c) => { setF({ ...f, baseUom: c }); setAlts(alts.filter((a) => a.uom !== c)); }}
            options={unitOptions()} />
          {canPrice ? (
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Field style={{ flex: 1 }} label={t('prod.salePrice', { unit: base })} value={f.salePrice} onChangeText={set('salePrice')}
                keyboardType="decimal-pad" suffix="৳" />
              <Field style={{ flex: 1 }} label={t('prod.minPrice')} value={f.minPrice} onChangeText={set('minPrice')}
                keyboardType="decimal-pad" suffix="৳" hint={t('prod.minHint')} />
            </View>
          ) : null}
        </View>
      </Group>

      <Group title={t('prod.otherUnits')} action={
        <T v="label" c={color.cobalt} onPress={() => {
          const used = new Set([f.baseUom, ...alts.map((a) => a.uom)]);
          const next = uoms.find((u) => !used.has(u.code));
          if (next) setAlts([...alts, { key: Date.now(), uom: next.code, factor: '', price: '' }]);
        }}>{t('prod.addUnit')}</T>
      }>
        {alts.length ? alts.map((a, i) => (
          <Animated.View key={a.key} entering={FadeIn.duration(motion.fast)} exiting={FadeOut.duration(motion.fast)} layout={rowLayout}
            style={{ padding: space.lg, paddingBottom: 4, borderTopWidth: i ? 1 : 0, borderColor: color.line }}>
            <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
              <View style={{ flex: 1 }}>
                <Segmented scroll value={a.uom} onChange={(c) => setAlts(alts.map((x) => (x.key === a.key ? { ...x, uom: c } : x)))}
                  options={unitOptions([f.baseUom, ...alts.filter((x) => x.key !== a.key).map((x) => x.uom)])} />
              </View>
              <IconButton icon="trash-outline" tone={color.khata} size={18} label={t('prod.removeUnit')}
                onPress={() => setAlts(alts.filter((x) => x.key !== a.key))} />
            </View>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Field style={{ flex: 1 }} label={t('prod.factor', { alt: uName(a.uom), base })} value={a.factor} keyboardType="decimal-pad"
                onChangeText={(v) => setAlts(alts.map((x) => (x.key === a.key ? { ...x, factor: v } : x)))} />
              {canPrice ? (
                <Field style={{ flex: 1 }} label={t('prod.unitPrice', { unit: uName(a.uom) })} value={a.price} keyboardType="decimal-pad" suffix="৳"
                  placeholder={t('common.optional')} onChangeText={(v) => setAlts(alts.map((x) => (x.key === a.key ? { ...x, price: v } : x)))} />
              ) : null}
            </View>
          </Animated.View>
        )) : (
          <View style={{ padding: space.lg }}>
            <T v="caption" c={color.muted}>{t('prod.unitsHint')}</T>
          </View>
        )}
      </Group>

      <Group title={t('prod.inShop')}>
        <View style={{ padding: space.lg, paddingBottom: 4 }}>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Field style={{ flex: 1 }} label={t('prod.qtyUnit', { unit: base })} value={f.openingQty} onChangeText={set('openingQty')}
              keyboardType="decimal-pad" placeholder="0" />
            {showCost ? (
              <Field style={{ flex: 1 }} label={t('prod.costUnit', { unit: base })} value={f.openingCost} onChangeText={set('openingCost')}
                keyboardType="decimal-pad" suffix="৳" />
            ) : null}
          </View>
          <Field label={t('prod.alertAt')} value={f.reorderLevel} onChangeText={set('reorderLevel')}
            keyboardType="decimal-pad" placeholder="0" hint={t('prod.alertHint')} />
        </View>
      </Group>
    </Screen>
  );
}
