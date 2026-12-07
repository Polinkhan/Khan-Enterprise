import { useCallback, useState } from 'react';
import { FlatList, Text, TextInput, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useSession } from '@/auth/session';
import { listProducts, type ProductListRow } from '@/db/repo';
import { formatTaka, toBanglaDigits } from '@/domain/money';
import { formatQty, fromBaseMilli } from '@/domain/quantity';
import { Button, Card, Chips, Empty, C, s } from '@/ui/kit';

export default function Products() {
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
    <View style={{ flex: 1, padding: 16, backgroundColor: C.bg }}>
      <TextInput style={[s.input, { marginBottom: 10 }]} placeholder="খুঁজুন: নাম, ব্র্যান্ড, সাইজ, বারকোড · Search"
        placeholderTextColor="#9AA5A0" value={q} onChangeText={setQ} onSubmitEditing={load} returnKeyType="search" />
      <Chips value={filter} onChange={setFilter}
        options={[{ value: 'all', label: 'সব · All' }, { value: 'low', label: 'কম স্টক · Low stock' }]} />
      <FlatList
        data={rows}
        keyExtractor={(r) => r.id}
        ListEmptyComponent={<Empty text={'কোনো পণ্য নেই\nNo products yet'} />}
        renderItem={({ item }) => {
          const qty = fromBaseMilli(item.qty_base);
          const low = item.qty_base <= item.reorder_level;
          return (
            <Card onPress={() => router.push({ pathname: '/products/[id]', params: { id: item.id } })}>
              <View style={s.row}>
                <View style={{ flex: 1, paddingRight: 8 }}>
                  <Text style={s.strong}>{item.name}</Text>
                  <Text style={s.muted}>{[item.brand, item.size].filter(Boolean).join(' · ') || ' '}</Text>
                  <Text style={s.muted}>{formatTaka(item.sale_price)} / {item.uom_bn}</Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={{ fontSize: 20, fontWeight: '700', color: qty <= 0 ? C.due : low ? C.warn : C.ink }}>
                    {toBanglaDigits(formatQty(qty))}
                  </Text>
                  <Text style={s.muted}>{item.uom_bn}{low ? ' · কম' : ''}</Text>
                </View>
              </View>
            </Card>
          );
        }}
      />
      {can('product.edit') ? <Button label="+ নতুন পণ্য · Add product" onPress={() => router.push('/products/new')} /> : null}
    </View>
  );
}
