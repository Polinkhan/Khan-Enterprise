import { useEffect, useMemo, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { useSession } from '@/auth/session';
import { listParties, listProducts, type PartyListRow, type PayMethod, type ProductListRow } from '@/db/repo';
import { NeedsApproval, postSale, productUnits } from '@/db/sales';
import { computeMemo } from '@/domain/sale';
import { formatTaka, fromBanglaDigits, parseTaka, toBanglaDigits } from '@/domain/money';
import { formatQty, fromBaseMilli } from '@/domain/quantity';
import { METHOD_BN } from '@/print/memo';
import { Button, Card, Chips, ErrorText, Field, Label, NoAccess, Screen, errMsg, C, s } from '@/ui/kit';

type Unit = Awaited<ReturnType<typeof productUnits>>[number];
interface Line {
  key: string;
  productId: string;
  name: string;
  stockBase: number;
  units: Unit[];
  uom: string;
  qty: string;
  price: string;
  discount: string;
}
interface Pay { method: PayMethod; amount: string; trx: string }

const money = (v: string) => (v.trim() ? parseTaka(v) : 0);
const qtyNum = (v: string) => {
  const n = Number(fromBanglaDigits(v).replace(/,/g, ''));
  return Number.isFinite(n) ? n : NaN;
};
const takaInput = (p: number) => String(p / 100);

function Picker<T extends { id: string }>({
  placeholder, search, render, onPick,
}: { placeholder: string; search: (q: string) => Promise<T[]>; render: (r: T) => React.ReactNode; onPick: (r: T) => void }) {
  const [q, setQ] = useState('');
  const [rows, setRows] = useState<T[]>([]);
  useEffect(() => {
    let live = true;
    if (!q.trim()) return;
    search(q).then((r) => { if (live) setRows(r.slice(0, 8)); });
    return () => { live = false; };
  }, [q, search]);
  return (
    <View style={{ marginBottom: 10 }}>
      <TextInput style={s.input} placeholder={placeholder} placeholderTextColor="#9AA5A0" value={q} onChangeText={setQ} />
      {(q.trim() ? rows : []).map((r) => (
        <Pressable key={r.id} onPress={() => { onPick(r); setQ(''); }}
          style={({ pressed }) => [{ padding: 12, borderBottomWidth: 1, borderColor: C.line, backgroundColor: pressed ? C.brandSoft : C.card }]}>
          {render(r)}
        </Pressable>
      ))}
    </View>
  );
}

export default function NewMemo() {
  const { db, ctx, shop, user, can } = useSession();
  const [lines, setLines] = useState<Line[]>([]);
  const [customer, setCustomer] = useState<PartyListRow | null>(null);
  const [walkin, setWalkin] = useState({ name: '', phone: '', address: '' });
  const [referrer, setReferrer] = useState<PartyListRow | null>(null);
  const [memoDiscount, setMemoDiscount] = useState('');
  const [pays, setPays] = useState<Pay[]>([{ method: 'cash', amount: '', trx: '' }]);
  const [note, setNote] = useState('');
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
    const units = await productUnits(db, p.id);
    const base = units.find((u) => u.factor_to_base === 1) ?? units[0];
    setLines((ls) => [...ls, {
      key: `${p.id}-${Date.now()}`, productId: p.id, name: [p.brand, p.name, p.size].filter(Boolean).join(' '),
      stockBase: p.qty_base, units, uom: base.uom_code, qty: '1', price: takaInput(base.price), discount: '',
    }]);
  }
  const patch = (key: string, v: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...v } : l)));

  async function save() {
    setErr(null);
    if (!lines.length) return setErr('পণ্য যোগ করুন / Add items');
    if (calc.bad) return setErr('পরিমাণ/দাম ঠিক করুন / Fix quantity or price');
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
      router.replace({ pathname: '/sales/[id]', params: { id, fresh: '1' } });
    } catch (e) {
      setErr((e instanceof NeedsApproval ? '⚠ ' : '') + errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  const { totals } = calc;
  return (
    <Screen>
      <Label bn="পণ্য" en="Items" />
      <Picker placeholder="পণ্য খুঁজুন: নাম, ব্র্যান্ড, সাইজ · Search item" search={searchProducts} onPick={addProduct}
        render={(p) => (
          <View style={s.row}>
            <Text style={{ flex: 1 }}>{[p.brand, p.name, p.size].filter(Boolean).join(' ')}</Text>
            <Text style={s.muted}>{toBanglaDigits(formatQty(fromBaseMilli(p.qty_base)))} {p.uom_bn}</Text>
          </View>
        )} />

      {lines.map((l, i) => {
        const unit = l.units.find((u) => u.uom_code === l.uom)!;
        const q = qtyNum(l.qty);
        const short = q > 0 && q * unit.factor_to_base * 1000 > l.stockBase;
        return (
          <Card key={l.key}>
            <View style={s.row}>
              <Text style={[s.strong, { flex: 1 }]}>{toBanglaDigits(String(i + 1))}. {l.name}</Text>
              <Text onPress={() => setLines(lines.filter((x) => x.key !== l.key))} style={{ color: C.due, padding: 4 }}>✕</Text>
            </View>
            {l.units.length > 1 ? (
              <Chips value={l.uom} onChange={(u) => {
                const nu = l.units.find((x) => x.uom_code === u)!;
                patch(l.key, { uom: u, price: takaInput(nu.price) });
              }} options={l.units.map((u) => ({ value: u.uom_code, label: u.name_bn }))} />
            ) : null}
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <View style={{ flex: 1 }}>
                <Field bn={`পরিমাণ (${unit.name_bn})`} value={l.qty} onChangeText={(v) => patch(l.key, { qty: v })}
                  keyboardType="decimal-pad" />
              </View>
              <View style={{ flex: 1 }}>
                <Field bn={`দর / ${unit.name_bn}`} value={l.price} onChangeText={(v) => patch(l.key, { price: v })}
                  keyboardType="decimal-pad" />
              </View>
              <View style={{ flex: 1 }}>
                <Field bn="ছাড়" value={l.discount} onChangeText={(v) => patch(l.key, { discount: v })}
                  keyboardType="decimal-pad" placeholder="0" />
              </View>
            </View>
            <View style={s.row}>
              <Text style={{ color: short ? C.due : C.muted, fontSize: 12 }}>
                {short ? 'স্টকে কম আছে · ' : ''}স্টক {toBanglaDigits(formatQty(fromBaseMilli(l.stockBase, unit.factor_to_base)))} {unit.name_bn}
              </Text>
              <Text style={s.strong}>{formatTaka(totals.lines[i]?.net ?? 0)}</Text>
            </View>
          </Card>
        );
      })}

      <Label bn="ক্রেতা" en="Customer" />
      {customer ? (
        <Card style={{ backgroundColor: C.brandSoft }}>
          <View style={s.row}>
            <View style={{ flex: 1 }}>
              <Text style={s.strong}>{customer.name}</Text>
              <Text style={s.muted}>{customer.phone ?? ''} · আগের বাকি {formatTaka(customer.balance)}</Text>
            </View>
            <Text onPress={() => setCustomer(null)} style={{ color: C.due, padding: 4 }}>✕</Text>
          </View>
        </Card>
      ) : (
        <>
          <Picker placeholder="খাতার কাস্টমার খুঁজুন (বাকির জন্য) · Search customer" search={searchCustomers}
            onPick={setCustomer} render={(c) => (
              <View style={s.row}>
                <Text style={{ flex: 1 }}>{c.name} {c.phone ? `· ${c.phone}` : ''}</Text>
                <Text style={{ color: c.balance > 0 ? C.due : C.muted }}>{formatTaka(c.balance)}</Text>
              </View>
            )} />
          <Text style={[s.muted, { marginBottom: 6 }]}>অথবা নগদ ক্রেতা · Or a walk-in (must pay in full)</Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <View style={{ flex: 1 }}><Field bn="নাম" value={walkin.name} onChangeText={(v) => setWalkin({ ...walkin, name: v })} /></View>
            <View style={{ flex: 1 }}><Field bn="মোবাইল" value={walkin.phone} keyboardType="phone-pad"
              onChangeText={(v) => setWalkin({ ...walkin, phone: v })} /></View>
          </View>
        </>
      )}

      <Label bn="মিস্ত্রি (যদি থাকে)" en="Mistri / referrer, optional" />
      {referrer ? (
        <Card>
          <View style={s.row}>
            <Text style={s.strong}>{referrer.name}</Text>
            <Text onPress={() => setReferrer(null)} style={{ color: C.due, padding: 4 }}>✕</Text>
          </View>
        </Card>
      ) : (
        <Picker placeholder="মিস্ত্রি খুঁজুন · Search mistri" search={searchMistri} onPick={setReferrer}
          render={(m) => <Text>{m.name} {m.phone ? `· ${m.phone}` : ''}</Text>} />
      )}

      <Card>
        <View style={s.row}><Text style={s.muted}>মোট · Total</Text><Text>{formatTaka(totals.subtotal)}</Text></View>
        <Field bn="মেমোতে ছাড়" en="Memo discount" value={memoDiscount} onChangeText={setMemoDiscount}
          keyboardType="decimal-pad" placeholder="0" />
        <View style={s.row}>
          <Text style={s.strong}>সর্বমোট · Grand total</Text>
          <Text style={{ fontSize: 22, fontWeight: '700', color: C.brand }}>{formatTaka(totals.grandTotal)}</Text>
        </View>
        {totals.totalDiscount ? <Text style={s.muted}>মোট ছাড় {formatTaka(totals.totalDiscount)}</Text> : null}
      </Card>

      <Card>
        <View style={s.row}>
          <Label bn="জমা" en="Payment" />
          <Text style={{ color: C.brand, fontWeight: '700' }} onPress={() =>
            setPays([{ method: 'cash', amount: takaInput(totals.grandTotal), trx: '' }])}>পুরো টাকা নগদ</Text>
        </View>
        {pays.map((p, i) => (
          <View key={i} style={{ marginBottom: 8 }}>
            <Chips value={p.method} onChange={(m) => setPays(pays.map((x, j) => (j === i ? { ...x, method: m } : x)))}
              options={(['cash', 'bkash', 'nagad', 'rocket', 'bank', 'cheque'] as PayMethod[]).map((m) => ({ value: m, label: METHOD_BN[m] }))} />
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <View style={{ flex: 1 }}>
                <Field bn="টাকা" value={p.amount} keyboardType="decimal-pad" placeholder="0"
                  onChangeText={(v) => setPays(pays.map((x, j) => (j === i ? { ...x, amount: v } : x)))} />
              </View>
              {p.method !== 'cash' && p.method !== 'cheque' ? (
                <View style={{ flex: 1 }}>
                  <Field bn="TrxID" value={p.trx} autoCapitalize="characters"
                    onChangeText={(v) => setPays(pays.map((x, j) => (j === i ? { ...x, trx: v } : x)))} />
                </View>
              ) : null}
            </View>
          </View>
        ))}
        <Text style={{ color: C.brand }} onPress={() => setPays([...pays, { method: 'bkash', amount: '', trx: '' }])}>
          + আরেকভাবে জমা · Split payment
        </Text>
        <View style={[s.row, { marginTop: 10 }]}>
          <Text style={s.strong}>{calc.due > 0 ? 'বাকি · Due' : calc.due < 0 ? 'বেশি জমা · Advance' : 'পরিশোধ · Paid'}</Text>
          <Text style={{ fontSize: 18, fontWeight: '700', color: calc.due > 0 ? C.due : C.ok }}>{formatTaka(Math.abs(calc.due))}</Text>
        </View>
        {customer && calc.due !== 0 ? (
          <Text style={s.muted}>মেমোর পর মোট বাকি {formatTaka(customer.balance + calc.due)}</Text>
        ) : null}
      </Card>

      <Field bn="নোট" en="Note" value={note} onChangeText={setNote} />
      <ErrorText msg={err} />
      <Button label={`মেমো সেভ করুন · ${formatTaka(totals.grandTotal)}`} onPress={save} busy={busy}
        disabled={!lines.length} />
    </Screen>
  );
}
