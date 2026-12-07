import { useCallback, useState } from 'react';
import { FlatList, Text, TextInput, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useSession } from '@/auth/session';
import { listParties, type PartyKind, type PartyListRow } from '@/db/repo';
import { formatTaka } from '@/domain/money';
import { Button, Card, Chips, Empty, C, s } from '@/ui/kit';
import { KIND_LABEL } from '@/ui/labels';

export default function Customers() {
  const { db, user, can } = useSession();
  const params = useLocalSearchParams<{ due?: string }>();
  const [q, setQ] = useState('');
  const [kind, setKind] = useState<PartyKind | 'all'>('all');
  const [onlyDue, setOnlyDue] = useState<'all' | 'due'>(params.due ? 'due' : 'all');
  const [rows, setRows] = useState<PartyListRow[]>([]);
  const seeAll = can('party.view_all_dues');

  const load = useCallback(() => {
    listParties(db, { search: q, kind, onlyDue: onlyDue === 'due', ownerUserId: seeAll ? undefined : user?.id })
      .then(setRows);
  }, [db, q, kind, onlyDue, seeAll, user?.id]);
  useFocusEffect(load);

  const total = rows.reduce((a, r) => a + Math.max(r.balance, 0), 0);

  return (
    <View style={{ flex: 1, padding: 16, backgroundColor: C.bg }}>
      <TextInput style={[s.input, { marginBottom: 10 }]} placeholder="নাম বা মোবাইল · Name or phone"
        placeholderTextColor="#9AA5A0" value={q} onChangeText={setQ} onSubmitEditing={load} returnKeyType="search" />
      <Chips value={kind} onChange={setKind} options={[
        { value: 'all', label: 'সব' }, { value: 'customer', label: 'কাস্টমার' },
        { value: 'mistri', label: 'মিস্ত্রি' }, { value: 'supplier', label: 'সাপ্লায়ার' },
      ]} />
      <Chips value={onlyDue} onChange={setOnlyDue}
        options={[{ value: 'all', label: 'সবাই · Everyone' }, { value: 'due', label: 'শুধু বাকি · With dues' }]} />
      {!seeAll ? <Text style={[s.muted, { marginBottom: 8 }]}>শুধু আপনার যোগ করা কাস্টমার দেখানো হচ্ছে · Showing your customers only</Text> : null}
      {onlyDue === 'due' ? (
        <Card style={{ backgroundColor: C.dueSoft }}>
          <View style={s.row}>
            <Text style={{ color: C.due }}>মোট বাকি · Total due</Text>
            <Text style={{ color: C.due, fontWeight: '700', fontSize: 18 }}>{formatTaka(total)}</Text>
          </View>
        </Card>
      ) : null}
      <FlatList
        data={rows}
        keyExtractor={(r) => r.id}
        ListEmptyComponent={<Empty text={'কেউ নেই\nNo one here yet'} />}
        renderItem={({ item }) => (
          <Card onPress={() => router.push({ pathname: '/customers/[id]', params: { id: item.id } })}>
            <View style={s.row}>
              <View style={{ flex: 1, paddingRight: 8 }}>
                <Text style={s.strong}>{item.name}</Text>
                <Text style={s.muted}>{KIND_LABEL[item.kind]}{item.phone ? ` · ${item.phone}` : ''}</Text>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={{ fontWeight: '700', fontSize: 16, color: item.balance > 0 ? C.due : item.balance < 0 ? C.ok : C.muted }}>
                  {formatTaka(Math.abs(item.balance))}
                </Text>
                <Text style={s.muted}>{item.balance > 0 ? 'বাকি' : item.balance < 0 ? 'অগ্রিম' : 'পরিশোধিত'}</Text>
              </View>
            </View>
          </Card>
        )}
      />
      {can('customer.create') ? (
        <Button label="+ নতুন কাস্টমার · Add" onPress={() => router.push('/customers/new')} />
      ) : null}
    </View>
  );
}
