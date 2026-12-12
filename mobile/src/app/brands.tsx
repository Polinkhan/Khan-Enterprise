// The owner keeps the list of brands (RFL, Bengal…), so items pick a brand instead of typing it.
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useSession } from '@/auth/session';
import { createBrand, deleteBrand, listBrands, renameBrand } from '@/api/shop';
import type { BrandRow } from '@/db/repo';
import { useI18n } from '@/i18n';
import {
  Button, EmptyState, Field, Group, IconTile, NoAccess, Notice, Row, Screen, Sheet, T, color, space, useToast,
} from '@/ui/kit';

export default function BrandsScreen() {
  const toast = useToast();
  const { t, digits, err: localErr } = useI18n();
  const { api, can } = useSession();
  const [brands, setBrands] = useState<BrandRow[] | null>(null);
  const [newName, setNewName] = useState('');
  const [editing, setEditing] = useState<BrandRow | null>(null);
  const [name, setName] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [sheetErr, setSheetErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => { listBrands(api).then(setBrands).catch((e) => setErr(localErr(e))); }, [api, localErr]);
  useFocusEffect(load);
  if (!can('settings.manage')) return <NoAccess />;

  async function add() {
    setErr(null);
    setBusy(true);
    try {
      await createBrand(api, newName);
      setNewName('');
      toast(t('brand.added'));
      load();
    } catch (e) {
      setErr(localErr(e));
    } finally {
      setBusy(false);
    }
  }

  async function sheetAction(fn: () => Promise<unknown>, msg: string) {
    setSheetErr(null);
    setBusy(true);
    try {
      await fn();
      toast(msg);
      setEditing(null);
      load();
    } catch (e) {
      setSheetErr(localErr(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Notice text={err} />
      <Group title={t('brand.new')}>
        <View style={{ padding: space.lg }}>
          <Field value={newName} onChangeText={setNewName} placeholder={t('brand.namePh')} onSubmitEditing={add} returnKeyType="done" />
          <Button label={t('common.add')} icon="add" kind="quiet" onPress={add} busy={busy && !editing} disabled={!newName.trim()} />
        </View>
      </Group>

      {brands && !brands.length ? <EmptyState icon="pricetags-outline" title={t('brand.empty')} body={t('brand.emptyBody')} /> : null}
      {brands?.length ? (
        <Group title={t('brand.title')}>
          {brands.map((b, i) => (
            <Row key={b.id} title={b.name} subtitle={t('cat.items', { n: digits(b.product_count) })}
              left={<IconTile icon="pricetag-outline" size={34} />} last={i === brands.length - 1}
              onPress={() => { setSheetErr(null); setName(b.name); setEditing(b); }} />
          ))}
        </Group>
      ) : null}

      <Sheet visible={editing !== null} onClose={() => setEditing(null)} title={t('brand.edit')}>
        <Notice text={sheetErr} />
        <Field label={t('common.name')} value={name} onChangeText={setName} autoFocus placeholder={t('brand.namePh')} />
        <Button label={t('common.save')} icon="checkmark" busy={busy} disabled={!name.trim()}
          onPress={() => { if (editing) void sheetAction(() => renameBrand(api, editing.id, name), t('brand.saved')); }} />
        <View style={{ marginTop: space.md }}>
          <Button label={t('brand.delete')} icon="trash-outline" kind="secondary" disabled={busy}
            onPress={() => { if (editing) void sheetAction(() => deleteBrand(api, editing.id), t('brand.deleted')); }} />
          <T v="caption" c={color.muted} style={{ marginTop: 6, textAlign: 'center' }}>{t('brand.deleteHint')}</T>
        </View>
      </Sheet>
    </Screen>
  );
}
