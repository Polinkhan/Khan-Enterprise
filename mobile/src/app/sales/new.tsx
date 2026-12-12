import { useEffect, useMemo, useState } from 'react';
import { FlatList, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import Animated, { Easing, FadeIn, FadeOut, LinearTransition } from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { useSession } from '@/auth/session';
import { listParties, listProducts, postSale, productUnits } from '@/api/shop';
import type { PartyListRow, PayMethod, ProductListRow } from '@/db/repo';
import { NeedsApproval } from '@/db/sales';
import { computeMemo } from '@/domain/sale';
import { fromBanglaDigits, parseTaka } from '@/domain/money';
import { formatQty, fromBaseMilli } from '@/domain/quantity';
import { useI18n } from '@/i18n';
import { KIND_KEY, METHOD_KEY } from '@/ui/labels';
import {
  Avatar, Button, Dashes, Field, Group, IconButton, IconTile, NoAccess, Notice, Row, Screen, SearchBar,
  Segmented, Sheet, T, Tap, color, radius, space, st, useTextStyle, useToast,
} from '@/ui/kit';
import { Select } from '@/ui/Select';
import { motion } from '@/ui/theme';

const lineLayout = LinearTransition.duration(motion.base).easing(Easing.out(Easing.cubic));

type Unit = Awaited<ReturnType<typeof productUnits>>[number];
interface Line {
  key: string; productId: string; name: string; stockBase: number; units: Unit[];
  uom: string; qty: string; price: string; discount: string; showDiscount: boolean;
}
interface Pay { method: PayMethod; amount: string; trx: string }

const money0 = (v: string) => (v.trim() ? parseTaka(v) : 0);
const qtyNum = (v: string) => {
  const n = Number(fromBanglaDigits(v).replace(/,/g, ''));
  return Number.isFinite(n) ? n : NaN;
};
const takaInput = (p: number) => String(p / 100);
const METHODS: PayMethod[] = ['cash', 'bkash', 'nagad', 'rocket', 'bank', 'cheque'];

/** Search list shown inside a bottom sheet. */
function SearchSheet<R extends { id: string }>({
  visible, onClose, title, placeholder, search, renderRow, onPick, empty,
}: {
  visible: boolean; onClose: () => void; title: string; placeholder: string; search: (q: string) => Promise<R[]>;
  renderRow: (r: R, i: number, n: number) => React.ReactNode; onPick: (r: R) => void; empty: string;
}) {
  const [q, setQ] = useState('');
  const [rows, setRows] = useState<R[]>([]);
  useEffect(() => {
    if (!visible) return;
    let live = true;
    search(q).then((r) => { if (live) setRows(r.slice(0, 40)); });
    return () => { live = false; };
  }, [q, search, visible]);
  return (
    <Sheet visible={visible} onClose={() => { setQ(''); onClose(); }} title={title} tall>
      <SearchBar value={q} onChangeText={setQ} placeholder={placeholder} autoFocus />
      <FlatList
        data={rows}
        keyExtractor={(r) => r.id}
        keyboardShouldPersistTaps="handled"
        style={{ flexGrow: 0 }}
        ListEmptyComponent={<T v="body" c={color.muted} style={{ textAlign: 'center', paddingVertical: 32 }}>{empty}</T>}
        renderItem={({ item, index }) => (
          <Tap onPress={() => { onPick(item); setQ(''); }}>
            <View style={[{ backgroundColor: color.surface, overflow: 'hidden' },
              index === 0 && { borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg },
              index === rows.length - 1 && { borderBottomLeftRadius: radius.lg, borderBottomRightRadius: radius.lg }]}>
              {renderRow(item, index, rows.length)}
            </View>
          </Tap>
        )}
      />
    </Sheet>
  );
}

export default function NewMemo() {
  const toast = useToast();
  const ts = useTextStyle();
  const { t, money, digits, qty, unitName, err: localErr } = useI18n();
  const { api, user, can } = useSession();
  const [lines, setLines] = useState<Line[]>([]);
  const [customer, setCustomer] = useState<PartyListRow | null>(null);
  const [walkin, setWalkin] = useState({ name: '', phone: '' });
  const [referrer, setReferrer] = useState<PartyListRow | null>(null);
  const [memoDiscount, setMemoDiscount] = useState('');
  const [pays, setPays] = useState<Pay[]>([{ method: 'cash', amount: '', trx: '' }]);
  const [note, setNote] = useState('');
  const [sheet, setSheet] = useState<'product' | 'customer' | 'mistri' | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const searchProducts = useMemo(() => (q: string) => listProducts(api, q), [api]);
  const searchCustomers = useMemo(() => (q: string) =>
    listParties(api, { search: q })
      .then((r) => r.filter((p) => p.kind !== 'supplier')), [api]);
  const searchMistri = useMemo(() => (q: string) => listParties(api, { search: q, kind: 'mistri' }), [api]);

  const calc = useMemo(() => {
    const parsed = lines.map((l) => ({ qty: qtyNum(l.qty), unitPrice: money0(l.price), lineDiscount: money0(l.discount) }));
    const bad = parsed.some((p) => !(p.qty > 0) || p.unitPrice == null || p.lineDiscount == null);
    const md = money0(memoDiscount);
    const totals = computeMemo(parsed.map((p) => ({
      qty: p.qty > 0 ? p.qty : 0, unitPrice: p.unitPrice ?? 0, lineDiscount: p.lineDiscount ?? 0,
    })), md ?? 0);
    const paid = pays.reduce((a, p) => a + (money0(p.amount) ?? 0), 0);
    return { totals, bad: bad || md == null, paid, due: totals.grandTotal - paid };
  }, [lines, memoDiscount, pays]);

  if (!can('sale.create') || !user) return <NoAccess />;

  async function addProduct(p: ProductListRow) {
    setSheet(null);
    const units = await productUnits(api, p.id);
    const base = units.find((u) => u.factor_to_base === 1) ?? units[0];
    setLines((ls) => [...ls, {
      key: `${p.id}-${Date.now()}`, productId: p.id, name: [p.brand, p.name, p.size].filter(Boolean).join(' '),
      stockBase: p.qty_base, units, uom: base.uom_code, qty: '1', price: takaInput(base.price), discount: '',
      showDiscount: false,
    }]);
  }
  const patch = (key: string, v: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...v } : l)));
  const step = (l: Line, d: number) => {
    const q = qtyNum(l.qty);
    patch(l.key, { qty: formatQty(Math.max(1, (Number.isFinite(q) ? q : 0) + d)) });
  };
  const setPay = (i: number, v: Partial<Pay>) => setPays(pays.map((x, j) => (j === i ? { ...x, ...v } : x)));

  async function save() {
    setErr(null);
    if (!lines.length) return setErr(t('memo.errNoItems'));
    if (calc.bad) return setErr(t('memo.errBadLine'));
    setBusy(true);
    try {
      const id = await postSale(api, {
        customerId: customer?.id ?? null,
        walkin: customer ? undefined : walkin,
        referrerId: referrer?.id ?? null,
        lines: lines.map((l) => ({
          productId: l.productId, uom: l.uom, qty: qtyNum(l.qty), unitPrice: money0(l.price)!, lineDiscount: money0(l.discount)!,
        })),
        memoDiscount: money0(memoDiscount) ?? 0,
        payments: pays.map((p) => ({ method: p.method, amount: money0(p.amount) ?? 0, trxId: p.trx })),
        note,
      });
      toast(t('memo.saved'));
      router.replace({ pathname: '/sales/[id]', params: { id } });
    } catch (e) {
      setErr((e instanceof NeedsApproval ? t('common.approvalNeeded') : '') + localErr(e));
    } finally {
      setBusy(false);
    }
  }

  const { totals } = calc;
  const footer = (
    <View>
      <View style={[st.row, { marginBottom: space.md }]}>
        <View>
          <T v="caption" c={color.muted}>{t('common.grandTotal')}</T>
          <T v="title" c={color.cobalt}>{money(totals.grandTotal)}</T>
        </View>
        {lines.length ? (
          <View style={{ alignItems: 'flex-end' }}>
            <T v="caption" c={color.muted}>{t(calc.due > 0 ? 'memo.willBeDue' : calc.due < 0 ? 'memo.advance' : 'memo.fullyPaid')}</T>
            <T v="heading" c={calc.due > 0 ? color.khata : color.ledger}>{money(Math.abs(calc.due))}</T>
          </View>
        ) : null}
      </View>
      <Button label={t('memo.save')} icon="checkmark-circle" size="lg" onPress={save} busy={busy} disabled={!lines.length} />
    </View>
  );

  return (
    <Screen footer={footer}>
      <Notice text={err} />

      <T v="label" c={color.muted} style={{ marginBottom: space.sm, paddingHorizontal: 4 }}>
        {t('memo.items')}{lines.length ? ` (${digits(lines.length)})` : ''}
      </T>
      {lines.map((l, i) => {
        const unit = l.units.find((u) => u.uom_code === l.uom)!;
        const uName = unitName(unit);
        const q = qtyNum(l.qty);
        const short = q > 0 && q * unit.factor_to_base * 1000 > l.stockBase;
        const stockStr = qty(fromBaseMilli(l.stockBase, unit.factor_to_base));
        return (
          <Animated.View key={l.key} entering={FadeIn.duration(motion.fast)} exiting={FadeOut.duration(motion.fast)}
            layout={lineLayout}
            style={{ backgroundColor: color.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: color.line, padding: space.lg, marginBottom: space.md }}>
            <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
              <View style={{ width: 24, height: 24, borderRadius: 8, backgroundColor: color.brassSoft, alignItems: 'center', justifyContent: 'center', marginTop: 2 }}>
                <T v="micro" c={color.brass}>{digits(i + 1)}</T>
              </View>
              <View style={{ flex: 1 }}>
                <T v="bodyStrong">{l.name}</T>
                <T v="caption" c={short ? color.khata : color.muted}>
                  {t(short ? 'memo.shortStock' : 'memo.inStock', { qty: stockStr, unit: uName })}
                </T>
              </View>
              <IconButton icon="trash-outline" tone={color.khata} size={19} label={t('memo.removeLine')}
                onPress={() => setLines(lines.filter((x) => x.key !== l.key))} />
            </View>

            {l.units.length > 1 ? (
              <View style={{ marginTop: space.md }}>
                <Segmented value={l.uom} onChange={(u) => {
                  const nu = l.units.find((x) => x.uom_code === u)!;
                  patch(l.key, { uom: u, price: takaInput(nu.price) });
                }} options={l.units.map((u) => ({ value: u.uom_code, label: unitName(u) }))} />
              </View>
            ) : <View style={{ height: space.md }} />}

            <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-end' }}>
              <View style={{ flex: 1.1 }}>
                <T v="label" c={color.inkSoft} style={{ marginBottom: 6 }}>{t('memo.qty', { unit: uName })}</T>
                <View style={{ flexDirection: 'row', alignItems: 'center', height: 52, borderRadius: radius.md, borderWidth: 1.5, borderColor: color.line, backgroundColor: color.glaze }}>
                  <IconButton icon="remove" label={t('memo.less')} onPress={() => step(l, -1)} tone={color.cobalt} />
                  <TextInput value={l.qty} onChangeText={(v) => patch(l.key, { qty: v })} keyboardType="decimal-pad"
                    selectTextOnFocus style={[ts('heading'), { flex: 1, textAlign: 'center', color: color.ink, padding: 0 }]} />
                  <IconButton icon="add" label={t('memo.more')} onPress={() => step(l, 1)} tone={color.cobalt} />
                </View>
              </View>
              <Field style={{ flex: 1, marginBottom: 0 }} label={t('common.price')} value={l.price} suffix="৳"
                onChangeText={(v) => patch(l.key, { price: v })} keyboardType="decimal-pad" selectTextOnFocus />
            </View>

            <View style={[st.row, { marginTop: space.md, alignItems: 'flex-end' }]}>
              {l.showDiscount ? (
                <Field style={{ width: 140, marginBottom: 0 }} label={t('common.discount')} value={l.discount} autoFocus suffix="৳"
                  onChangeText={(v) => patch(l.key, { discount: v })} keyboardType="decimal-pad" placeholder="0" />
              ) : (
                <T v="label" c={color.cobalt} onPress={() => patch(l.key, { showDiscount: true })}>{t('memo.addDiscount')}</T>
              )}
              <T v="heading">{money(totals.lines[i]?.net ?? 0)}</T>
            </View>
          </Animated.View>
        );
      })}
      <Tap onPress={() => setSheet('product')} haptic style={{
        borderRadius: radius.lg, borderWidth: 1.5, borderStyle: 'dashed', borderColor: color.cobalt,
        backgroundColor: color.cobaltSoft, height: 64, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
        marginBottom: space.xl,
      }}>
        <Ionicons name="add-circle" size={24} color={color.cobalt} />
        <T v="bodyStrong" c={color.cobalt}>{t(lines.length ? 'memo.addMore' : 'memo.addItem')}</T>
      </Tap>

      <Group title={t('memo.customer')}>
        {customer ? (
          <Row title={customer.name}
            subtitle={[customer.phone ? digits(customer.phone) : null, t('memo.prevDue', { amount: money(customer.balance) })].filter(Boolean).join('   ')}
            left={<Avatar name={customer.name} />} last
            right={<IconButton icon="close" label={t('memo.removeCustomer')} onPress={() => setCustomer(null)} tone={color.muted} />} />
        ) : (
          <>
            <Row title={t('memo.pickCustomer')} subtitle={t('memo.pickCustomerSub')} left={<IconTile icon="book" />}
              onPress={() => setSheet('customer')} />
            <View style={{ padding: space.lg, paddingBottom: 4 }}>
              <T v="caption" c={color.muted} style={{ marginBottom: space.sm }}>{t('memo.orWalkin')}</T>
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <Field style={{ flex: 1 }} placeholder={t('common.name')} value={walkin.name} onChangeText={(v) => setWalkin({ ...walkin, name: v })} />
                <Field style={{ flex: 1 }} placeholder={t('common.mobile')} keyboardType="phone-pad" value={walkin.phone}
                  onChangeText={(v) => setWalkin({ ...walkin, phone: v })} />
              </View>
            </View>
          </>
        )}
      </Group>

      <Group title={t('memo.mistri')}>
        {referrer ? (
          <Row title={referrer.name} subtitle={referrer.phone ? digits(referrer.phone) : undefined} left={<Avatar name={referrer.name} icon="hammer" />} last
            right={<IconButton icon="close" label={t('memo.removeMistri')} onPress={() => setReferrer(null)} tone={color.muted} />} />
        ) : (
          <Row title={t('memo.addMistri')} subtitle={t('memo.addMistriSub')} left={<IconTile icon="hammer" tone={color.brass} />}
            onPress={() => setSheet('mistri')} last />
        )}
      </Group>

      <Group title={t('memo.summary')}>
        <View style={{ padding: space.lg }}>
          <View style={st.row}><T v="body" c={color.muted}>{t('common.total')}</T><T v="body">{money(totals.subtotal)}</T></View>
          <Field style={{ marginTop: space.md, marginBottom: 0 }} label={t('memo.memoDiscount')} value={memoDiscount}
            onChangeText={setMemoDiscount} keyboardType="decimal-pad" placeholder="0" icon="pricetag-outline" suffix="৳" />
          {totals.totalDiscount ? (
            <T v="caption" c={color.ledger} style={{ marginTop: 6 }}>{t('memo.totalDiscount', { amount: money(totals.totalDiscount) })}</T>
          ) : null}
          <Dashes />
          <View style={st.row}>
            <T v="heading">{t('common.grandTotal')}</T>
            <T v="title" c={color.cobalt}>{money(totals.grandTotal)}</T>
          </View>
        </View>
      </Group>

      <Group title={t('memo.payment')} action={
        <T v="label" c={color.cobalt} onPress={() => setPays([{ method: 'cash', amount: takaInput(totals.grandTotal), trx: '' }])}>
          {t('memo.fullCash')}
        </T>
      }>
        <View style={{ padding: space.lg, paddingBottom: space.sm }}>
          {pays.map((p, i) => (
            <Animated.View key={i} entering={FadeIn.duration(motion.fast)} layout={lineLayout}
              style={i > 0 ? { borderTopWidth: 1, borderColor: color.line, paddingTop: space.md } : undefined}>
              <Select title={t('select.payMethod')} value={p.method} onChange={(m) => setPay(i, { method: m })}
                options={METHODS.map((m) => ({ value: m, label: t(METHOD_KEY[m]) }))} />
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <Field style={{ flex: 1 }} placeholder={t('common.amount')} value={p.amount} keyboardType="decimal-pad"
                  onChangeText={(v) => setPay(i, { amount: v })} icon="cash-outline" />
                {p.method !== 'cash' && p.method !== 'cheque' ? (
                  <Field style={{ flex: 1 }} placeholder="TrxID" value={p.trx} autoCapitalize="characters"
                    onChangeText={(v) => setPay(i, { trx: v })} />
                ) : null}
                {i > 0 ? <IconButton icon="close" label={t('common.remove')} tone={color.muted}
                  onPress={() => setPays(pays.filter((_, j) => j !== i))} /> : null}
              </View>
            </Animated.View>
          ))}
          <T v="label" c={color.cobalt} style={{ marginBottom: space.sm }}
            onPress={() => setPays([...pays, { method: 'bkash', amount: '', trx: '' }])}>{t('memo.split')}</T>
          {customer && calc.due !== 0 ? (
            <T v="caption" c={color.muted}>{t('memo.dueAfter', { amount: money(customer.balance + calc.due) })}</T>
          ) : null}
        </View>
      </Group>

      <Field label={t('common.note')} value={note} onChangeText={setNote} placeholder={t('memo.notePh')} />

      <SearchSheet visible={sheet === 'product'} onClose={() => setSheet(null)} title={t('memo.pickItem')}
        placeholder={t('stock.search')} search={searchProducts} onPick={addProduct} empty={t('memo.noItems')}
        renderRow={(p, i, n) => {
          const u = unitName({ name_bn: p.uom_bn, name_en: p.uom_en });
          return (
            <Row title={[p.brand, p.name].filter(Boolean).join(' ')} last={i === n - 1}
              subtitle={[p.size, `${money(p.sale_price)} / ${u}`].filter(Boolean).join('   ')}
              left={<IconTile icon="cube" tone={p.qty_base <= 0 ? color.khata : color.cobalt} />}
              right={<View style={{ alignItems: 'flex-end' }}>
                <T v="bodyStrong" c={p.qty_base <= 0 ? color.khata : color.ink}>{qty(fromBaseMilli(p.qty_base))}</T>
                <T v="micro" c={color.muted}>{u}</T>
              </View>} />
          );
        }} />
      <SearchSheet visible={sheet === 'customer'} onClose={() => setSheet(null)} title={t('memo.pickCustomerTitle')}
        placeholder={t('memo.namePhonePh')} search={searchCustomers} empty={t('memo.noOne')}
        onPick={(c) => { setCustomer(c); setSheet(null); }}
        renderRow={(c, i, n) => (
          <Row title={c.name} subtitle={[t(KIND_KEY[c.kind]), c.phone ? digits(c.phone) : null].filter(Boolean).join('   ')} last={i === n - 1}
            left={<Avatar name={c.name} />}
            right={<T v="bodyStrong" c={c.balance > 0 ? color.khata : color.faint}>{money(c.balance)}</T>} />
        )} />
      <SearchSheet visible={sheet === 'mistri'} onClose={() => setSheet(null)} title={t('memo.pickMistri')}
        placeholder={t('memo.namePhonePh')} search={searchMistri} empty={t('memo.noMistri')}
        onPick={(m) => { setReferrer(m); setSheet(null); }}
        renderRow={(m, i, n) => (
          <Row title={m.name} subtitle={m.phone ? digits(m.phone) : undefined} last={i === n - 1} left={<Avatar name={m.name} icon="hammer" />} />
        )} />
    </Screen>
  );
}
