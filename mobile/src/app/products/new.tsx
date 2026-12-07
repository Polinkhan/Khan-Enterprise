import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import Animated, { FadeInDown, FadeOut, LinearTransition } from 'react-native-reanimated';
import { useSession } from '@/auth/session';
import { createProduct, listUoms, type AltUnitInput, type UomRow } from '@/db/repo';
import { fromBanglaDigits, parseTaka } from '@/domain/money';
import {
  Button, Field, Group, IconButton, NoAccess, Notice, Screen, Segmented, T, color, errMsg, radius, space, useToast,
} from '@/ui/kit';

function num(v: string): number {
  const n = Number(fromBanglaDigits(v).replace(/,/g, ''));
  return Number.isFinite(n) ? n : NaN;
}

export default function NewProduct() {
  const toast = useToast();
  const { db, ctx, shop, can } = useSession();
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

  useEffect(() => { listUoms(db).then(setUoms); }, [db]);
  if (!can('product.edit') || !ctx || !shop) return <NoAccess />;
  const canPrice = can('product.edit_price');
  const showCost = can('cost.view');
  const uomName = (c: string) => uoms.find((u) => u.code === c)?.name_bn ?? c;
  const unitOptions = (exclude: string[] = []) =>
    uoms.filter((u) => !exclude.includes(u.code)).map((u) => ({ value: u.code, label: u.name_bn }));

  async function save() {
    setErr(null);
    const sale = parseTaka(f.salePrice || '0');
    const min = parseTaka(f.minPrice || '0');
    const cost = parseTaka(f.openingCost || '0');
    const opening = num(f.openingQty || '0');
    const reorder = num(f.reorderLevel || '0');
    if (!f.name.trim()) return setErr('পণ্যের নাম দিন।');
    if (sale == null || min == null || cost == null) return setErr('দাম ঠিকভাবে লিখুন, যেমন 450 বা 450.50।');
    if (Number.isNaN(opening) || opening < 0 || Number.isNaN(reorder)) return setErr('পরিমাণ ঠিক নেই।');
    const base = uoms.find((u) => u.code === f.baseUom);
    if (base?.must_be_whole && !Number.isInteger(opening)) return setErr(`${base.name_bn} ভগ্নাংশে হয় না।`);
    if (opening > 0 && showCost && cost === 0) return setErr('আগের স্টকের ক্রয়মূল্য দিন, নইলে লাভ ভুল দেখাবে।');
    const altUnits: AltUnitInput[] = [];
    for (const a of alts) {
      const factor = num(a.factor);
      if (!(factor > 0)) return setErr(`১ ${uomName(a.uom)}-এ কত ${uomName(f.baseUom)}, সেটা লিখুন।`);
      const price = a.price ? parseTaka(a.price) : null;
      if (a.price && price == null) return setErr('এককের দাম ঠিক নেই।');
      altUnits.push({ uom: a.uom, factorToBase: factor, salePrice: price });
    }
    setBusy(true);
    try {
      const id = await createProduct(db, ctx!, {
        ...f, salePrice: sale, minPrice: min, reorderLevel: reorder, openingQty: opening, openingCost: cost, altUnits,
      }, shop!.shopLocationId);
      toast('পণ্য যোগ হয়েছে');
      router.replace({ pathname: '/products/[id]', params: { id } });
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen footer={<Button label="পণ্য সেভ করুন" icon="checkmark" size="lg" onPress={save} busy={busy} />}>
      <Notice text={err} />
      <Group title="পণ্য">
        <View style={{ padding: space.lg, paddingBottom: 4 }}>
          <Field label="নাম" value={f.name} onChangeText={set('name')} placeholder="যেমন: UPVC পাইপ ক্লাস বি" autoFocus />
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Field style={{ flex: 1 }} label="ব্র্যান্ড" value={f.brand} onChangeText={set('brand')} placeholder="RFL" />
            <Field style={{ flex: 1 }} label="সাইজ" value={f.size} onChangeText={set('size')} placeholder="১ ইঞ্চি" />
          </View>
          <Field label="ক্যাটাগরি" value={f.category} onChangeText={set('category')} placeholder="পাইপ, ফিটিংস, স্যানিটারি, টাইলস" />
          {more ? (
            <Animated.View entering={FadeInDown.duration(200)}>
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <Field style={{ flex: 1 }} label="গ্রেড" value={f.grade} onChangeText={set('grade')} />
                <Field style={{ flex: 1 }} label="রং" value={f.color} onChangeText={set('color')} />
              </View>
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <Field style={{ flex: 1 }} label="কোড" value={f.sku} onChangeText={set('sku')} />
                <Field style={{ flex: 1 }} label="বারকোড" value={f.barcode} onChangeText={set('barcode')} />
              </View>
            </Animated.View>
          ) : (
            <T v="label" c={color.cobalt} style={{ marginBottom: space.md }} onPress={() => setMore(true)}>+ গ্রেড, রং, কোড, বারকোড</T>
          )}
        </View>
      </Group>

      <Group title="মূল একক (স্টক এই এককে গোনা হবে)">
        <View style={{ padding: space.lg, paddingBottom: 4 }}>
          <Segmented scroll value={f.baseUom} onChange={(c) => { setF({ ...f, baseUom: c }); setAlts(alts.filter((a) => a.uom !== c)); }}
            options={unitOptions()} />
          {canPrice ? (
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Field style={{ flex: 1 }} label={`বিক্রয় মূল্য / ${uomName(f.baseUom)}`} value={f.salePrice} onChangeText={set('salePrice')}
                keyboardType="decimal-pad" suffix="৳" />
              <Field style={{ flex: 1 }} label="সর্বনিম্ন দাম" value={f.minPrice} onChangeText={set('minPrice')}
                keyboardType="decimal-pad" suffix="৳" hint="এর নিচে বেচতে অনুমতি লাগবে" />
            </View>
          ) : null}
        </View>
      </Group>

      <Group title="অন্য একক" action={
        <T v="label" c={color.cobalt} onPress={() => {
          const used = new Set([f.baseUom, ...alts.map((a) => a.uom)]);
          const next = uoms.find((u) => !used.has(u.code));
          if (next) setAlts([...alts, { key: Date.now(), uom: next.code, factor: '', price: '' }]);
        }}>+ একক যোগ</T>
      }>
        {alts.length ? alts.map((a, i) => (
          <Animated.View key={a.key} entering={FadeInDown.springify().damping(18)} exiting={FadeOut.duration(140)} layout={LinearTransition}
            style={{ padding: space.lg, paddingBottom: 4, borderTopWidth: i ? 1 : 0, borderColor: color.line }}>
            <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
              <View style={{ flex: 1 }}>
                <Segmented scroll value={a.uom} onChange={(c) => setAlts(alts.map((x) => (x.key === a.key ? { ...x, uom: c } : x)))}
                  options={unitOptions([f.baseUom, ...alts.filter((x) => x.key !== a.key).map((x) => x.uom)])} />
              </View>
              <IconButton icon="trash-outline" tone={color.khata} size={18} label="একক মুছুন"
                onPress={() => setAlts(alts.filter((x) => x.key !== a.key))} />
            </View>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Field style={{ flex: 1 }} label={`১ ${uomName(a.uom)} = কত ${uomName(f.baseUom)}`} value={a.factor} keyboardType="decimal-pad"
                onChangeText={(v) => setAlts(alts.map((x) => (x.key === a.key ? { ...x, factor: v } : x)))} />
              {canPrice ? (
                <Field style={{ flex: 1 }} label={`দাম / ${uomName(a.uom)}`} value={a.price} keyboardType="decimal-pad" suffix="৳"
                  placeholder="ঐচ্ছিক" onChangeText={(v) => setAlts(alts.map((x) => (x.key === a.key ? { ...x, price: v } : x)))} />
              ) : null}
            </View>
          </Animated.View>
        )) : (
          <View style={{ padding: space.lg }}>
            <T v="caption" c={color.muted}>
              যেমন পাইপ লেন্থে রাখলে «১ বান্ডিল = ১০ লেন্থ», বা পিসে রাখলে «১ ডজন = ১২ পিস»। মেমোতে যেকোনো এককে বেচা যাবে।
            </T>
          </View>
        )}
      </Group>

      <Group title="এখন দোকানে কত আছে">
        <View style={{ padding: space.lg, paddingBottom: 4 }}>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Field style={{ flex: 1 }} label={`পরিমাণ (${uomName(f.baseUom)})`} value={f.openingQty} onChangeText={set('openingQty')}
              keyboardType="decimal-pad" placeholder="0" />
            {showCost ? (
              <Field style={{ flex: 1 }} label={`ক্রয়মূল্য / ${uomName(f.baseUom)}`} value={f.openingCost} onChangeText={set('openingCost')}
                keyboardType="decimal-pad" suffix="৳" />
            ) : null}
          </View>
          <Field label="কত থাকলে সতর্ক করবে" value={f.reorderLevel} onChangeText={set('reorderLevel')}
            keyboardType="decimal-pad" placeholder="0" hint="স্টক এর নিচে নামলে হোমে «কম স্টক» দেখাবে।" />
        </View>
      </Group>
      <View style={{ height: 1, backgroundColor: 'transparent', borderRadius: radius.sm }} />
    </Screen>
  );
}
