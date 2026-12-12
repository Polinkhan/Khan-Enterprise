import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSession } from '@/auth/session';
import { getProduct, postStockMovement, removeProductPhoto, setProductPhoto, updateProductPrices } from '@/api/shop';
import type { MovementType, ProductDetail } from '@/db/repo';
import { fromBanglaDigits, parseTaka } from '@/domain/money';
import { fromBaseMilli } from '@/domain/quantity';
import { useI18n, type StringKey } from '@/i18n';
import {
  Button, Field, Group, IconTile, Notice, Pill, Row, Screen, Segmented, Sheet, T, Tap, color, radius, space, st,
  useToast, type IconName,
} from '@/ui/kit';
import { PhotoSlot } from '@/ui/ProductPhoto';

const MOVE_ICON: Record<string, IconName> = {
  opening: 'flag-outline', purchase_receipt: 'download-outline', purchase_return: 'arrow-undo-outline',
  sale_issue: 'receipt-outline', sale_return: 'return-down-back-outline', adjustment_in: 'add-circle-outline',
  adjustment_out: 'remove-circle-outline', damage_out: 'warning-outline', count_correction: 'calculator-outline',
};

type Action = 'purchase_receipt' | 'adjustment_in' | 'adjustment_out' | 'damage_out';
const ACTION_UI: Record<Action, { icon: IconName; tone: string }> = {
  purchase_receipt: { icon: 'download', tone: color.ledger },
  adjustment_in: { icon: 'add-circle', tone: color.cobalt },
  adjustment_out: { icon: 'remove-circle', tone: color.amber },
  damage_out: { icon: 'warning', tone: color.khata },
};

