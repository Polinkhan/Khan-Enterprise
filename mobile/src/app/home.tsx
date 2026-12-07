import { useCallback, useState } from 'react';
import { Text, View } from 'react-native';
import { Redirect, router, useFocusEffect } from 'expo-router';
import { useSession } from '@/auth/session';
import { businessDate, dashboardSummary } from '@/db/repo';
import { salesSummary } from '@/db/sales';
import { formatTaka, toBanglaDigits } from '@/domain/money';
import { ROLE_LABEL } from '@/domain/permissions';
import { Button, Card, Screen, C, s } from '@/ui/kit';

type Summary = Awaited<ReturnType<typeof dashboardSummary>> & { salesToday: number; memosToday: number };

export default function Home() {
  const { db, user, shop, signOut, can } = useSession();
  const [sum, setSum] = useState<Summary | null>(null);
  const seeReports = can('report.view');

  useFocusEffect(useCallback(() => {
    const today = businessDate(Date.now());
    const mine = seeReports ? undefined : user?.id;
    Promise.all([dashboardSummary(db, today), salesSummary(db, today, mine)]).then(([d, sales]) =>
      setSum({ ...d, salesToday: sales.total, memosToday: sales.count }));
  }, [db, user?.id, seeReports]));

  if (!user || !shop) return <Redirect href="/" />;

  const tiles: { bn: string; en: string; value: string; tone: string; bg: string; show: boolean; go?: () => void }[] = [
    { bn: 'আজকের বিক্রি', en: `Sales today · ${toBanglaDigits(String(sum?.memosToday ?? 0))}টি মেমো`,
      value: formatTaka(sum?.salesToday ?? 0), tone: C.brand, bg: C.card, show: true, go: () => router.push('/sales') },
    { bn: 'মোট বাকি', en: `Total dues · ${toBanglaDigits(String(sum?.duesCount ?? 0))} জন`,
      value: formatTaka(sum?.duesTotal ?? 0), tone: C.due, bg: C.dueSoft,
      show: can('party.view_all_dues'), go: () => router.push({ pathname: '/customers', params: { due: '1' } }) },
    { bn: 'আজ আদায়', en: 'Collected today', value: formatTaka(sum?.collectedToday ?? 0), tone: C.ok, bg: C.brandSoft,
      show: can('party.view_all_dues') },
    { bn: 'কম স্টক', en: 'Low-stock items', value: toBanglaDigits(String(sum?.lowStockCount ?? 0)), tone: C.warn,
      bg: C.warnSoft, show: true, go: () => router.push({ pathname: '/products', params: { low: '1' } }) },
    { bn: 'স্টকের মূল্য (ক্রয়মূল্যে)', en: 'Stock value at cost', value: formatTaka(sum?.stockValue ?? 0), tone: C.ink,
      bg: C.card, show: can('cost.view') },
  ];

  return (
    <Screen>
      <View style={[s.row, { marginBottom: 14 }]}>
        <View>
          <Text style={s.title}>{shop.nameBn}</Text>
          <Text style={s.muted}>{user.name} · {ROLE_LABEL[user.role].bn}</Text>
        </View>
        <Button label="লক" kind="secondary" onPress={() => { signOut(); router.replace('/login'); }} />
      </View>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 16 }}>
        {tiles.filter((t) => t.show).map((t) => (
          <Card key={t.bn} onPress={t.go} style={{ flexBasis: '47%', flexGrow: 1, backgroundColor: t.bg, marginBottom: 0 }}>
            <Text style={{ color: C.muted, fontSize: 13 }}>{t.bn}</Text>
            <Text style={{ color: t.tone, fontSize: 20, fontWeight: '700', marginVertical: 4 }}>{t.value}</Text>
            <Text style={{ color: C.muted, fontSize: 11 }}>{t.en}</Text>
          </Card>
        ))}
      </View>

      <View style={{ gap: 10 }}>
        <Button label="+ নতুন মেমো · New memo" onPress={() => router.push('/sales/new')} style={{ minHeight: 60 }} />
        <Button label="বিক্রির মেমো · Memos" kind="secondary" onPress={() => router.push('/sales')} />
        <Button label="পণ্য ও স্টক · Products & stock" kind="secondary" onPress={() => router.push('/products')} />
        <Button label="কাস্টমার ও বাকি খাতা · Customers" kind="secondary" onPress={() => router.push('/customers')} />
        {can('user.manage') ? (
          <Button label="স্টাফ ও রোল · Staff & roles" kind="secondary" onPress={() => router.push('/users')} />
        ) : null}
        {can('settings.manage') ? (
          <Button label="দোকান ও মেমো সেটিংস · Settings" kind="secondary" onPress={() => router.push('/settings')} />
        ) : null}
      </View>

      <Card style={{ marginTop: 20, backgroundColor: C.warnSoft }}>
        <Text style={{ color: C.warn, fontWeight: '700' }}>শীঘ্রই আসছে · Coming next</Text>
        <Text style={s.muted}>কোটেশন ও চালান, ফেরত, সাপ্লায়ার থেকে ক্রয়, রিপোর্ট, ক্লাউড সিঙ্ক{'\n'}Quotations & challans, returns, purchases, reports, cloud sync</Text>
      </Card>
    </Screen>
  );
}
