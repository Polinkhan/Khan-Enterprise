import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSession } from '@/auth/session';
import { getProduct, postStockMovement, updateProductPrices, type MovementType, type ProductDetail } from '@/db/repo';
import { formatTaka, fromBanglaDigits, parseTaka, toBanglaDigits } from '@/domain/money';
import { formatQty, fromBaseMilli } from '@/domain/quantity';
import {
  Button, Field, Group, IconTile, Notice, Pill, Row, Screen, Segmented, Sheet, T, Tap, color, errMsg, radius, space, st,
  useToast, type IconName,
} from '@/ui/kit';

const MOVE: Record<string, { label: string; icon: IconName }> = {
  opening: { label: 'শুরুর স্টক', icon: 'flag-outline' },
  purchase_receipt: { label: 'মাল এসেছে', icon: 'download-outline' },
  purchase_return: { label: 'সাপ্লায়ারকে ফেরত', icon: 'arrow-undo-outline' },
  sale_issue: { label: 'বিক্রি', icon: 'receipt-outline' },
  sale_return: { label: 'ফেরত এসেছে', icon: 'return-down-back-outline' },
  adjustment_in: { label: 'সমন্বয় (+)', icon: 'add-circle-outline' },
  adjustment_out: { label: 'সমন্বয় (−)', icon: 'remove-circle-outline' },
  damage_out: { label: 'নষ্ট', icon: 'warning-outline' },
  count_correction: { label: 'গণনা সংশোধন', icon: 'calculator-outline' },
};

type Action = 'purchase_receipt' | 'adjustment_in' | 'adjustment_out' | 'damage_out';
const ACTION_UI: Record<Action, { title: string; icon: IconName; tone: string }> = {
  purchase_receipt: { title: 'মাল এসেছে', icon: 'download', tone: color.ledger },
  adjustment_in: { title: 'স্টক বাড়ান', icon: 'add-circle', tone: color.cobalt },
  adjustment_out: { title: 'স্টক কমান', icon: 'remove-circle', tone: color.amber },
  damage_out: { title: 'নষ্ট মাল', icon: 'warning', tone: color.khata },
};

