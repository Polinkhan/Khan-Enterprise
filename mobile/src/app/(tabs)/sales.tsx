import { useCallback, useState } from 'react';
import { FlatList, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useSession } from '@/auth/session';
import { businessDate } from '@/db/repo';
import { listSales, salesSummary, type SaleListRow } from '@/db/sales';
import { formatTaka, toBanglaDigits } from '@/domain/money';
import { METHOD_BN, memoDateTime } from '@/print/memo';
import {
  Avatar, Button, EmptyState, GroupItem, Pill, Row, SearchBar, Segmented, T, TabHeader, color, radius, space,
} from '@/ui/kit';

type Summary = Awaited<ReturnType<typeof salesSummary>>;

export default function SalesTab() {
  const { db, user, can } = useSession();
  const [range, setRange] = useState<'today' | 'all'>('today');
  const [q, setQ] = useState('');
  const [rows, setRows] = useState<SaleListRow[]>([]);
  const [sum, setSum] = useState<Summary | null>(null);
  const onlyMine = !can('report.view');

  const load = useCallback(() => {
    const today = businessDate(Date.now());
    const salesmanId = onlyMine ? user?.id : undefined;
    listSales(db, { date: range === 'today' ? today : undefined, search: q, salesmanId }).then(setRows);
    salesSummary(db, today, salesmanId).then(setSum);
  }, [db, range, q, onlyMine, user?.id]);
  useFocusEffect(load);

  const header = (
    <View>
      {sum ? (
        <View style={{ flexDirection: 'row', gap: 10, marginBottom: space.lg }}>
          <Stat label="আজ বিক্রি" value={formatTaka(sum.total)} />
          <Stat label="মেমো" value={toBanglaDigits(String(sum.count))} />
          <Stat label="বাকিতে" value={formatTaka(sum.due)} tone={sum.due ? color.khata : undefined} />
        </View>
      ) : null}
      {sum?.byMethod.some((m) => m.total) ? (
        <T v="caption" c={color.muted} style={{ marginTop: -6, marginBottom: space.md }}>
          {sum.byMethod.filter((m) => m.total).map((m) => `${METHOD_BN[m.method] ?? m.method} ${formatTaka(m.total)}`).join('   ')}
        </T>
      ) : null}
      <SearchBar value={q} onChangeText={setQ} placeholder="মেমো নম্বর, নাম বা মোবাইল" />
      <Segmented value={range} onChange={setRange} options={[
        { value: 'today', label: 'আজ', icon: 'today-outline' }, { value: 'all', label: 'সব মেমো', icon: 'albums-outline' },
      ]} />
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: color.glaze }}>
      <TabHeader title="মেমো" subtitle={onlyMine ? 'আপনার করা বিক্রি' : 'দোকানের সব বিক্রি'} />
      <FlatList
        data={rows}
        keyExtractor={(r) => r.id}
        contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: 32 }}
        ListHeaderComponent={header}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={
          <EmptyState icon="receipt-outline" title={q ? 'কিছু পাওয়া যায়নি' : range === 'today' ? 'আজ এখনও মেমো হয়নি' : 'কোনো মেমো নেই'}
            body={q ? 'অন্য নম্বর বা নাম দিয়ে খুঁজুন।' : 'প্রথম মেমোটি করুন, এখানে দেখা যাবে।'}
            action={q ? undefined : <Button label="নতুন মেমো" icon="add" onPress={() => router.push('/sales/new')} />} />
        }
        renderItem={({ item, index }) => {
          const cancelled = item.status === 'cancelled';
          return (
            <GroupItem index={index} count={rows.length}>
              <Row
                title={item.party_name || 'নগদ ক্রেতা'}
                titleColor={cancelled ? color.faint : undefined}
                subtitle={`${item.doc_no}   ${memoDateTime(item.created_at)}${onlyMine ? '' : `   ${item.salesman_name}`}`}
                left={<Avatar name={item.party_name || 'ন'} size={40} />}
                right={
                  <View style={{ alignItems: 'flex-end', gap: 2 }}>
                    <T v="bodyStrong" c={cancelled ? color.faint : color.ink}
                      style={cancelled ? { textDecorationLine: 'line-through' } : undefined}>{formatTaka(item.grand_total)}</T>
                    {cancelled ? <Pill label="বাতিল" tone={color.khata} />
                      : item.due > 0 ? <Pill label={`বাকি ${formatTaka(item.due)}`} tone={color.khata} />
                        : <Pill label="পরিশোধিত" tone={color.ledger} />}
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
