import { useCallback, useState } from 'react';
import { FlatList, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useSession } from '@/auth/session';
import { listProducts, type ProductListRow } from '@/db/repo';
import { formatTaka, toBanglaDigits } from '@/domain/money';
import { formatQty, fromBaseMilli } from '@/domain/quantity';
import {
  Button, EmptyState, GroupItem, IconButton, IconTile, Pill, Row, SearchBar, Segmented, T, TabHeader, color, space,
} from '@/ui/kit';

export default function ProductsTab() {
  const { db, can } = useSession();
  const params = useLocalSearchParams<{ low?: string }>();
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<'all' | 'low'>(params.low ? 'low' : 'all');
  const [rows, setRows] = useState<ProductListRow[]>([]);

  const load = useCallback(() => {
    listProducts(db, q, filter === 'low').then(setRows);
  }, [db, q, filter]);
  useFocusEffect(load);

  return (
    <View style={{ flex: 1, backgroundColor: color.glaze }}>
      <TabHeader title="স্টক" subtitle={`${toBanglaDigits(String(rows.length))}টি পণ্য`}
        right={can('product.edit') ? (
          <IconButton icon="add" label="নতুন পণ্য" bg={color.cobalt} tone="#fff" onPress={() => router.push('/products/new')} />
        ) : undefined} />
      <FlatList
        data={rows}
        keyExtractor={(r) => r.id}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: 32 }}
        ListHeaderComponent={
          <View>
            <SearchBar value={q} onChangeText={setQ} placeholder="নাম, ব্র্যান্ড, সাইজ বা বারকোড" />
            <Segmented value={filter} onChange={setFilter} tone={filter === 'low' ? color.amber : color.cobalt} options={[
              { value: 'all', label: 'সব পণ্য', icon: 'grid-outline' }, { value: 'low', label: 'কম স্টক', icon: 'alert-circle-outline' },
            ]} />
          </View>
        }
        ListEmptyComponent={
          <EmptyState icon="cube-outline"
            title={q ? 'কিছু পাওয়া যায়নি' : filter === 'low' ? 'কোনো পণ্যের স্টক কম নেই' : 'এখনও কোনো পণ্য নেই'}
            body={q ? 'বানান বা সাইজ বদলে খুঁজুন।' : filter === 'low' ? 'রিঅর্ডার লেভেলের নিচে নামলে এখানে দেখাবে।' : 'পাইপ, ফিটিংস, স্যানিটারি — দোকানের মাল যোগ করুন।'}
            action={!q && filter === 'all' && can('product.edit')
              ? <Button label="প্রথম পণ্য যোগ করুন" icon="add" onPress={() => router.push('/products/new')} /> : undefined} />
        }
        renderItem={({ item, index }) => {
          const qty = fromBaseMilli(item.qty_base);
          const out = item.qty_base <= 0;
          const low = !out && item.qty_base <= item.reorder_level;
          const tone = out ? color.khata : low ? color.amber : color.ink;
          return (
            <GroupItem index={index} count={rows.length}>
              <Row
                title={item.name}
                subtitle={[item.brand, item.size, `${formatTaka(item.sale_price)} / ${item.uom_bn}`].filter(Boolean).join('   ')}
                left={<IconTile icon="cube" tone={out ? color.khata : low ? color.amber : color.cobalt} size={40} />}
                right={
                  <View style={{ alignItems: 'flex-end' }}>
                    <T v="heading" c={tone}>{toBanglaDigits(formatQty(qty))}</T>
                    {out ? <Pill label="শেষ" tone={color.khata} /> : low ? <Pill label="কম" tone={color.amber} />
                      : <T v="micro" c={color.muted}>{item.uom_bn}</T>}
                  </View>
                }
                last={index === rows.length - 1}
                onPress={() => router.push({ pathname: '/products/[id]', params: { id: item.id } })}
              />
            </GroupItem>
          );
        }}
      />
    </View>
  );
}
