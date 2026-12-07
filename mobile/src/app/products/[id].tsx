import { useCallback, useState } from 'react';
import { Text, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useSession } from '@/auth/session';
import { getProduct, postStockMovement, updateProductPrices, type MovementType, type ProductDetail } from '@/db/repo';
import { formatTaka, parseTaka, toBanglaDigits, fromBanglaDigits } from '@/domain/money';
import { formatQty, fromBaseMilli } from '@/domain/quantity';
import { Button, Card, Chips, ErrorText, Field, Label, Screen, Title, errMsg, C, s } from '@/ui/kit';

const MOVE_LABEL: Record<string, string> = {
  opening: 'প্রারম্ভিক · Opening',
  purchase_receipt: 'মাল এসেছে · Received',
  purchase_return: 'সাপ্লায়ারকে ফেরত · Return to supplier',
  sale_issue: 'বিক্রি · Sold',
  sale_return: 'কাস্টমার ফেরত · Customer return',
  adjustment_in: 'সমন্বয় + · Adjust +',
  adjustment_out: 'সমন্বয় − · Adjust −',
  damage_out: 'নষ্ট · Damaged',
  count_correction: 'গণনা সংশোধন · Count fix',
};

type Action = 'purchase_receipt' | 'adjustment_in' | 'adjustment_out' | 'damage_out';

