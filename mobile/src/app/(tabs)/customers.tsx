import { useCallback, useState } from 'react';
import { FlatList, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useSession } from '@/auth/session';
import { listParties } from '@/api/shop';
import type { PartyKind, PartyListRow } from '@/db/repo';
import { useI18n } from '@/i18n';
import { KIND_KEY } from '@/ui/labels';
import {
  Avatar, Button, EmptyState, GroupItem, IconButton, Row, SearchBar, T, TabHeader, color, radius, space,
} from '@/ui/kit';
import { Select } from '@/ui/Select';

export default function CustomersTab() {
  const { t, money, digits } = useI18n();
  const { api, can } = useSession();
  const params = useLocalSearchParams<{ due?: string }>();
  const [q, setQ] = useState('');
  const [kind, setKind] = useState<PartyKind | 'all' | 'due'>(params.due ? 'due' : 'all');
  const [rows, setRows] = useState<PartyListRow[]>([]);
  const seeAll = can('party.view_all_dues');

  const load = useCallback(() => {
    listParties(api, { search: q, kind: kind === 'due' ? 'all' : kind, onlyDue: kind === 'due' }).then(setRows).catch(() => {});
  }, [api, q, kind]);
  useFocusEffect(load);

  const totalDue = rows.reduce((a, r) => a + Math.max(r.balance, 0), 0);
  const dueCount = rows.filter((r) => r.balance > 0).length;

  return (
    <View style={{ flex: 1, backgroundColor: color.glaze }}>
      <TabHeader title={t('ledger.title')} subtitle={t(seeAll ? 'ledger.subAll' : 'ledger.subMine')}
        right={can('customer.create') ? (
          <IconButton icon="person-add" label={t('home.quick.newCustomer')} bg={color.cobalt} tone="#fff" size={20}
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
              <View style={{ backgroundColor: color.khataSoft, borderRadius: radius.lg, padding: space.lg, marginBottom: space.lg }}>
                <T v="caption" c={color.khata}>{t('ledger.totalDue', { n: digits(dueCount) })}</T>
                <T v="display" c={color.khata}>{money(totalDue)}</T>
              </View>
            ) : null}
            <SearchBar value={q} onChangeText={setQ} placeholder={t('ledger.search')} />
            <Select title={t('select.show')} value={kind} onChange={setKind} options={[
              { value: 'all', label: t('ledger.everyone') },
              { value: 'due', label: t('ledger.hasDues'), icon: 'alert-circle-outline' },
              { value: 'customer', label: t('kind.customer') },
              { value: 'mistri', label: t('kind.mistri') },
              { value: 'supplier', label: t('kind.supplier') },
            ]} />
          </View>
        }
        ListEmptyComponent={
          <EmptyState icon="book-outline"
            title={t(q ? 'ledger.emptySearch' : kind === 'due' ? 'ledger.emptyDue' : 'ledger.emptyAll')}
            body={t(q ? 'ledger.emptySearchBody' : kind === 'due' ? 'ledger.emptyDueBody' : 'ledger.emptyAllBody')}
            action={!q && kind === 'all' && can('customer.create')
              ? <Button label={t('ledger.addCustomer')} icon="person-add" onPress={() => router.push('/customers/new')} /> : undefined} />
        }
        renderItem={({ item, index }) => (
          <GroupItem index={index} count={rows.length}>
            <Row
              title={item.name}
              subtitle={[t(KIND_KEY[item.kind]), item.phone ? digits(item.phone) : null].filter(Boolean).join('   ')}
              left={<Avatar name={item.name} size={42} />}
              right={
                <View style={{ alignItems: 'flex-end' }}>
                  <T v="bodyStrong" c={item.balance > 0 ? color.khata : item.balance < 0 ? color.ledger : color.faint}>
                    {money(Math.abs(item.balance))}
                  </T>
                  <T v="micro" c={color.muted}>
                    {t(item.balance > 0 ? 'common.due' : item.balance < 0 ? 'common.advance' : 'common.settled')}
                  </T>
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
