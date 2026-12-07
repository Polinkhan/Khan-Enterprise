import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useSession } from '@/auth/session';
import { createProduct, listUoms, type AltUnitInput, type UomRow } from '@/db/repo';
import { fromBanglaDigits, parseTaka } from '@/domain/money';
import { Button, Card, ErrorText, Field, Label, NoAccess, Screen, errMsg, C, s } from '@/ui/kit';

function num(v: string): number {
  const n = Number(fromBanglaDigits(v).replace(/,/g, ''));
  return Number.isFinite(n) ? n : NaN;
}

export default function NewProduct() {
  const { db, ctx, shop, can } = useSession();
  const [uoms, setUoms] = useState<UomRow[]>([]);
  const [f, setF] = useState({
    name: '', brand: '', category: '', size: '', grade: '', color: '', sku: '', barcode: '',
    baseUom: 'pcs', salePrice: '', minPrice: '', reorderLevel: '0', openingQty: '0', openingCost: '',
  });
  const [alts, setAlts] = useState<{ uom: string; factor: string; price: string }[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (v: string) => setF({ ...f, [k]: v });

  useEffect(() => { listUoms(db).then(setUoms); }, [db]);
  if (!can('product.edit') || !ctx || !shop) return <NoAccess />;
  const canPrice = can('product.edit_price');
  const showCost = can('cost.view');
  const uomName = (c: string) => uoms.find((u) => u.code === c)?.name_bn ?? c;

  async function save() {
    setErr(null);
    const sale = parseTaka(f.salePrice || '0');
    const min = parseTaka(f.minPrice || '0');
    const cost = parseTaka(f.openingCost || '0');
    const opening = num(f.openingQty || '0');
    const reorder = num(f.reorderLevel || '0');
    if (!f.name.trim()) return setErr('পণ্যের নাম দিন / Enter a product name');
    if (sale == null || min == null || cost == null) return setErr('দাম সঠিকভাবে লিখুন / Enter valid prices');
    if (Number.isNaN(opening) || opening < 0 || Number.isNaN(reorder)) return setErr('পরিমাণ সঠিক নয় / Invalid quantity');
    const base = uoms.find((u) => u.code === f.baseUom);
    if (base?.must_be_whole && !Number.isInteger(opening)) return setErr(`${base.name_bn} ভগ্নাংশে হয় না / Must be whole`);
    if (opening > 0 && showCost && cost === 0) return setErr('প্রারম্ভিক স্টকের ক্রয়মূল্য দিন / Enter opening cost');
    const altUnits: AltUnitInput[] = [];
    for (const a of alts) {
      const factor = num(a.factor);
      if (!(factor > 0)) return setErr(`${uomName(a.uom)}: রূপান্তর সংখ্যা দিন / Enter conversion`);
      const price = a.price ? parseTaka(a.price) : null;
      if (a.price && price == null) return setErr('দাম সঠিক নয় / Invalid price');
      altUnits.push({ uom: a.uom, factorToBase: factor, salePrice: price });
    }
    setBusy(true);
    try {
      const id = await createProduct(db, ctx!, {
        ...f, salePrice: sale, minPrice: min, reorderLevel: reorder, openingQty: opening, openingCost: cost, altUnits,
      }, shop!.shopLocationId);
      router.replace({ pathname: '/products/[id]', params: { id } });
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  const unitPicker = (value: string, onPick: (c: string) => void, exclude: string[] = []) => (
    <View style={s.chips}>
      {uoms.filter((u) => !exclude.includes(u.code)).map((u) => (
        <Pressable key={u.code} onPress={() => onPick(u.code)}
          style={[s.chip, value === u.code && { backgroundColor: C.brand, borderColor: C.brand }]}>
          <Text style={{ color: value === u.code ? '#fff' : C.ink }}>{u.name_bn}</Text>
        </Pressable>
      ))}
    </View>
  );

  return (
    <Screen>
      <ErrorText msg={err} />
      <Field bn="পণ্যের নাম" en="Name" value={f.name} onChangeText={set('name')}
        placeholder="যেমন: UPVC পাইপ ১ ইঞ্চি ক্লাস বি" />
      <Field bn="ব্র্যান্ড" en="Brand" value={f.brand} onChangeText={set('brand')} placeholder="RFL, National, RAK…" />
      <Field bn="ক্যাটাগরি" en="Category" value={f.category} onChangeText={set('category')}
        placeholder="পাইপ, ফিটিংস, স্যানিটারি, টাইলস…" />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ flex: 1 }}><Field bn="সাইজ" en="Size" value={f.size} onChangeText={set('size')} /></View>
        <View style={{ flex: 1 }}><Field bn="গ্রেড" en="Grade" value={f.grade} onChangeText={set('grade')} /></View>
        <View style={{ flex: 1 }}><Field bn="রং" en="Colour" value={f.color} onChangeText={set('color')} /></View>
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ flex: 1 }}><Field bn="কোড" en="SKU" value={f.sku} onChangeText={set('sku')} /></View>
        <View style={{ flex: 1 }}><Field bn="বারকোড" en="Barcode" value={f.barcode} onChangeText={set('barcode')} /></View>
      </View>

      <Label bn="মূল একক (স্টক এই এককে)" en="Base unit, stock is kept in this" />
      {unitPicker(f.baseUom, (c) => { setF({ ...f, baseUom: c }); setAlts(alts.filter((a) => a.uom !== c)); })}

      {canPrice ? (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <View style={{ flex: 1 }}>
            <Field bn={`বিক্রয় মূল্য / ${uomName(f.baseUom)}`} en="Sale price" value={f.salePrice}
              onChangeText={set('salePrice')} keyboardType="decimal-pad" />
          </View>
          <View style={{ flex: 1 }}>
            <Field bn="সর্বনিম্ন দাম" en="Min price" value={f.minPrice} onChangeText={set('minPrice')}
              keyboardType="decimal-pad" hint="এর নিচে বিক্রি করতে অনুমতি লাগবে" />
          </View>
        </View>
      ) : null}

      <Card>
        <Label bn="অন্য একক" en="Other units, e.g. 1 bundle = 10 length" />
        {alts.map((a, i) => (
          <View key={i} style={{ marginBottom: 8 }}>
            {unitPicker(a.uom, (c) => setAlts(alts.map((x, j) => (j === i ? { ...x, uom: c } : x))),
              [f.baseUom, ...alts.filter((_, j) => j !== i).map((x) => x.uom)])}
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
              <View style={{ flex: 1 }}>
                <Field bn={`১ ${uomName(a.uom)} = কত ${uomName(f.baseUom)}`} value={a.factor} keyboardType="decimal-pad"
                  onChangeText={(v) => setAlts(alts.map((x, j) => (j === i ? { ...x, factor: v } : x)))} />
              </View>
              {canPrice ? (
                <View style={{ flex: 1 }}>
                  <Field bn={`দাম / ${uomName(a.uom)}`} en="optional" value={a.price} keyboardType="decimal-pad"
                    onChangeText={(v) => setAlts(alts.map((x, j) => (j === i ? { ...x, price: v } : x)))} />
                </View>
              ) : null}
            </View>
            <Button label="মুছুন · Remove" kind="secondary" onPress={() => setAlts(alts.filter((_, j) => j !== i))} />
          </View>
        ))}
        <Button label="+ একক যোগ করুন · Add unit" kind="secondary" onPress={() => {
          const used = new Set([f.baseUom, ...alts.map((a) => a.uom)]);
          const next = uoms.find((u) => !used.has(u.code));
          if (next) setAlts([...alts, { uom: next.code, factor: '', price: '' }]);
        }} />
      </Card>

      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Field bn="প্রারম্ভিক স্টক" en={`Opening qty (${uomName(f.baseUom)})`} value={f.openingQty}
            onChangeText={set('openingQty')} keyboardType="decimal-pad" />
        </View>
        {showCost ? (
          <View style={{ flex: 1 }}>
            <Field bn="ক্রয়মূল্য / একক" en="Cost per unit" value={f.openingCost} onChangeText={set('openingCost')}
              keyboardType="decimal-pad" />
          </View>
        ) : null}
      </View>
      <Field bn="কম স্টক সতর্কতা" en="Low-stock alert at" value={f.reorderLevel} onChangeText={set('reorderLevel')}
        keyboardType="decimal-pad" />
      <Button label="সংরক্ষণ করুন · Save" onPress={save} busy={busy} />
    </Screen>
  );
}
