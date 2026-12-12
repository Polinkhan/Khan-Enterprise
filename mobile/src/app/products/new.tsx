import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import Animated, { Easing, FadeIn, FadeOut, LinearTransition } from 'react-native-reanimated';
import { useSession } from '@/auth/session';
import { createProduct, listBrands, listCategories, listUoms, setProductPhoto } from '@/api/shop';
import type { AltUnitInput, BrandRow, CategoryRow, UomRow } from '@/db/repo';
import { fromBanglaDigits, parseTaka } from '@/domain/money';
import { useI18n } from '@/i18n';
import { Button, Field, Group, IconButton, NoAccess, Notice, Screen, T, color, space, useToast } from '@/ui/kit';
import { motion } from '@/ui/theme';
import { CategoryPicker } from '@/ui/CategoryPicker';
import { Select } from '@/ui/Select';
import { PhotoSlot } from '@/ui/ProductPhoto';
import type { PickedPhoto } from '@/ui/photo';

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
    name: '', brandId: '', categoryId: '', size: '', grade: '', color: '', sku: '', barcode: '',
    baseUom: 'pcs', salePrice: '', minPrice: '', reorderLevel: '', openingQty: '', openingCost: '',
  });
  const [alts, setAlts] = useState<{ key: number; uom: string; factor: string; price: string }[]>([]);
  const [more, setMore] = useState(false);
  const [cats, setCats] = useState<CategoryRow[] | null>(null);
  const [brands, setBrands] = useState<BrandRow[]>([]);
  const [photo, setPhoto] = useState<PickedPhoto | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (v: string) => setF({ ...f, [k]: v });

  // Reloaded on focus: the owner may step out to add a category, brand or unit and come back.
  useFocusEffect(useCallback(() => {
    listCategories(api).then(setCats).catch(() => {});
    listBrands(api).then(setBrands).catch(() => {});
    listUoms(api).then(setUoms).catch(() => {});
  }, [api]));
  if (!can('product.edit')) return <NoAccess />;
  const canPrice = can('product.edit_price');
  const showCost = can('cost.view');
  const uName = (c: string) => { const u = uoms.find((x) => x.code === c); return u ? unitName(u) : c; };
  const unitOptions = (exclude: string[] = []) =>
    uoms.filter((u) => !exclude.includes(u.code)).map((u) => ({ value: u.code, label: unitName(u) }))
      .sort((a, b) => a.label.localeCompare(b.label));
  // Owners get a "+ New …" row in each list that opens the setup page.
  const owner = can('settings.manage');
  const addLink = (path: '/categories' | '/brands' | '/units') => (owner ? () => router.push(path) : undefined);
  const base = uName(f.baseUom);

  async function save() {
    setErr(null);
    const sale = parseTaka(f.salePrice || '0');
    const min = parseTaka(f.minPrice || '0');
    const cost = parseTaka(f.openingCost || '0');
    const opening = num(f.openingQty || '0');
    const reorder = num(f.reorderLevel || '0');
    if (!f.name.trim()) return setErr(t('prod.errName'));
    if (cats?.length && !f.categoryId) return setErr(t('cat.errPick'));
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
        ...f, brandId: f.brandId || null, categoryId: f.categoryId || null, salePrice: sale, minPrice: min, reorderLevel: reorder, openingQty: opening,
        openingCost: cost, altUnits,
      });
      let photoOk = true;
      if (photo) photoOk = await setProductPhoto(api, id, photo.base64).then(() => true, () => false);
      toast(photoOk ? t('prod.toast') : t('photo.uploadFailed'), photoOk ? undefined : 'error');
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
          <View style={{ flexDirection: 'row', gap: 14, alignItems: 'flex-start' }}>
            <View style={{ paddingTop: 2, marginBottom: space.md }}>
              <PhotoSlot localUri={photo?.uri} onPicked={setPhoto} onRemove={() => setPhoto(null)} />
            </View>
            <Field style={{ flex: 1 }} label={t('common.name')} value={f.name} onChangeText={set('name')} placeholder={t('prod.namePh')} autoFocus />
          </View>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Select style={{ flex: 1 }} label={t('prod.brand')} value={f.brandId} onChange={set('brandId')}
              options={[{ value: '', label: t('brand.none') }, ...brands.map((b) => ({ value: b.id, label: b.name }))]}
              addLabel={t('brand.add')} onAdd={addLink('/brands')} />
            {cats?.length ? (
              <View style={{ flex: 1 }}>
                <CategoryPicker label={t('prod.category')} categories={cats} value={f.categoryId}
                  onChange={(id) => setF({ ...f, categoryId: id })} onAdd={addLink('/categories')} />
              </View>
            ) : (
              <View style={{ flex: 1, marginBottom: space.md }}>
                <T v="label" c={color.inkSoft} style={{ marginBottom: 6 }}>{t('prod.category')}</T>
                {cats ? (
                  <T v="caption" c={color.muted}>
                    {t('cat.noneYet')}{' '}
                    {can('settings.manage')
                      ? <T v="label" c={color.cobalt} onPress={() => router.push('/categories')}>{t('cat.setup')}</T>
                      : t('cat.askOwner')}
                  </T>
                ) : null}
              </View>
            )}
          </View>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Select style={{ flex: 1 }} label={t('prod.unit')} title={t('prod.baseUnit')} value={f.baseUom}
              onChange={(c) => { setF({ ...f, baseUom: c }); setAlts(alts.filter((a) => a.uom !== c)); }}
              options={unitOptions()} addLabel={t('unit.add')} onAdd={addLink('/units')} />
            <Field style={{ flex: 1 }} label={t('prod.size')} value={f.size} onChangeText={set('size')} placeholder={t('prod.sizePh')} />
          </View>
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

      {canPrice || showCost ? (
        <Group title={t('prod.prices')}>
          <View style={{ padding: space.lg, paddingBottom: 4 }}>
            {showCost ? (
              <Field label={t('prod.costUnit', { unit: base })} value={f.openingCost} onChangeText={set('openingCost')}
                keyboardType="decimal-pad" suffix="৳" hint={t('prod.buyHint')} />
            ) : null}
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
      ) : null}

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
                <Select title={t('prod.otherUnits')} value={a.uom} onChange={(c) => setAlts(alts.map((x) => (x.key === a.key ? { ...x, uom: c } : x)))}
                  options={unitOptions([f.baseUom, ...alts.filter((x) => x.key !== a.key).map((x) => x.uom)])}
                  addLabel={t('unit.add')} onAdd={addLink('/units')} />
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
            <Field style={{ flex: 1 }} label={t('prod.alertAt')} value={f.reorderLevel} onChangeText={set('reorderLevel')}
              keyboardType="decimal-pad" placeholder="0" />
          </View>
          <T v="caption" c={color.muted} style={{ marginTop: -6, marginBottom: space.md }}>{t('prod.alertHint')}</T>
        </View>
      </Group>
    </Screen>
  );
}
