import { useEffect, useMemo, useState } from 'react';
import { FlatList, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import Animated, { FadeInDown, FadeOut, LinearTransition } from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { useSession } from '@/auth/session';
import { listParties, listProducts, type PartyListRow, type PayMethod, type ProductListRow } from '@/db/repo';
import { NeedsApproval, postSale, productUnits } from '@/db/sales';
import { computeMemo } from '@/domain/sale';
import { formatTaka, fromBanglaDigits, parseTaka, toBanglaDigits } from '@/domain/money';
import { formatQty, fromBaseMilli } from '@/domain/quantity';
import { METHOD_BN } from '@/print/memo';
import { KIND_LABEL } from '@/ui/labels';
import {
  Avatar, Button, Dashes, Field, Group, IconButton, IconTile, NoAccess, Notice, Row, Screen, SearchBar,
  Segmented, Sheet, T, Tap, color, errMsg, radius, space, st, type, useToast,
} from '@/ui/kit';

type Unit = Awaited<ReturnType<typeof productUnits>>[number];
interface Line {
  key: string; productId: string; name: string; stockBase: number; units: Unit[];
  uom: string; qty: string; price: string; discount: string; showDiscount: boolean;
}
interface Pay { method: PayMethod; amount: string; trx: string }

const money = (v: string) => (v.trim() ? parseTaka(v) : 0);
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
          <Tap onPress={() => { onPick(item); setQ(''); }} scaleTo={0.985}>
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
  const { db, ctx, shop, user, can } = useSession();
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

  const seeAll = can('party.view_all_dues');
  const searchProducts = useMemo(() => (q: string) => listProducts(db, q), [db]);
  const searchCustomers = useMemo(() => (q: string) =>
    listParties(db, { search: q, ownerUserId: seeAll ? undefined : user?.id })
      .then((r) => r.filter((p) => p.kind !== 'supplier')), [db, seeAll, user?.id]);
  const searchMistri = useMemo(() => (q: string) => listParties(db, { search: q, kind: 'mistri' }), [db]);

  const calc = useMemo(() => {
    const parsed = lines.map((l) => ({ qty: qtyNum(l.qty), unitPrice: money(l.price), lineDiscount: money(l.discount) }));
    const bad = parsed.some((p) => !(p.qty > 0) || p.unitPrice == null || p.lineDiscount == null);
    const md = money(memoDiscount);
    const totals = computeMemo(parsed.map((p) => ({
      qty: p.qty > 0 ? p.qty : 0, unitPrice: p.unitPrice ?? 0, lineDiscount: p.lineDiscount ?? 0,
    })), md ?? 0);
    const paid = pays.reduce((a, p) => a + (money(p.amount) ?? 0), 0);
    return { totals, bad: bad || md == null, paid, due: totals.grandTotal - paid };
  }, [lines, memoDiscount, pays]);

  if (!can('sale.create') || !ctx || !shop || !user) return <NoAccess />;

  async function addProduct(p: ProductListRow) {
    setSheet(null);
    const units = await productUnits(db, p.id);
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
    if (!lines.length) return setErr('অন্তত একটি পণ্য যোগ করুন।');
    if (calc.bad) return setErr('কোনো লাইনের পরিমাণ বা দাম ঠিক নেই।');
    setBusy(true);
    try {
      const id = await postSale(db, ctx!, user!.role, {
        customerId: customer?.id ?? null,
        walkin: customer ? undefined : walkin,
        referrerId: referrer?.id ?? null,
        locationId: shop!.shopLocationId,
        lines: lines.map((l) => ({
          productId: l.productId, uom: l.uom, qty: qtyNum(l.qty), unitPrice: money(l.price)!, lineDiscount: money(l.discount)!,
        })),
        memoDiscount: money(memoDiscount) ?? 0,
        payments: pays.map((p) => ({ method: p.method, amount: money(p.amount) ?? 0, trxId: p.trx })),
        note,
      });
      toast('মেমো সেভ হয়েছে');
      router.replace({ pathname: '/sales/[id]', params: { id } });
    } catch (e) {
      setErr((e instanceof NeedsApproval ? 'অনুমতি লাগবে: ' : '') + errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  const { totals } = calc;
  const footer = (
    <View>
      <View style={[st.row, { marginBottom: space.md }]}>
        <View>
          <T v="caption" c={color.muted}>সর্বমোট</T>
          <T v="title" c={color.cobalt}>{formatTaka(totals.grandTotal)}</T>
        </View>
        {lines.length ? (
          <View style={{ alignItems: 'flex-end' }}>
            <T v="caption" c={color.muted}>{calc.due > 0 ? 'বাকি থাকবে' : calc.due < 0 ? 'অগ্রিম জমা' : 'পুরো পরিশোধ'}</T>
            <T v="heading" c={calc.due > 0 ? color.khata : color.ledger}>{formatTaka(Math.abs(calc.due))}</T>
          </View>
        ) : null}
      </View>
      <Button label="মেমো সেভ করুন" icon="checkmark-circle" size="lg" onPress={save} busy={busy} disabled={!lines.length} />
    </View>
  );

  return (
    <Screen footer={footer}>
      <Notice text={err} />

      <T v="label" c={color.muted} style={{ marginBottom: space.sm, paddingHorizontal: 4 }}>
        পণ্য{lines.length ? ` (${toBanglaDigits(String(lines.length))})` : ''}
      </T>
      {lines.map((l, i) => {
        const unit = l.units.find((u) => u.uom_code === l.uom)!;
        const q = qtyNum(l.qty);
        const short = q > 0 && q * unit.factor_to_base * 1000 > l.stockBase;
        return (
          <Animated.View key={l.key} entering={FadeInDown.springify().damping(18)} exiting={FadeOut.duration(160)}
            layout={LinearTransition.springify().damping(20)}
            style={{ backgroundColor: color.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: color.line, padding: space.lg, marginBottom: space.md }}>
            <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
              <View style={{ width: 24, height: 24, borderRadius: 8, backgroundColor: color.brassSoft, alignItems: 'center', justifyContent: 'center', marginTop: 2 }}>
                <T v="micro" c={color.brass}>{toBanglaDigits(String(i + 1))}</T>
              </View>
              <View style={{ flex: 1 }}>
                <T v="bodyStrong">{l.name}</T>
                <T v="caption" c={short ? color.khata : color.muted}>
                  {short ? 'স্টকে কম আছে: ' : 'স্টকে আছে '}{toBanglaDigits(formatQty(fromBaseMilli(l.stockBase, unit.factor_to_base)))} {unit.name_bn}
                </T>
              </View>
              <IconButton icon="trash-outline" tone={color.khata} size={19} label="লাইন মুছুন"
                onPress={() => setLines(lines.filter((x) => x.key !== l.key))} />
            </View>

            {l.units.length > 1 ? (
              <View style={{ marginTop: space.md }}>
                <Segmented value={l.uom} onChange={(u) => {
                  const nu = l.units.find((x) => x.uom_code === u)!;
                  patch(l.key, { uom: u, price: takaInput(nu.price) });
                }} options={l.units.map((u) => ({ value: u.uom_code, label: u.name_bn }))} />
              </View>
            ) : <View style={{ height: space.md }} />}

            <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-end' }}>
              <View style={{ flex: 1.1 }}>
                <T v="label" c={color.inkSoft} style={{ marginBottom: 6 }}>পরিমাণ ({unit.name_bn})</T>
                <View style={{ flexDirection: 'row', alignItems: 'center', height: 52, borderRadius: radius.md, borderWidth: 1.5, borderColor: color.line, backgroundColor: color.glaze }}>
                  <IconButton icon="remove" label="কমান" onPress={() => step(l, -1)} tone={color.cobalt} />
                  <TextInput value={l.qty} onChangeText={(v) => patch(l.key, { qty: v })} keyboardType="decimal-pad"
                    selectTextOnFocus style={[type.heading, { flex: 1, textAlign: 'center', color: color.ink, padding: 0 }]} />
                  <IconButton icon="add" label="বাড়ান" onPress={() => step(l, 1)} tone={color.cobalt} />
                </View>
              </View>
              <Field style={{ flex: 1, marginBottom: 0 }} label="দর" value={l.price} suffix="৳"
                onChangeText={(v) => patch(l.key, { price: v })} keyboardType="decimal-pad" selectTextOnFocus />
            </View>

            <View style={[st.row, { marginTop: space.md, alignItems: 'flex-end' }]}>
              {l.showDiscount ? (
                <Field style={{ width: 140, marginBottom: 0 }} label="ছাড়" value={l.discount} autoFocus suffix="৳"
                  onChangeText={(v) => patch(l.key, { discount: v })} keyboardType="decimal-pad" placeholder="0" />
              ) : (
                <T v="label" c={color.cobalt} onPress={() => patch(l.key, { showDiscount: true })}>+ ছাড় দিন</T>
              )}
              <T v="heading">{formatTaka(totals.lines[i]?.net ?? 0)}</T>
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
        <T v="bodyStrong" c={color.cobalt}>{lines.length ? 'আরও পণ্য যোগ করুন' : 'পণ্য যোগ করুন'}</T>
      </Tap>

      <Group title="ক্রেতা">
        {customer ? (
          <Row title={customer.name} subtitle={`${customer.phone ?? ''}   আগের বাকি ${formatTaka(customer.balance)}`}
            left={<Avatar name={customer.name} />} last
            right={<IconButton icon="close" label="ক্রেতা বাদ দিন" onPress={() => setCustomer(null)} tone={color.muted} />} />
        ) : (
          <>
            <Row title="খাতার কাস্টমার বাছুন" subtitle="বাকিতে বিক্রি করতে হলে" left={<IconTile icon="book" />}
              onPress={() => setSheet('customer')} />
            <View style={{ padding: space.lg, paddingBottom: 4 }}>
              <T v="caption" c={color.muted} style={{ marginBottom: space.sm }}>অথবা নগদ ক্রেতা (পুরো টাকা দিতে হবে)</T>
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <Field style={{ flex: 1 }} placeholder="নাম" value={walkin.name} onChangeText={(v) => setWalkin({ ...walkin, name: v })} />
                <Field style={{ flex: 1 }} placeholder="মোবাইল" keyboardType="phone-pad" value={walkin.phone}
                  onChangeText={(v) => setWalkin({ ...walkin, phone: v })} />
              </View>
            </View>
          </>
        )}
      </Group>

      <Group title="মিস্ত্রি (যদি থাকে)">
        {referrer ? (
          <Row title={referrer.name} subtitle={referrer.phone ?? undefined} left={<Avatar name={referrer.name} icon="hammer" />} last
            right={<IconButton icon="close" label="মিস্ত্রি বাদ দিন" onPress={() => setReferrer(null)} tone={color.muted} />} />
        ) : (
          <Row title="মিস্ত্রি যোগ করুন" subtitle="কে কাস্টমার এনেছেন" left={<IconTile icon="hammer" tone={color.brass} />}
            onPress={() => setSheet('mistri')} last />
        )}
      </Group>

      <Group title="হিসাব">
        <View style={{ padding: space.lg }}>
          <View style={st.row}><T v="body" c={color.muted}>মোট</T><T v="body">{formatTaka(totals.subtotal)}</T></View>
          <Field style={{ marginTop: space.md, marginBottom: 0 }} label="পুরো মেমোতে ছাড়" value={memoDiscount}
            onChangeText={setMemoDiscount} keyboardType="decimal-pad" placeholder="0" icon="pricetag-outline" suffix="৳" />
          {totals.totalDiscount ? (
            <T v="caption" c={color.ledger} style={{ marginTop: 6 }}>মোট ছাড় {formatTaka(totals.totalDiscount)}</T>
          ) : null}
          <Dashes />
          <View style={st.row}>
            <T v="heading">সর্বমোট</T>
            <T v="title" c={color.cobalt}>{formatTaka(totals.grandTotal)}</T>
          </View>
        </View>
      </Group>

      <Group title="জমা" action={
        <T v="label" c={color.cobalt} onPress={() => setPays([{ method: 'cash', amount: takaInput(totals.grandTotal), trx: '' }])}>
          পুরো টাকা নগদ
        </T>
      }>
        <View style={{ padding: space.lg, paddingBottom: space.sm }}>
          {pays.map((p, i) => (
            <Animated.View key={i} entering={FadeInDown.duration(200)} layout={LinearTransition}
              style={i > 0 ? { borderTopWidth: 1, borderColor: color.line, paddingTop: space.md } : undefined}>
              <Segmented scroll value={p.method} onChange={(m) => setPay(i, { method: m })}
                options={METHODS.map((m) => ({ value: m, label: METHOD_BN[m] }))} />
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <Field style={{ flex: 1 }} placeholder="টাকা" value={p.amount} keyboardType="decimal-pad"
                  onChangeText={(v) => setPay(i, { amount: v })} icon="cash-outline" />
                {p.method !== 'cash' && p.method !== 'cheque' ? (
                  <Field style={{ flex: 1 }} placeholder="TrxID" value={p.trx} autoCapitalize="characters"
                    onChangeText={(v) => setPay(i, { trx: v })} />
                ) : null}
                {i > 0 ? <IconButton icon="close" label="বাদ দিন" tone={color.muted}
                  onPress={() => setPays(pays.filter((_, j) => j !== i))} /> : null}
              </View>
            </Animated.View>
          ))}
          <T v="label" c={color.cobalt} style={{ marginBottom: space.sm }}
            onPress={() => setPays([...pays, { method: 'bkash', amount: '', trx: '' }])}>+ আরেকভাবে জমা</T>
          {customer && calc.due !== 0 ? (
            <T v="caption" c={color.muted}>এই মেমোর পর মোট বাকি হবে {formatTaka(customer.balance + calc.due)}</T>
          ) : null}
        </View>
      </Group>

      <Field label="নোট" value={note} onChangeText={setNote} placeholder="যেমন: সাইটে ডেলিভারি" />

      <SearchSheet visible={sheet === 'product'} onClose={() => setSheet(null)} title="পণ্য বাছুন"
        placeholder="নাম, ব্র্যান্ড, সাইজ বা বারকোড" search={searchProducts} onPick={addProduct}
        empty="কোনো পণ্য পাওয়া যায়নি"
        renderRow={(p, i, n) => (
          <Row title={[p.brand, p.name].filter(Boolean).join(' ')} last={i === n - 1}
            subtitle={[p.size, `${formatTaka(p.sale_price)} / ${p.uom_bn}`].filter(Boolean).join('   ')}
            left={<IconTile icon="cube" tone={p.qty_base <= 0 ? color.khata : color.cobalt} />}
            right={<View style={{ alignItems: 'flex-end' }}>
              <T v="bodyStrong" c={p.qty_base <= 0 ? color.khata : color.ink}>{toBanglaDigits(formatQty(fromBaseMilli(p.qty_base)))}</T>
              <T v="micro" c={color.muted}>{p.uom_bn}</T>
            </View>} />
        )} />
      <SearchSheet visible={sheet === 'customer'} onClose={() => setSheet(null)} title="কাস্টমার বাছুন"
        placeholder="নাম বা মোবাইল" search={searchCustomers} empty="কাউকে পাওয়া যায়নি"
        onPick={(c) => { setCustomer(c); setSheet(null); }}
        renderRow={(c, i, n) => (
          <Row title={c.name} subtitle={[KIND_LABEL[c.kind], c.phone].filter(Boolean).join('   ')} last={i === n - 1}
            left={<Avatar name={c.name} />}
            right={<T v="bodyStrong" c={c.balance > 0 ? color.khata : color.faint}>{formatTaka(c.balance)}</T>} />
        )} />
      <SearchSheet visible={sheet === 'mistri'} onClose={() => setSheet(null)} title="মিস্ত্রি বাছুন"
        placeholder="নাম বা মোবাইল" search={searchMistri} empty="খাতায় কোনো মিস্ত্রি নেই"
        onPick={(m) => { setReferrer(m); setSheet(null); }}
        renderRow={(m, i, n) => (
          <Row title={m.name} subtitle={m.phone ?? undefined} last={i === n - 1} left={<Avatar name={m.name} icon="hammer" />} />
        )} />
    </Screen>
  );
}