export default function ProductDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const toast = useToast();
  const { db, ctx, shop, can } = useSession();
  const [p, setP] = useState<ProductDetail | null>(null);
  const [action, setAction] = useState<Action | null>(null);
  const [uom, setUom] = useState('');
  const [qty, setQty] = useState('');
  const [cost, setCost] = useState('');
  const [reason, setReason] = useState('');
  const [price, setPrice] = useState<{ sale: string; min: string } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => { getProduct(db, id).then(setP); }, [db, id]);
  useFocusEffect(load);
  if (!p || !ctx || !shop) return <Screen><View /></Screen>;

  const showCost = can('cost.view');
  const unit = p.units.find((u) => u.uom_code === uom) ?? p.units.find((u) => u.factor_to_base === 1)!;
  const out = p.qty_base <= 0;
  const low = !out && p.qty_base <= p.reorder_level;
  const actions = ([
    ['purchase_receipt', can('purchase.create')], ['adjustment_in', can('stock.adjust')],
    ['adjustment_out', can('stock.adjust')], ['damage_out', can('stock.adjust')],
  ] as [Action, boolean][]).filter(([, ok]) => ok).map(([a]) => a);

  function close() { setAction(null); setPrice(null); setQty(''); setCost(''); setReason(''); setErr(null); }

  async function submitMove() {
    if (!action) return;
    setErr(null);
    const q = Number(fromBanglaDigits(qty));
    if (!(q > 0)) return setErr('পরিমাণ দিন।');
    let unitCostBase: number | undefined;
    if (action === 'purchase_receipt') {
      const c = parseTaka(cost);
      if (c == null || c <= 0) return setErr(`প্রতি ${unit.name_bn} ক্রয়মূল্য দিন।`);
      unitCostBase = Math.round(c / unit.factor_to_base);
    }
    setBusy(true);
    try {
      await postStockMovement(db, ctx!, {
        productId: p!.id, locationId: shop!.shopLocationId, type: action as MovementType, qty: q,
        uom: unit.uom_code, factor: unit.factor_to_base, unitCost: unitCostBase, reason,
      });
      toast(`${ACTION_UI[action].title}: ${toBanglaDigits(formatQty(q))} ${unit.name_bn}`);
      close();
      load();
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  async function savePrice() {
    if (!price) return;
    const sale = parseTaka(price.sale);
    const min = parseTaka(price.min || '0');
    if (sale == null || min == null) return setErr('দাম ঠিক নেই।');
    setBusy(true);
    try {
      await updateProductPrices(db, ctx!, p!.id, sale, min);
      toast('দাম পরিবর্তন হয়েছে');
      close();
      load();
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Stack.Screen options={{ title: '' }} />
      <T v="title">{p.name}</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6, marginBottom: space.lg }}>
        {[p.brand, p.category, p.size, p.grade, p.color].filter(Boolean).map((x) => (
          <Pill key={x} label={x!} tone={color.inkSoft} />
        ))}
      </View>

      <View style={{ backgroundColor: out ? color.khataSoft : low ? color.amberSoft : color.surface, borderRadius: radius.xl, padding: space.xl, borderWidth: 1, borderColor: out || low ? 'transparent' : color.line, marginBottom: space.lg }}>
        <View style={st.row}>
          <T v="label" c={color.muted}>দোকানে আছে</T>
          {out ? <Pill label="স্টক শেষ" tone={color.khata} /> : low ? <Pill label="কম স্টক" tone={color.amber} /> : null}
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
          <T v="hero" c={out ? color.khata : low ? color.amber : color.ink}>{toBanglaDigits(formatQty(fromBaseMilli(p.qty_base)))}</T>
          <T v="heading" c={color.muted}>{p.uom_bn}</T>
        </View>
        {p.units.filter((u) => u.factor_to_base !== 1).map((u) => (
          <T key={u.uom_code} v="caption" c={color.muted}>
            = {toBanglaDigits(formatQty(fromBaseMilli(p.qty_base, u.factor_to_base)))} {u.name_bn}
          </T>
        ))}
      </View>

      {actions.length ? (
        <View style={{ flexDirection: 'row', gap: 10, marginBottom: space.xl }}>
          {actions.map((a) => (
            <Tap key={a} haptic onPress={() => { setAction(a); setUom(''); }} style={{ flex: 1, alignItems: 'center', gap: 6 }}>
              <View style={{ width: 54, height: 54, borderRadius: 18, backgroundColor: ACTION_UI[a].tone + '14', alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name={ACTION_UI[a].icon} size={24} color={ACTION_UI[a].tone} />
              </View>
              <T v="micro" c={color.inkSoft} style={{ fontSize: 12, textAlign: 'center' }}>{ACTION_UI[a].title}</T>
            </Tap>
          ))}
        </View>
      ) : null}

      <Group title="দাম" action={can('product.edit_price') ? (
        <T v="label" c={color.cobalt} onPress={() => setPrice({ sale: String(p.sale_price / 100), min: String(p.min_price / 100) })}>পরিবর্তন</T>
      ) : undefined}>
        <Row title={`১ ${p.uom_bn}`} right={<T v="bodyStrong">{formatTaka(p.sale_price)}</T>} last={p.units.length <= 1 && !showCost} />
        {p.units.filter((u) => u.factor_to_base !== 1).map((u, i, arr) => (
          <Row key={u.uom_code} title={`১ ${u.name_bn}`} subtitle={`${toBanglaDigits(formatQty(u.factor_to_base))} ${p.uom_bn}`}
            right={<T v="bodyStrong">{formatTaka(u.sale_price ?? Math.round(p.sale_price * u.factor_to_base))}</T>}
            last={i === arr.length - 1 && !showCost} />
        ))}
        {showCost ? (
          <Row title="গড় ক্রয়মূল্য" subtitle={`সর্বনিম্ন বিক্রয় ${formatTaka(p.min_price)}`}
            right={<T v="bodyStrong" c={color.muted}>{formatTaka(p.avg_cost)}</T>} last />
        ) : null}
      </Group>

      <Group title="স্টকের ইতিহাস">
        {p.movements.length ? p.movements.map((m, i) => {
          const meta = MOVE[m.movement_type] ?? { label: m.movement_type, icon: 'ellipse-outline' as IconName };
          const inbound = m.qty_base > 0;
          return (
            <Row key={m.id} last={i === p.movements.length - 1}
              left={<IconTile icon={meta.icon} tone={inbound ? color.ledger : color.khata} />}
              title={meta.label}
              subtitle={[toBanglaDigits(m.business_date.split('-').reverse().join('/')), m.created_by_name, m.reason,
                showCost && m.unit_cost ? `${formatTaka(m.unit_cost)} / ${p.uom_bn}` : null].filter(Boolean).join('   ')}
              right={<T v="bodyStrong" c={inbound ? color.ledger : color.khata}>
                {inbound ? '+' : ''}{toBanglaDigits(formatQty(fromBaseMilli(m.qty_base)))}
              </T>} />
          );
        }) : <Row title="এখনও কোনো লেনদেন নেই" last />}
      </Group>
      <T v="caption" c={color.faint} style={{ textAlign: 'center', marginTop: -12 }}>
        ইতিহাস মোছা যায় না। ভুল হলে উল্টো এন্ট্রি দিন।
      </T>

      <Sheet visible={action !== null} onClose={close} title={action ? ACTION_UI[action].title : ''}>
        <Notice text={err} />
        {p.units.length > 1 ? (
          <Segmented value={unit.uom_code} onChange={setUom} options={p.units.map((u) => ({ value: u.uom_code, label: u.name_bn }))} />
        ) : null}
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Field style={{ flex: 1 }} label={`পরিমাণ (${unit.name_bn})`} value={qty} onChangeText={setQty} keyboardType="decimal-pad" autoFocus />
          {action === 'purchase_receipt' ? (
            <Field style={{ flex: 1 }} label={`ক্রয়মূল্য / ${unit.name_bn}`} value={cost} onChangeText={setCost} keyboardType="decimal-pad" suffix="৳" />
          ) : null}
        </View>
        <Field label={action === 'purchase_receipt' ? 'সাপ্লায়ার বা চালান নম্বর' : 'কারণ'} value={reason} onChangeText={setReason}
          placeholder={action === 'damage_out' ? 'যেমন: ফাটা' : action === 'purchase_receipt' ? 'ঐচ্ছিক' : 'অবশ্যই লিখুন'} />
        <Button label="নিশ্চিত করুন" icon="checkmark" onPress={submitMove} busy={busy} />
      </Sheet>

      <Sheet visible={price !== null} onClose={close} title="দাম পরিবর্তন">
        <Notice text={err} />
        {price ? (
          <>
            <Field label={`বিক্রয় মূল্য / ${p.uom_bn}`} value={price.sale} onChangeText={(v) => setPrice({ ...price, sale: v })}
              keyboardType="decimal-pad" suffix="৳" autoFocus />
            <Field label="সর্বনিম্ন দাম" value={price.min} onChangeText={(v) => setPrice({ ...price, min: v })}
              keyboardType="decimal-pad" suffix="৳" />
            <Button label="দাম সেভ করুন" icon="checkmark" onPress={savePrice} busy={busy} />
          </>
        ) : null}
      </Sheet>
    </Screen>
  );
}
