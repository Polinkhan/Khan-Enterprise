import { useCallback, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useSession } from '@/auth/session';
import { businessDate, dashboardSummary } from '@/db/repo';
import { listSales, salesSummary, type SaleListRow } from '@/db/sales';
import { formatTaka, toBanglaDigits } from '@/domain/money';
import { ROLE_LABEL } from '@/domain/permissions';
import { METHOD_BN, memoDateTime } from '@/print/memo';
import {
  Avatar, CountUp, Group, IconTile, Perforation, Pill, Row, Sheet, T, Tap, color, radius, space, type IconName,
} from '@/ui/kit';

type Dash = Awaited<ReturnType<typeof dashboardSummary>>;
type Sales = Awaited<ReturnType<typeof salesSummary>>;

function greeting(): string {
  const h = (new Date().getUTCHours() + 6) % 24;
  if (h < 12) return 'শুভ সকাল';
  if (h < 17) return 'শুভ দুপুর';
  return 'শুভ সন্ধ্যা';
}

export default function Home() {
  const insets = useSafeAreaInsets();
  const { db, user, shop, signOut, can } = useSession();
  const [dash, setDash] = useState<Dash | null>(null);
  const [sales, setSales] = useState<Sales | null>(null);
  const [recent, setRecent] = useState<SaleListRow[]>([]);
  const [more, setMore] = useState(false);
  const seeReports = can('report.view');
  const seeDues = can('party.view_all_dues');

  useFocusEffect(useCallback(() => {
    const today = businessDate(Date.now());
    const mine = seeReports ? undefined : user?.id;
    dashboardSummary(db, today).then(setDash);
    salesSummary(db, today, mine).then(setSales);
    listSales(db, { date: today, salesmanId: mine }).then((r) => setRecent(r.slice(0, 5)));
  }, [db, user?.id, seeReports]));

  if (!user || !shop) return null;
  const methods = (sales?.byMethod ?? []).filter((m) => m.total > 0);

  const quick: { icon: IconName; label: string; go: () => void; show: boolean }[] = [
    { icon: 'cash-outline', label: 'বাকি আদায়', show: seeDues, go: () => router.push({ pathname: '/customers', params: { due: '1' } }) },
    { icon: 'download-outline', label: 'মাল এসেছে', show: can('purchase.create'), go: () => router.push('/products') },
    { icon: 'person-add-outline', label: 'নতুন কাস্টমার', show: can('customer.create'), go: () => router.push('/customers/new') },
    { icon: 'add-circle-outline', label: 'নতুন পণ্য', show: can('product.edit'), go: () => router.push('/products/new') },
  ];

  return (
    <View style={{ flex: 1, backgroundColor: color.glaze }}>
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + 8, paddingHorizontal: space.lg, paddingBottom: 32 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: space.lg }}>
          <View style={{ flex: 1 }}>
            <T v="caption" c={color.muted}>{greeting()}, {user.name}</T>
            <T v="title" numberOfLines={1}>{shop.nameBn}</T>
          </View>
          <Tap onPress={() => setMore(true)} scaleTo={0.92} accessibilityLabel="আরও">
            <Avatar name={user.name} size={44} />
          </Tap>
        </View>

        {/* The memo leaf: today's takings, the one bold element on this screen */}
        <View style={{ backgroundColor: color.cobalt, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, borderBottomLeftRadius: 6, borderBottomRightRadius: 6, overflow: 'hidden', marginBottom: space.xl }}>
          <View style={{ padding: space.xl, paddingBottom: space.lg }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <T v="label" c="#C9D8EE">আজকের বিক্রি{seeReports ? '' : ' (আপনার)'}</T>
              <View style={{ backgroundColor: color.brass, paddingHorizontal: 10, paddingVertical: 2, borderRadius: radius.pill }}>
                <T v="micro" c="#fff">{toBanglaDigits(String(sales?.count ?? 0))}টি মেমো</T>
              </View>
            </View>
            <CountUp value={sales?.total ?? 0} format={(n) => formatTaka(n)} c="#fff" style={{ marginTop: 6 }} />
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14, marginTop: 6 }}>
              {methods.length ? methods.map((m) => (
                <T key={m.method} v="caption" c="#C9D8EE">{METHOD_BN[m.method] ?? m.method} {formatTaka(m.total)}</T>
              )) : <T v="caption" c="#C9D8EE">এখনও কোনো জমা হয়নি</T>}
              {(sales?.due ?? 0) > 0 ? <T v="caption" c="#FFD7D2">বাকিতে {formatTaka(sales!.due)}</T> : null}
            </View>
            {can('cost.view') && sales ? (
              <View style={{ marginTop: space.md, paddingTop: space.md, borderTopWidth: 1, borderColor: 'rgba(255,255,255,0.18)', flexDirection: 'row', justifyContent: 'space-between' }}>
                <T v="caption" c="#C9D8EE">আনুমানিক লাভ</T>
                <T v="bodyStrong" c="#fff">{formatTaka(sales.profit)}</T>
              </View>
            ) : null}
          </View>
          <View style={{ paddingHorizontal: 6 }}><Perforation /></View>
        </View>

        <View style={{ flexDirection: 'row', gap: 10, marginBottom: space.xl }}>
          {quick.filter((q) => q.show).slice(0, 4).map((q) => (
            <Tap key={q.label} onPress={q.go} haptic style={{ flex: 1, alignItems: 'center', gap: 6 }}>
              <View style={{ width: 54, height: 54, borderRadius: 18, backgroundColor: color.surface, borderWidth: 1, borderColor: color.line, alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name={q.icon} size={24} color={color.cobalt} />
              </View>
              <T v="micro" c={color.inkSoft} style={{ textAlign: 'center', fontSize: 12 }} numberOfLines={2}>{q.label}</T>
            </Tap>
          ))}
        </View>

        <Group title="নজর দিন">
          {seeDues ? (
            <Row title="মোট বাকি" subtitle={`${toBanglaDigits(String(dash?.duesCount ?? 0))} জনের কাছে`}
              left={<Avatar name="ব" icon="book" size={38} />}
              right={<T v="bodyStrong" c={color.khata}>{formatTaka(dash?.duesTotal ?? 0)}</T>}
              onPress={() => router.push({ pathname: '/customers', params: { due: '1' } })} />
          ) : null}
          {seeDues ? (
            <Row title="আজ বাকি আদায়" left={<Avatar name="আ" icon="wallet" size={38} />}
              right={<T v="bodyStrong" c={color.ledger}>{formatTaka(dash?.collectedToday ?? 0)}</T>} />
          ) : null}
          <Row title="কম স্টক" subtitle="রিঅর্ডার লেভেলে বা তার নিচে" left={<Avatar name="ক" icon="alert-circle" size={38} />}
            right={(dash?.lowStockCount ?? 0) > 0
              ? <Pill label={`${toBanglaDigits(String(dash!.lowStockCount))}টি পণ্য`} tone={color.amber} />
              : <T v="caption" c={color.muted}>সব ঠিক আছে</T>}
            onPress={() => router.push({ pathname: '/products', params: { low: '1' } })}
            last={!can('cost.view')} />
          {can('cost.view') ? (
            <Row title="স্টকের মূল্য" subtitle="গড় ক্রয়মূল্যে" left={<Avatar name="স" icon="cube" size={38} />}
              right={<T v="bodyStrong">{formatTaka(dash?.stockValue ?? 0)}</T>} last />
          ) : null}
        </Group>

        <Group title="আজকের মেমো" action={recent.length ? (
          <T v="label" c={color.cobalt} onPress={() => router.push('/sales')}>সব দেখুন</T>
        ) : undefined}>
          {recent.length ? recent.map((m, i) => (
            <Row key={m.id} title={m.party_name || 'নগদ ক্রেতা'} last={i === recent.length - 1}
              subtitle={`${m.doc_no}   ${memoDateTime(m.created_at).split(' ').slice(1).join(' ')}`}
              titleColor={m.status === 'cancelled' ? color.faint : undefined}
              right={<View style={{ alignItems: 'flex-end' }}>
                <T v="bodyStrong" c={m.status === 'cancelled' ? color.faint : color.ink}>{formatTaka(m.grand_total)}</T>
                {m.status === 'cancelled' ? <Pill label="বাতিল" tone={color.khata} />
                  : m.due > 0 ? <T v="micro" c={color.khata}>বাকি {formatTaka(m.due)}</T> : null}
              </View>}
              onPress={() => router.push({ pathname: '/sales/[id]', params: { id: m.id } })} />
          )) : (
            <Row title="আজ এখনও কোনো মেমো হয়নি" subtitle="নিচের + বোতাম চেপে প্রথম মেমো করুন"
              left={<Avatar name="মে" icon="receipt-outline" size={38} />} last />
          )}
        </Group>
      </ScrollView>

      <Sheet visible={more} onClose={() => setMore(false)} title={user.name}>
        <T v="caption" c={color.muted} style={{ marginTop: -6, marginBottom: space.lg }}>{ROLE_LABEL[user.role].bn}</T>
        <Group>
          {can('user.manage') ? (
            <Row title="স্টাফ ও রোল" subtitle="কে কী করতে পারবে" left={<IconTile icon="people" />}
              onPress={() => { setMore(false); router.push('/users'); }} />
          ) : null}
          {can('settings.manage') ? (
            <Row title="দোকান ও মেমো" subtitle="নাম, ঠিকানা, মেমোর লেখা, কাগজের মাপ" left={<IconTile icon="storefront" />}
              onPress={() => { setMore(false); router.push('/settings'); }} />
          ) : null}
          <Row title="লক করুন" subtitle="অন্য কেউ ব্যবহার করবে" left={<IconTile icon="lock-closed" tone={color.khata} />} last
            onPress={() => { setMore(false); signOut(); router.replace('/login'); }} />
        </Group>
      </Sheet>
    </View>
  );
}