export default function ProductDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const toast = useToast();
  const { t, money, qty: fmtQty, day, unitName, err: localErr } = useI18n();
  const { api, can } = useSession();
  const [p, setP] = useState<ProductDetail | null>(null);
  const [action, setAction] = useState<Action | null>(null);
  const [uom, setUom] = useState('');
  const [qty, setQty] = useState('');
  const [cost, setCost] = useState('');
  const [reason, setReason] = useState('');
  const [price, setPrice] = useState<{ sale: string; min: string } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => { getProduct(api, id).then(setP).catch(() => {}); }, [api, id]);
  useFocusEffect(load);
  if (!p) return <Screen><View /></Screen>;

  const showCost = can('cost.view');
  const unit = p.units.find((u) => u.uom_code === uom) ?? p.units.find((u) => u.factor_to_base === 1)!;
  const unitLabel = unitName(unit);
  const baseLabel = unitName({ name_bn: p.uom_bn, name_en: p.uom_en });
  const out = p.qty_base <= 0;
  const low = !out && p.qty_base <= p.reorder_level;
  const actions = ([
    ['purchase_receipt', can('purchase.create')], ['adjustment_in', can('stock.adjust')],
    ['adjustment_out', can('stock.adjust')], ['damage_out', can('stock.adjust')],
  ] as [Action, boolean][]).filter(([, ok]) => ok).map(([a]) => a);
  const actLabel = (a: Action) => t(`pd.act.${a}` as StringKey);

  function close() { setAction(null); setPrice(null); setQty(''); setCost(''); setReason(''); setErr(null); }

  async function submitMove() {
    if (!action) return;
    setErr(null);
    const q = Number(fromBanglaDigits(qty));
    if (!(q > 0)) return setErr(t('pd.errQty'));
    let unitCostBase: number | undefined;
    if (action === 'purchase_receipt') {
      const c = parseTaka(cost);
      if (c == null || c <= 0) return setErr(t('pd.errCost', { unit: unitLabel }));
      unitCostBase = Math.round(c / unit.factor_to_base);
    }
    setBusy(true);
    try {
      await postStockMovement(api, {
        productId: p!.id, type: action as MovementType, qty: q, uom: unit.uom_code, unitCost: unitCostBase, reason,
      });
      toast(t('pd.moveToast', { action: actLabel(action), qty: fmtQty(q), unit: unitLabel }));
      close();
      load();
    } catch (e) {
      setErr(localErr(e));
    } finally {
      setBusy(false);
    }
  }

  async function savePrice() {
    if (!price) return;
    const sale = parseTaka(price.sale);
    const min = parseTaka(price.min || '0');
    if (sale == null || min == null) return setErr(t('pd.errPrice'));
    setBusy(true);
    try {
      await updateProductPrices(api, p!.id, sale, min);
      toast(t('pd.priceToast'));
      close();
      load();
    } catch (e) {
      setErr(localErr(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <View style={{ flexDirection: 'row', gap: 14, alignItems: 'flex-start', marginBottom: space.lg }}>
        <PhotoSlot id={p.id} photoAt={p.photo_at} size={84} disabled={!can('product.edit')}
          onPicked={async (ph) => {
            try { await setProductPhoto(api, p.id, ph.base64); toast(t('photo.saved')); load(); } catch (e) { toast(localErr(e), 'error'); }
          }}
          onRemove={async () => {
            try { await removeProductPhoto(api, p.id); toast(t('photo.removed')); load(); } catch (e) { toast(localErr(e), 'error'); }
          }} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <T v="title">{p.name}</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
            {[p.brand, p.category, p.size, p.grade, p.color].filter(Boolean).map((x) => (
              <Pill key={x} label={x!} tone={color.inkSoft} />
            ))}
          </View>
        </View>
      </View>

      <View style={{ backgroundColor: out ? color.khataSoft : low ? color.amberSoft : color.surface, borderRadius: radius.xl, padding: space.xl, borderWidth: 1, borderColor: out || low ? 'transparent' : color.line, marginBottom: space.lg }}>
        <View style={st.row}>
          <T v="label" c={color.muted}>{t('pd.inStock')}</T>
          {out ? <Pill label={t('pd.outPill')} tone={color.khata} /> : low ? <Pill label={t('pd.lowPill')} tone={color.amber} /> : null}
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
          <T v="hero" c={out ? color.khata : low ? color.amber : color.ink}>{fmtQty(fromBaseMilli(p.qty_base))}</T>
          <T v="heading" c={color.muted}>{baseLabel}</T>
        </View>
        {p.units.filter((u) => u.factor_to_base !== 1).map((u) => (
          <T key={u.uom_code} v="caption" c={color.muted}>= {fmtQty(fromBaseMilli(p.qty_base, u.factor_to_base))} {unitName(u)}</T>
        ))}
      </View>

      {actions.length ? (
        <View style={{ flexDirection: 'row', gap: 10, marginBottom: space.xl }}>
          {actions.map((a) => (
            <Tap key={a} haptic onPress={() => { setAction(a); setUom(''); }} style={{ flex: 1, alignItems: 'center', gap: 6 }}>
              <View style={{ width: 54, height: 54, borderRadius: 18, backgroundColor: ACTION_UI[a].tone + '14', alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name={ACTION_UI[a].icon} size={24} color={ACTION_UI[a].tone} />
              </View>
              <T v="micro" c={color.inkSoft} style={{ fontSize: 12, textAlign: 'center' }}>{actLabel(a)}</T>
            </Tap>
          ))}
        </View>
      ) : null}

      <Group title={t('pd.prices')} action={can('product.edit_price') ? (
        <T v="label" c={color.cobalt} onPress={() => setPrice({ sale: String(p.sale_price / 100), min: String(p.min_price / 100) })}>{t('common.change')}</T>
      ) : undefined}>
        {showCost ? (
          <Row title={t('pd.avgCost')} right={<T v="bodyStrong" c={color.muted}>{money(p.avg_cost)}</T>} />
        ) : null}
        <Row title={t('pd.one', { unit: baseLabel })} right={<T v="bodyStrong">{money(p.sale_price)}</T>} />
        {p.units.filter((u) => u.factor_to_base !== 1).map((u) => (
          <Row key={u.uom_code} title={t('pd.one', { unit: unitName(u) })} subtitle={`${fmtQty(u.factor_to_base)} ${baseLabel}`}
            right={<T v="bodyStrong">{money(u.sale_price ?? Math.round(p.sale_price * u.factor_to_base))}</T>}
            />
        ))}
        <Row title={t('pd.minSaleRow')} subtitle={t('pd.one', { unit: baseLabel })} right={<T v="bodyStrong">{money(p.min_price)}</T>} last />
      </Group>

      <Group title={t('pd.history')}>
        {p.movements.length ? p.movements.map((m, i) => {
          const inbound = m.qty_base > 0;
          return (
            <Row key={m.id} last={i === p.movements.length - 1}
              left={<IconTile icon={MOVE_ICON[m.movement_type] ?? 'ellipse-outline'} tone={inbound ? color.ledger : color.khata} />}
              title={t(`pd.mv.${m.movement_type}` as StringKey)}
              subtitle={[day(m.business_date), m.created_by_name, m.reason,
                showCost && m.unit_cost ? `${money(m.unit_cost)} / ${baseLabel}` : null].filter(Boolean).join('   ')}
              right={<T v="bodyStrong" c={inbound ? color.ledger : color.khata}>
                {inbound ? '+' : ''}{fmtQty(fromBaseMilli(m.qty_base))}
              </T>} />
          );
        }) : <Row title={t('pd.noHistory')} last />}
      </Group>
      <T v="caption" c={color.faint} style={{ textAlign: 'center', marginTop: -12 }}>{t('pd.historyHint')}</T>

      <Sheet visible={action !== null} onClose={close} title={action ? actLabel(action) : ''}>
        <Notice text={err} />
        {p.units.length > 1 ? (
          <Segmented value={unit.uom_code} onChange={setUom} options={p.units.map((u) => ({ value: u.uom_code, label: unitName(u) }))} />
        ) : null}
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Field style={{ flex: 1 }} label={t('prod.qtyUnit', { unit: unitLabel })} value={qty} onChangeText={setQty} keyboardType="decimal-pad" autoFocus />
          {action === 'purchase_receipt' ? (
            <Field style={{ flex: 1 }} label={t('prod.costUnit', { unit: unitLabel })} value={cost} onChangeText={setCost} keyboardType="decimal-pad" suffix="৳" />
          ) : null}
        </View>
        <Field label={action === 'purchase_receipt' ? t('pd.supplierRef') : t('common.reason')} value={reason} onChangeText={setReason}
          placeholder={action === 'damage_out' ? t('pd.damagePh') : action === 'purchase_receipt' ? t('common.optional') : t('pd.requiredPh')} />
        <Button label={t('common.confirm')} icon="checkmark" onPress={submitMove} busy={busy} />
      </Sheet>

      <Sheet visible={price !== null} onClose={close} title={t('pd.priceTitle')}>
        <Notice text={err} />
        {price ? (
          <>
            <Field label={t('prod.salePrice', { unit: baseLabel })} value={price.sale} onChangeText={(v) => setPrice({ ...price, sale: v })}
              keyboardType="decimal-pad" suffix="৳" autoFocus />
            <Field label={t('prod.minPrice')} value={price.min} onChangeText={(v) => setPrice({ ...price, min: v })}
              keyboardType="decimal-pad" suffix="৳" />
            <Button label={t('pd.savePrice')} icon="checkmark" onPress={savePrice} busy={busy} />
          </>
        ) : null}
      </Sheet>
    </Screen>
  );
}
