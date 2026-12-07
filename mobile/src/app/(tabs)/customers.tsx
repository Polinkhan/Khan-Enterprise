import { useCallback, useState } from 'react';
import { FlatList, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useSession } from '@/auth/session';
import { listParties, type PartyKind, type PartyListRow } from '@/db/repo';
import { formatTaka, toBanglaDigits } from '@/domain/money';
import { KIND_LABEL } from '@/ui/labels';
import {
  Avatar, Button, EmptyState, GroupItem, IconButton, Row, SearchBar, Segmented, T, TabHeader, color, radius, space,
} from '@/ui/kit';

export default function CustomersTab() {
  const { db, user, can } = useSession();
  const params = useLocalSearchParams<{ due?: string }>();
  const [q, setQ] = useState('');
  const [kind, setKind] = useState<PartyKind | 'all' | 'due'>(params.due ? 'due' : 'all');
  const [rows, setRows] = useState<PartyListRow[]>([]);
  const seeAll = can('party.view_all_dues');

  const load = useCallback(() => {
    listParties(db, {
      search: q, kind: kind === 'due' ? 'all' : kind, onlyDue: kind === 'due', ownerUserId: seeAll ? undefined : user?.id,
    }).then(setRows);
  }, [db, q, kind, seeAll, user?.id]);
  useFocusEffect(load);

  const totalDue = rows.reduce((a, r) => a + Math.max(r.balance, 0), 0);
  const dueCount = rows.filter((r) => r.balance > 0).length;

  return (
    <View style={{ flex: 1, backgroundColor: color.glaze }}>
      <TabHeader title="খাতা" subtitle={seeAll ? 'কাস্টমার, মিস্ত্রি ও সাপ্লায়ার' : 'আপনার যোগ করা কাস্টমার'}
        right={can('customer.create') ? (
          <IconButton icon="person-add" label="নতুন কাস্টমার" bg={color.cobalt} tone="#fff" size={20}
            onPress={() => router.push('/customers/new')} />
        ) : undefined} />
      <FlatList
        data={rows}
        keyExtractor={(r) => r.id}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: 32 }}
        ListHeaderComponent={
          <View>
            {dueCount ? (
              <View style={{ backgroundColor: color.khataSoft, borderRadius: radius.lg, padding: space.lg, marginBottom: space.lg, flexDirection: 'row', alignItems: 'center' }}>
                <View style={{ flex: 1 }}>
                  <T v="caption" c={color.khata}>{toBanglaDigits(String(dueCount))} জনের কাছে মোট বাকি</T>
                  <T v="display" c={color.khata}>{formatTaka(totalDue)}</T>
                </View>
              </View>
            ) : null}
            <SearchBar value={q} onChangeText={setQ} placeholder="নাম বা মোবাইল নম্বর" />
            <Segmented scroll value={kind} onChange={setKind} options={[
              { value: 'all', label: 'সবাই' }, { value: 'due', label: 'বাকি আছে', icon: 'alert-circle-outline' },
              { value: 'customer', label: 'কাস্টমার' }, { value: 'mistri', label: 'মিস্ত্রি' }, { value: 'supplier', label: 'সাপ্লায়ার' },
            ]} />
          </View>
        }
        ListEmptyComponent={
          <EmptyState icon="book-outline"
            title={q ? 'কাউকে পাওয়া যায়নি' : kind === 'due' ? 'কারও কাছে বাকি নেই' : 'খাতা এখনও খালি'}
            body={q ? 'নামের বানান বা মোবাইল নম্বর দেখে নিন।' : kind === 'due' ? 'সব হিসাব পরিশোধিত।' : 'কাগজের খাতার কাস্টমারদের পুরনো বাকি সহ যোগ করুন।'}
            action={!q && kind === 'all' && can('customer.create')
              ? <Button label="কাস্টমার যোগ করুন" icon="person-add" onPress={() => router.push('/customers/new')} /> : undefined} />
        }
        renderItem={({ item, index }) => (
          <GroupItem index={index} count={rows.length}>
            <Row
              title={item.name}
              subtitle={[KIND_LABEL[item.kind], item.phone].filter(Boolean).join('   ')}
              left={<Avatar name={item.name} size={42} />}
              right={
                <View style={{ alignItems: 'flex-end' }}>
                  <T v="bodyStrong" c={item.balance > 0 ? color.khata : item.balance < 0 ? color.ledger : color.faint}>
                    {formatTaka(Math.abs(item.balance))}
                  </T>
                  <T v="micro" c={color.muted}>{item.balance > 0 ? 'বাকি' : item.balance < 0 ? 'অগ্রিম' : 'হিসাব শূন্য'}</T>
                </View>
              }
              last={index === rows.length - 1}
              onPress={() => router.push({ pathname: '/customers/[id]', params: { id: item.id } })}
            />
          </GroupItem>
        )}
      />
    </View>
  );
}
