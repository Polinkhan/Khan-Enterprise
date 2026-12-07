import { useCallback, useState } from 'react';
import { FlatList, Text, TextInput, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useSession } from '@/auth/session';
import { businessDate } from '@/db/repo';
import { listSales, salesSummary, type SaleListRow } from '@/db/sales';
import { formatTaka, toBanglaDigits } from '@/domain/money';
import { METHOD_BN, memoDateTime } from '@/print/memo';
import { Button, Card, Chips, Empty, C, s } from '@/ui/kit';

type Summary = Awaited<ReturnType<typeof salesSummary>>;

export default function SalesList() {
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

  return (
    <View style={{ flex: 1, padding: 16, backgroundColor: C.bg }}>
      {sum ? (
        <Card style={{ backgroundColor: C.brandSoft }}>
          <View style={s.row}>
            <Text style={s.muted}>আজ {toBanglaDigits(String(sum.count))}টি মেমো{onlyMine ? ' (আপনার)' : ''}</Text>
            <Text style={{ fontSize: 20, fontWeight: '700', color: C.brand }}>{formatTaka(sum.total)}</Text>
          </View>
          <Text style={s.muted}>
            {sum.byMethod.filter((m) => m.total).map((m) => `${METHOD_BN[m.method] ?? m.method} ${formatTaka(m.total)}`).join(' · ') || 'আজ কোনো জমা নেই'}
            {sum.due > 0 ? ` · বাকিতে ${formatTaka(sum.due)}` : ''}
          </Text>
          {can('cost.view') ? <Text style={s.muted}>আনুমানিক লাভ · Gross profit {formatTaka(sum.profit)}</Text> : null}
        </Card>
      ) : null}
      <TextInput style={[s.input, { marginBottom: 10 }]} placeholder="মেমো নং, নাম বা মোবাইল · Search"
        placeholderTextColor="#9AA5A0" value={q} onChangeText={setQ} onSubmitEditing={load} returnKeyType="search" />
      <Chips value={range} onChange={setRange} options={[{ value: 'today', label: 'আজ · Today' }, { value: 'all', label: 'সব · All' }]} />
      <FlatList
        data={rows}
        keyExtractor={(r) => r.id}
        ListEmptyComponent={<Empty text={'কোনো মেমো নেই\nNo memos'} />}
        renderItem={({ item }) => (
          <Card onPress={() => router.push({ pathname: '/sales/[id]', params: { id: item.id } })}
            style={item.status === 'cancelled' ? { opacity: 0.5 } : undefined}>
            <View style={s.row}>
              <View style={{ flex: 1 }}>
                <Text style={s.strong}>{item.doc_no}{item.status === 'cancelled' ? ' · বাতিল' : ''}</Text>
                <Text style={s.muted}>{item.party_name || 'নগদ ক্রেতা'} · {item.salesman_name}</Text>
                <Text style={s.muted}>{memoDateTime(item.created_at)}</Text>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={{ fontWeight: '700', fontSize: 16 }}>{formatTaka(item.grand_total)}</Text>
                {item.due > 0 ? <Text style={{ color: C.due, fontSize: 12 }}>বাকি {formatTaka(item.due)}</Text> : null}
              </View>
            </View>
          </Card>
        )}
      />
      <Button label="+ নতুন মেমো · New memo" onPress={() => router.push('/sales/new')} />
    </View>
  );
}
