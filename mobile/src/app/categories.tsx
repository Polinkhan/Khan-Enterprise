// The owner sets up the shop's categories once (e.g. স্যানিটারি → পাইপ, ফিটিংস), so items are
// picked into them instead of typed, and the same group is never spelled two ways.
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useSession } from '@/auth/session';
import { createCategory, deleteCategory, listCategories, renameCategory } from '@/api/shop';
import type { CategoryRow } from '@/db/repo';
import { useI18n } from '@/i18n';
import {
  Button, EmptyState, Field, Group, IconTile, NoAccess, Notice, Row, Screen, Sheet, T, color, space, useToast,
} from '@/ui/kit';

type SheetState = { mode: 'add'; parent: CategoryRow } | { mode: 'edit'; cat: CategoryRow } | null;

export default function CategoriesScreen() {
  const toast = useToast();
  const { t, digits, err: localErr } = useI18n();
  const { api, can } = useSession();
  const [cats, setCats] = useState<CategoryRow[] | null>(null);
  const [mainName, setMainName] = useState('');
  const [sheet, setSheet] = useState<SheetState>(null);
  const [name, setName] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [sheetErr, setSheetErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => { listCategories(api).then(setCats).catch((e) => setErr(localErr(e))); }, [api, localErr]);
  useFocusEffect(load);
  if (!can('settings.manage')) return <NoAccess />;

  const top = (cats ?? []).filter((c) => !c.parent_id);
  const kidsOf = (id: string) => (cats ?? []).filter((c) => c.parent_id === id);
  const count = (c: CategoryRow) =>
    c.product_count + kidsOf(c.id).reduce((n, k) => n + k.product_count, 0);

  async function addMain() {
    setErr(null);
    setBusy(true);
    try {
      await createCategory(api, mainName);
      setMainName('');
      toast(t('cat.added'));
      load();
    } catch (e) {
      setErr(localErr(e));
    } finally {
      setBusy(false);
    }
  }

  function openSheet(s: NonNullable<SheetState>) {
    setSheetErr(null);
    setName(s.mode === 'edit' ? s.cat.name : '');
    setSheet(s);
  }

  async function sheetAction(fn: () => Promise<unknown>, msg: string) {
    setSheetErr(null);
    setBusy(true);
    try {
      await fn();
      toast(msg);
      setSheet(null);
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
      <Group title={t('cat.newMain')}>
        <View style={{ padding: space.lg, paddingBottom: space.lg }}>
          <Field value={mainName} onChangeText={setMainName} placeholder={t('cat.namePh')} onSubmitEditing={addMain} returnKeyType="done" />
          <Button label={t('common.add')} icon="add" kind="quiet" onPress={addMain} busy={busy && !sheet} disabled={!mainName.trim()} />
        </View>
      </Group>

      {cats && !top.length ? <EmptyState icon="folder-open-outline" title={t('cat.empty')} body={t('cat.emptyBody')} /> : null}

      {top.map((c) => {
        const kids = kidsOf(c.id);
        return (
          <Group key={c.id} title={`${c.name}  ·  ${t('cat.items', { n: digits(count(c)) })}`}
            action={<T v="label" c={color.cobalt} onPress={() => openSheet({ mode: 'edit', cat: c })}>{t('common.change')}</T>}>
            {kids.map((k) => (
              <Row key={k.id} title={k.name} subtitle={t('cat.items', { n: digits(k.product_count) })}
                left={<IconTile icon="folder-outline" tone={color.ledger} size={34} />}
                onPress={() => openSheet({ mode: 'edit', cat: k })} />
            ))}
            <Row title={t('cat.addUnder', { name: c.name })} titleColor={color.cobalt} last
              left={<IconTile icon="add" size={34} />} onPress={() => openSheet({ mode: 'add', parent: c })} />
          </Group>
        );
      })}

      <Sheet visible={sheet !== null} onClose={() => setSheet(null)}
        title={sheet?.mode === 'add' ? t('cat.addUnder', { name: sheet.parent.name }) : t('cat.edit')}>
        <Notice text={sheetErr} />
        <Field label={t('common.name')} value={name} onChangeText={setName} autoFocus
          placeholder={sheet?.mode === 'add' || sheet?.cat.parent_id ? t('cat.subNamePh') : t('cat.namePh')} />
        <Button label={sheet?.mode === 'add' ? t('common.add') : t('common.save')} icon="checkmark" busy={busy} disabled={!name.trim()}
          onPress={() => {
            if (sheet?.mode === 'add') void sheetAction(() => createCategory(api, name, sheet.parent.id), t('cat.added'));
            else if (sheet) void sheetAction(() => renameCategory(api, sheet.cat.id, name), t('cat.saved'));
          }} />
        {sheet?.mode === 'edit' ? (
          <View style={{ marginTop: space.md }}>
            <Button label={t('cat.delete')} icon="trash-outline" kind="secondary" disabled={busy}
              onPress={() => void sheetAction(() => deleteCategory(api, sheet.cat.id), t('cat.deleted'))} />
            <T v="caption" c={color.muted} style={{ marginTop: 6, textAlign: 'center' }}>{t('cat.deleteHint')}</T>
          </View>
        ) : null}
      </Sheet>
    </Screen>
  );
}