export default function ProductDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { db, ctx, shop, can } = useSession();
  const [p, setP] = useState<ProductDetail | null>(null);
  const [action, setAction] = useState<Action | null>(null);
  const [uom, setUom] = useState('');
  const [qty, setQty] = useState('');
  const [cost, setCost] = useState('');
  const [reason, setReason] = useState('');
  const [price, setPrice] = useState({ sale: '', min: '', editing: false });
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => { getProduct(db, id).then(setP); }, [db, id]);
  useFocusEffect(load);
  if (!p || !ctx || !shop) return <Screen><Text>…</Text></Screen>;

  const showCost = can('cost.view');
  const unit = p.units.find((u) => u.uom_code === uom) ?? p.units.find((u) => u.factor_to_base === 1)!;
  const stockInUnits = p.units.map((u) => `${toBanglaDigits(formatQty(fromBaseMilli(p.qty_base, u.factor_to_base)))} ${u.name_bn}`);

  const actions: { value: Action; label: string; allowed: boolean }[] = [
    { value: 'purchase_receipt', label: 'মাল এসেছে · Stock in', allowed: can('purchase.create') },
    { value: 'adjustment_in', label: 'সমন্বয় +', allowed: can('stock.adjust') },
    { value: 'adjustment_out', label: 'সমন্বয় −', allowed: can('stock.adjust') },
    { value: 'damage_out', label: 'নষ্ট · Damaged', allowed: can('stock.adjust') },
  ];
  const allowed = actions.filter((a) => a.allowed);

  async function submitMove() {
    if (!action) return;
    setErr(null);
    const q = Number(fromBanglaDigits(qty));
    if (!(q > 0)) return setErr('পরিমাণ দিন / Enter quantity');
    let unitCostBase: number | undefined;
    if (action === 'purchase_receipt') {
      const c = parseTaka(cost);
      if (c == null || c <= 0) return setErr(`প্রতি ${unit.name_bn} ক্রয়মূল্য দিন / Enter cost`);
      unitCostBase = Math.round(c / unit.factor_to_base); // cost per base unit
    }
    setBusy(true);
    try {
      await postStockMovement(db, ctx!, {
        productId: p!.id, locationId: shop!.shopLocationId, type: action as MovementType, qty: q,
        uom: unit.uom_code, factor: unit.factor_to_base, unitCost: unitCostBase, reason,
      });
      setAction(null); setQty(''); setCost(''); setReason('');
      load();
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  async function savePrice() {
    const sale = parseTaka(price.sale);
    const min = parseTaka(price.min || '0');
    if (sale == null || min == null) return setErr('দাম সঠিক নয় / Invalid price');
    try {
      await updateProductPrices(db, ctx!, p!.id, sale, min);
      setPrice({ sale: '', min: '', editing: false });
      load();
    } catch (e) {
      setErr(errMsg(e));
    }
  }

  return (
    <Screen>
      <Title bn={p.name} en={[p.brand, p.category, p.size, p.grade, p.color].filter(Boolean).join(' · ')} />
      <ErrorText msg={err} />
      <Card>
        <Text style={s.muted}>বর্তমান স্টক · In stock</Text>
        <Text style={{ fontSize: 26, fontWeight: '700', color: p.qty_base <= 0 ? C.due : C.ink }}>{stockInUnits[0]}</Text>
        {stockInUnits.length > 1 ? <Text style={s.muted}>= {stockInUnits.slice(1).join('  ·  ')}</Text> : null}
      </Card>

      <Card>
        <View style={s.row}>
          <Text style={s.muted}>বিক্রয় মূল্য · Sale price</Text>
          <Text style={s.strong}>{formatTaka(p.sale_price)} / {p.uom_bn}</Text>
        </View>
        {p.units.filter((u) => u.factor_to_base !== 1).map((u) => (
          <View key={u.uom_code} style={s.row}>
            <Text style={s.muted}>১ {u.name_bn} = {toBanglaDigits(formatQty(u.factor_to_base))} {p.uom_bn}</Text>
            <Text style={s.muted}>{formatTaka(u.sale_price ?? Math.round(p.sale_price * u.factor_to_base))}</Text>
          </View>
        ))}
        {showCost ? (
          <View style={[s.row, { marginTop: 6 }]}>
            <Text style={s.muted}>গড় ক্রয়মূল্য · Avg cost</Text>
            <Text style={s.muted}>{formatTaka(p.avg_cost)} · সর্বনিম্ন {formatTaka(p.min_price)}</Text>
          </View>
        ) : null}
        {can('product.edit_price') && !price.editing ? (
          <Button label="দাম পরিবর্তন · Change price" kind="secondary" style={{ marginTop: 10 }}
            onPress={() => setPrice({ sale: String(p.sale_price / 100), min: String(p.min_price / 100), editing: true })} />
        ) : null}
        {price.editing ? (
          <View style={{ marginTop: 10 }}>
            <Field bn="নতুন বিক্রয় মূল্য" value={price.sale} onChangeText={(v) => setPrice({ ...price, sale: v })}
              keyboardType="decimal-pad" />
            <Field bn="সর্বনিম্ন দাম" value={price.min} onChangeText={(v) => setPrice({ ...price, min: v })}
              keyboardType="decimal-pad" />
            <Button label="সংরক্ষণ · Save price" onPress={savePrice} />
          </View>
        ) : null}
      </Card>

      {allowed.length ? (
        <Card>
          <Label bn="স্টক আপডেট" en="Update stock" />
          <Chips value={action ?? ('' as Action)} onChange={(v) => { setAction(v); setErr(null); }} options={allowed} />
          {action ? (
            <View>
              <Chips value={unit.uom_code} onChange={setUom}
                options={p.units.map((u) => ({ value: u.uom_code, label: u.name_bn }))} />
              <Field bn={`পরিমাণ (${unit.name_bn})`} value={qty} onChangeText={setQty} keyboardType="decimal-pad" />
              {action === 'purchase_receipt' ? (
                <Field bn={`ক্রয়মূল্য / ${unit.name_bn}`} en="Cost" value={cost} onChangeText={setCost}
                  keyboardType="decimal-pad" />
              ) : null}
              <Field bn="কারণ / নোট" en={action === 'purchase_receipt' ? 'Supplier, chalan no.' : 'Reason (required)'}
                value={reason} onChangeText={setReason} />
              <Button label="নিশ্চিত করুন · Confirm" onPress={submitMove} busy={busy} />
            </View>
          ) : null}
        </Card>
      ) : null}

      <Label bn="স্টকের ইতিহাস" en="Stock history (cannot be edited; mistakes are fixed with a new entry)" />
      {p.movements.map((m) => (
        <Card key={m.id}>
          <View style={s.row}>
            <Text style={{ fontWeight: '600' }}>{MOVE_LABEL[m.movement_type] ?? m.movement_type}</Text>
            <Text style={{ fontWeight: '700', color: m.qty_base < 0 ? C.due : C.ok }}>
              {m.qty_base > 0 ? '+' : ''}{toBanglaDigits(formatQty(fromBaseMilli(m.qty_base)))} {p.uom_bn}
            </Text>
          </View>
          <Text style={s.muted}>
            {toBanglaDigits(m.business_date)} · {m.created_by_name ?? ''}{m.reason ? ` · ${m.reason}` : ''}
            {showCost && m.unit_cost ? ` · ${formatTaka(m.unit_cost)}` : ''}
          </Text>
        </Card>
      ))}
    </Screen>
  );
}
