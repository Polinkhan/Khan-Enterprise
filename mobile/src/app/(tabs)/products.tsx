import { useCallback, useState } from 'react';
import { FlatList, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useSession } from '@/auth/session';
import { listCategories, listProducts } from '@/api/shop';
import type { CategoryRow, ProductListRow } from '@/db/repo';
import { fromBaseMilli } from '@/domain/quantity';
import { useI18n } from '@/i18n';
import {
  Button, EmptyState, GroupItem, IconButton, Pill, Row, SearchBar, Segmented, T, TabHeader, color, space,
} from '@/ui/kit';
import { CategoryPicker } from '@/ui/CategoryPicker';
import { ProductPhoto } from '@/ui/ProductPhoto';

export default function ProductsTab() {
  const { t, money, digits, qty, unitName } = useI18n();
  const { api, can } = useSession();
  const params = useLocalSearchParams<{ low?: string }>();
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<'all' | 'low'>(params.low ? 'low' : 'all');
  const [rows, setRows] = useState<ProductListRow[]>([]);
  const [cats, setCats] = useState<CategoryRow[]>([]);
  const [cat, setCat] = useState('');

  const load = useCallback(() => {
    listProducts(api, q, filter === 'low', cat || undefined).then(setRows).catch(() => {});
    listCategories(api).then(setCats).catch(() => {});
  }, [api, q, filter, cat]);
  useFocusEffect(load);

  return (
    <View style={{ flex: 1, backgroundColor: color.glaze }}>
      <TabHeader title={t('stock.title')} subtitle={t('stock.count', { n: digits(rows.length) })}
        right={can('product.edit') ? (
          <IconButton icon="add" label={t('stock.newItem')} bg={color.cobalt} tone="#fff" onPress={() => router.push('/products/new')} />
        ) : undefined} />
      <FlatList
        data={rows}
        keyExtractor={(r) => r.id}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: 32 }}
        ListHeaderComponent={
          <View>
            <SearchBar value={q} onChangeText={setQ} placeholder={t('stock.search')} />
            <Segmented value={filter} onChange={setFilter} tone={filter === 'low' ? color.amber : color.cobalt} options={[
              { value: 'all', label: t('stock.all'), icon: 'grid-outline' },
              { value: 'low', label: t('stock.low'), icon: 'alert-circle-outline' },
            ]} />
            {cats.length ? <CategoryPicker categories={cats} value={cat} onChange={setCat} allLabel={t('cat.allItems')} /> : null}
          </View>
        }
        ListEmptyComponent={
          <EmptyState icon="cube-outline"
            title={t(q || cat ? 'stock.emptySearch' : filter === 'low' ? 'stock.emptyLow' : 'stock.emptyAll')}
            body={t(q ? 'stock.emptySearchBody' : cat ? 'stock.emptyCatBody' : filter === 'low' ? 'stock.emptyLowBody' : 'stock.emptyAllBody')}
            action={!q && !cat && filter === 'all' && can('product.edit')
              ? <Button label={t('stock.addFirst')} icon="add" onPress={() => router.push('/products/new')} /> : undefined} />
        }
        renderItem={({ item, index }) => {
          const out = item.qty_base <= 0;
          const low = !out && item.qty_base <= item.reorder_level;
          const tone = out ? color.khata : low ? color.amber : color.ink;
          const unit = unitName({ name_bn: item.uom_bn, name_en: item.uom_en });
          return (
            <GroupItem index={index} count={rows.length}>
              <Row
                title={item.name}
                subtitle={[item.brand, item.size, `${money(item.sale_price)} / ${unit}`].filter(Boolean).join('   ')}
                left={<ProductPhoto id={item.id} photoAt={item.photo_at} size={44} tone={out ? color.khata : low ? color.amber : color.cobalt} />}
                right={
                  <View style={{ alignItems: 'flex-end' }}>
                    <T v="heading" c={tone}>{qty(fromBaseMilli(item.qty_base))}</T>
                    {out ? <Pill label={t('stock.outPill')} tone={color.khata} /> : low ? <Pill label={t('stock.lowPill')} tone={color.amber} />
                      : <T v="micro" c={color.muted}>{unit}</T>}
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
