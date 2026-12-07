import { useCallback, useState } from 'react';
import { FlatList, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useSession } from '@/auth/session';
import { businessDate } from '@/db/repo';
import { listSales, salesSummary } from '@/api/shop';
import type { SaleListRow } from '@/db/sales';
import { useI18n } from '@/i18n';
import { memoDateTime } from '@/print/memo';
import { methodKey } from '@/ui/labels';
import {
  Avatar, Button, EmptyState, GroupItem, Pill, Row, SearchBar, Segmented, T, TabHeader, color, radius, space,
} from '@/ui/kit';

type Summary = Awaited<ReturnType<typeof salesSummary>>;

export default function SalesTab() {
  const { t, lang, money, digits } = useI18n();
  const { api, can } = useSession();
  const [range, setRange] = useState<'today' | 'all'>('today');
  const [q, setQ] = useState('');
  const [rows, setRows] = useState<SaleListRow[]>([]);
  const [sum, setSum] = useState<Summary | null>(null);
  const onlyMine = !can('report.view');

  const load = useCallback(() => {
    const today = businessDate(Date.now());
    listSales(api, { date: range === 'today' ? today : undefined, search: q, mine: onlyMine }).then(setRows).catch(() => {});
    salesSummary(api, today, onlyMine).then(setSum).catch(() => {});
  }, [api, range, q, onlyMine]);
  useFocusEffect(load);

  const header = (
    <View>
      {sum ? (
        <View style={{ flexDirection: 'row', gap: 10, marginBottom: space.lg }}>
          <Stat label={t('sales.statToday')} value={money(sum.total)} />
          <Stat label={t('sales.statMemos')} value={digits(sum.count)} />
          <Stat label={t('sales.statCredit')} value={money(sum.due)} tone={sum.due ? color.khata : undefined} />
        </View>
      ) : null}
      {sum?.byMethod.some((m) => m.total) ? (
        <T v="caption" c={color.muted} style={{ marginTop: -6, marginBottom: space.md }}>
          {sum.byMethod.filter((m) => m.total).map((m) => `${t(methodKey(m.method))} ${money(m.total)}`).join('     ')}
        </T>
      ) : null}
      <SearchBar value={q} onChangeText={setQ} placeholder={t('sales.search')} />
      <Segmented value={range} onChange={setRange} options={[
        { value: 'today', label: t('sales.today'), icon: 'today-outline' },
        { value: 'all', label: t('sales.all'), icon: 'albums-outline' },
      ]} />
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: color.glaze }}>
      <TabHeader title={t('sales.title')} subtitle={t(onlyMine ? 'sales.subMine' : 'sales.subAll')} />
      <FlatList
        data={rows}
        keyExtractor={(r) => r.id}
        contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: 32 }}
        ListHeaderComponent={header}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={
          <EmptyState icon="receipt-outline"
            title={t(q ? 'sales.emptySearch' : range === 'today' ? 'sales.emptyToday' : 'sales.emptyAll')}
            body={t(q ? 'sales.emptySearchBody' : 'sales.emptyBody')}
            action={q ? undefined : <Button label={t('tab.newMemo')} icon="add" onPress={() => router.push('/sales/new')} />} />
        }
        renderItem={({ item, index }) => {
          const cancelled = item.status === 'cancelled';
          const party = item.party_name || t('common.walkIn');
          return (
            <GroupItem index={index} count={rows.length}>
              <Row
                title={party}
                titleColor={cancelled ? color.faint : undefined}
                subtitle={`${item.doc_no}   ${memoDateTime(item.created_at, lang)}${onlyMine ? '' : `   ${item.salesman_name}`}`}
                left={<Avatar name={party} size={40} />}
                right={
                  <View style={{ alignItems: 'flex-end', gap: 2 }}>
                    <T v="bodyStrong" c={cancelled ? color.faint : color.ink}
                      style={cancelled ? { textDecorationLine: 'line-through' } : undefined}>{money(item.grand_total)}</T>
                    {cancelled ? <Pill label={t('common.cancelled')} tone={color.khata} />
                      : item.due > 0 ? <Pill label={t('common.dueAmount', { amount: money(item.due) })} tone={color.khata} />
                        : <Pill label={t('common.paid')} tone={color.ledger} />}
                  </View>
                }
                last={index === rows.length - 1}
                onPress={() => router.push({ pathname: '/sales/[id]', params: { id: item.id } })}
              />
            </GroupItem>
          );
        }}
      />
    </View>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <View style={{ flex: 1, backgroundColor: color.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: color.line, padding: 12 }}>
      <T v="caption" c={color.muted}>{label}</T>
      <T v="bodyStrong" c={tone} numberOfLines={1} adjustsFontSizeToFit>{value}</T>
    </View>
  );
}
