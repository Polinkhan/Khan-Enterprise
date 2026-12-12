import { useCallback, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useSession } from '@/auth/session';
import { dashboardSummary, listSales, salesSummary, type Dashboard, type SalesSummary } from '@/api/shop';
import { businessDate } from '@/db/repo';
import type { SaleListRow } from '@/db/sales';
import { ROLE_LABEL } from '@/domain/permissions';
import { useI18n, type StringKey } from '@/i18n';
import { memoDateTime } from '@/print/memo';
import { methodKey } from '@/ui/labels';
import { useToast } from '@/ui/kit';
import {
  Avatar, Group, IconTile, Perforation, Pill, Row, Sheet, T, Tap, color, radius, space, type IconName,
} from '@/ui/kit';

type Dash = Dashboard;
type Sales = SalesSummary;

function greetingKey(): StringKey {
  const h = (new Date().getUTCHours() + 6) % 24; // Dhaka time
  if (h < 12) return 'home.morning';
  if (h < 17) return 'home.afternoon';
  return 'home.evening';
}

export default function Home() {
  const insets = useSafeAreaInsets();
  const { t, lang, money, digits } = useI18n();
  const { api, user, shop, signOut, lock, pinLock, can } = useSession();
  const [dash, setDash] = useState<Dash | null>(null);
  const [sales, setSales] = useState<Sales | null>(null);
  const [recent, setRecent] = useState<SaleListRow[]>([]);
  const [more, setMore] = useState(false);
  const toast = useToast();
  const { err: localErr } = useI18n();
  const seeReports = can('report.view');
  const seeDues = can('party.view_all_dues');

  useFocusEffect(useCallback(() => {
    const today = businessDate(Date.now());
    const fail = (e: unknown) => toast(localErr(e), 'error');
    dashboardSummary(api, today).then(setDash).catch(fail);
    salesSummary(api, today).then(setSales).catch(fail);
    listSales(api, { date: today }).then((r) => setRecent(r.slice(0, 5))).catch(() => {});
  }, [api, toast, localErr]));

  if (!user || !shop) return null;
  const methods = (sales?.byMethod ?? []).filter((m) => m.total > 0);
  const shopName = lang === 'bn' ? shop.nameBn : shop.nameEn || shop.nameBn;

  const quick: { icon: IconName; label: StringKey; go: () => void; show: boolean }[] = [
    { icon: 'cash-outline', label: 'home.quick.collect', show: seeDues, go: () => router.push({ pathname: '/customers', params: { due: '1' } }) },
    { icon: 'download-outline', label: 'home.quick.stockIn', show: can('purchase.create'), go: () => router.push('/products') },
    { icon: 'person-add-outline', label: 'home.quick.newCustomer', show: can('customer.create'), go: () => router.push('/customers/new') },
    { icon: 'add-circle-outline', label: 'home.quick.newProduct', show: can('product.edit'), go: () => router.push('/products/new') },
  ];

  return (
    <View style={{ flex: 1, backgroundColor: color.glaze }}>
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + 8, paddingHorizontal: space.lg, paddingBottom: 32 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: space.lg }}>
          <View style={{ flex: 1 }}>
            <T v="caption" c={color.muted}>{t(greetingKey())}, {user.name}</T>
            <T v="title" numberOfLines={1}>{shopName}</T>
          </View>
          <Tap onPress={() => setMore(true)} accessibilityLabel={user.name}>
            <Avatar name={user.name} size={44} />
          </Tap>
        </View>

        {/* Today's takings on a memo-pad leaf */}
        <View style={{ backgroundColor: color.cobalt, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, borderBottomLeftRadius: 6, borderBottomRightRadius: 6, overflow: 'hidden', marginBottom: space.xl }}>
          <View style={{ padding: space.xl, paddingBottom: space.lg }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <T v="label" c="#C9D8EE">{t(seeReports ? 'home.todaySales' : 'home.todaySalesMine')}</T>
              <View style={{ backgroundColor: color.brass, paddingHorizontal: 10, paddingVertical: 2, borderRadius: radius.pill }}>
                <T v="micro" c="#fff">{t('home.memoCount', { n: digits(sales?.count ?? 0) })}</T>
              </View>
            </View>
            <T v="hero" c="#fff" style={{ marginTop: 6 }} numberOfLines={1} adjustsFontSizeToFit>{money(sales?.total ?? 0)}</T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14, marginTop: 6 }}>
              {methods.length ? methods.map((m) => (
                <T key={m.method} v="caption" c="#C9D8EE">{t(methodKey(m.method))} {money(m.total)}</T>
              )) : <T v="caption" c="#C9D8EE">{t('home.noPayments')}</T>}
              {(sales?.due ?? 0) > 0 ? <T v="caption" c="#FFD7D2">{t('home.onCredit', { amount: money(sales!.due) })}</T> : null}
            </View>
            {can('cost.view') && sales ? (
              <View style={{ marginTop: space.md, paddingTop: space.md, borderTopWidth: 1, borderColor: 'rgba(255,255,255,0.18)', flexDirection: 'row', justifyContent: 'space-between' }}>
                <T v="caption" c="#C9D8EE">{t('home.profit')}</T>
                <T v="bodyStrong" c="#fff">{money(sales.profit)}</T>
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
              <T v="micro" c={color.inkSoft} style={{ textAlign: 'center', fontSize: 12 }} numberOfLines={2}>{t(q.label)}</T>
            </Tap>
          ))}
        </View>

        <Group title={t('home.attention')}>
          {seeDues ? (
            <Row title={t('home.totalDues')} subtitle={t('home.duesFrom', { n: digits(dash?.duesCount ?? 0) })}
              left={<IconTile icon="book" tone={color.khata} />}
              right={<T v="bodyStrong" c={color.khata}>{money(dash?.duesTotal ?? 0)}</T>}
              onPress={() => router.push({ pathname: '/customers', params: { due: '1' } })} />
          ) : null}
          {seeDues ? (
            <Row title={t('home.collectedToday')} left={<IconTile icon="wallet" tone={color.ledger} />}
              right={<T v="bodyStrong" c={color.ledger}>{money(dash?.collectedToday ?? 0)}</T>} />
          ) : null}
          <Row title={t('home.lowStock')} subtitle={t('home.lowStockSub')} left={<IconTile icon="alert-circle" tone={color.amber} />}
            right={(dash?.lowStockCount ?? 0) > 0
              ? <Pill label={t('home.itemsCount', { n: digits(dash!.lowStockCount) })} tone={color.amber} />
              : <T v="caption" c={color.muted}>{t('home.allGood')}</T>}
            onPress={() => router.push({ pathname: '/products', params: { low: '1' } })}
            last={!can('cost.view')} />
          {can('cost.view') ? (
            <Row title={t('home.stockValue')} subtitle={t('home.atAvgCost')} left={<IconTile icon="cube" />}
              right={<T v="bodyStrong">{money(dash?.stockValue ?? 0)}</T>} last />
          ) : null}
        </Group>

        <Group title={t('home.todayMemos')} action={recent.length ? (
          <T v="label" c={color.cobalt} onPress={() => router.push('/sales')}>{t('common.seeAll')}</T>
        ) : undefined}>
          {recent.length ? recent.map((m, i) => (
            <Row key={m.id} title={m.party_name || t('common.walkIn')} last={i === recent.length - 1}
              subtitle={`${m.doc_no}   ${memoDateTime(m.created_at, lang).split(' ').slice(1).join(' ')}`}
              titleColor={m.status === 'cancelled' ? color.faint : undefined}
              right={<View style={{ alignItems: 'flex-end' }}>
                <T v="bodyStrong" c={m.status === 'cancelled' ? color.faint : color.ink}>{money(m.grand_total)}</T>
                {m.status === 'cancelled' ? <Pill label={t('common.cancelled')} tone={color.khata} />
                  : m.due > 0 ? <T v="micro" c={color.khata}>{t('common.dueAmount', { amount: money(m.due) })}</T> : null}
              </View>}
              onPress={() => router.push({ pathname: '/sales/[id]', params: { id: m.id } })} />
          )) : (
            <Row title={t('home.noMemos')} subtitle={t('home.noMemosSub')} left={<IconTile icon="receipt-outline" />} last />
          )}
        </Group>
      </ScrollView>

      <Sheet visible={more} onClose={() => setMore(false)} title={user.name}>
        <T v="caption" c={color.muted} style={{ marginTop: -6, marginBottom: space.lg }}>{ROLE_LABEL[user.role][lang]}</T>
        <Group>
          {can('user.manage') ? (
            <Row title={t('more.staff')} subtitle={t('more.staffSub')} left={<IconTile icon="people" />}
              onPress={() => { setMore(false); router.push('/users'); }} />
          ) : null}
          {can('settings.manage') ? (
            <Row title={t('more.categories')} subtitle={t('cat.sub')} left={<IconTile icon="folder-open" />}
              onPress={() => { setMore(false); router.push('/categories'); }} />
          ) : null}
          {can('settings.manage') ? (
            <Row title={t('more.brands')} subtitle={t('brand.sub')} left={<IconTile icon="pricetags" />}
              onPress={() => { setMore(false); router.push('/brands'); }} />
          ) : null}
          {can('settings.manage') ? (
            <Row title={t('more.units')} subtitle={t('unit.sub')} left={<IconTile icon="resize" />}
              onPress={() => { setMore(false); router.push('/units'); }} />
          ) : null}
          {can('settings.manage') ? (
            <Row title={t('more.shop')} subtitle={t('more.shopSub')} left={<IconTile icon="storefront" />}
              onPress={() => { setMore(false); router.push('/settings'); }} />
          ) : null}
          <Row title={t('more.security')} subtitle={t('more.securitySub')} left={<IconTile icon="key" />}
            onPress={() => { setMore(false); router.push('/security'); }} />
          {pinLock ? (
            <Row title={t('more.lock')} subtitle={t('more.lockSub')} left={<IconTile icon="lock-closed" />}
              onPress={() => { setMore(false); lock(); }} />
          ) : null}
          <Row title={t('more.signOut')} subtitle={t('more.signOutSub')} left={<IconTile icon="log-out" tone={color.khata} />} last
            onPress={async () => { setMore(false); await signOut(); router.replace('/login'); }} />
        </Group>
      </Sheet>
    </View>
  );
}
