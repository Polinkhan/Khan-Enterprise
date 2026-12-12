// Units the shop counts stock in. The common ones come built in (পিস, ফুট, লেন্থ…); the owner can
// add the shop's own (e.g. গজ) or rename one. A unit some item uses can't be deleted.
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useSession } from '@/auth/session';
import { createUom, deleteUom, listUoms, updateUom } from '@/api/shop';
import type { UomUsageRow } from '@/db/repo';
import { useI18n } from '@/i18n';
import {
  Button, Field, Group, IconTile, NoAccess, Notice, Pill, Row, Screen, Segmented, Sheet, T, color, space, useToast,
} from '@/ui/kit';

type SheetState = { mode: 'add' } | { mode: 'edit'; unit: UomUsageRow } | null;

export default function UnitsScreen() {
  const toast = useToast();
  const { t, lang, digits, unitName, err: localErr } = useI18n();
  const { api, can } = useSession();
  const [units, setUnits] = useState<UomUsageRow[] | null>(null);
  const [sheet, setSheet] = useState<SheetState>(null);
  const [f, setF] = useState({ nameBn: '', nameEn: '', whole: 'yes' as 'yes' | 'no' });
  const [err, setErr] = useState<string | null>(null);
  const [sheetErr, setSheetErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => { listUoms(api).then(setUnits).catch((e) => setErr(localErr(e))); }, [api, localErr]);
  useFocusEffect(load);
  if (!can('settings.manage')) return <NoAccess />;

  const sorted = [...(units ?? [])].sort((a, b) => unitName(a).localeCompare(unitName(b), lang));

  function open(s: NonNullable<SheetState>) {
    setSheetErr(null);
    setF(s.mode === 'edit'
      ? { nameBn: s.unit.name_bn, nameEn: s.unit.name_en, whole: s.unit.must_be_whole ? 'yes' : 'no' }
      : { nameBn: '', nameEn: '', whole: 'yes' });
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

  const input = () => ({ nameBn: f.nameBn, nameEn: f.nameEn, mustBeWhole: f.whole === 'yes' });

  return (
    <Screen footer={<Button label={t('unit.new')} icon="add" size="lg" onPress={() => open({ mode: 'add' })} />}>
      <Notice text={err} />
      {sorted.length ? (
        <Group title={t('unit.title')}>
          {sorted.map((u, i) => (
            <Row key={u.code} title={unitName(u)}
              subtitle={[lang === 'bn' ? u.name_en : u.name_bn, t('cat.items', { n: digits(u.product_count) })].join('   ')}
              left={<IconTile icon="resize-outline" size={34} />}
              right={u.must_be_whole ? <Pill label={t('unit.wholePill')} tone={color.inkSoft} /> : undefined}
              last={i === sorted.length - 1} onPress={() => open({ mode: 'edit', unit: u })} />
          ))}
        </Group>
      ) : null}

      <Sheet visible={sheet !== null} onClose={() => setSheet(null)} title={sheet?.mode === 'edit' ? t('unit.edit') : t('unit.new')}>
        <Notice text={sheetErr} />
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Field style={{ flex: 1 }} label={t('unit.nameBn')} value={f.nameBn} onChangeText={(v) => setF({ ...f, nameBn: v })}
            placeholder="গজ" autoFocus />
          <Field style={{ flex: 1 }} label={t('unit.nameEn')} value={f.nameEn} onChangeText={(v) => setF({ ...f, nameEn: v })}
            placeholder="Yard" />
        </View>
        <T v="caption" c={color.muted} style={{ marginTop: -6, marginBottom: space.md }}>{t('unit.nameHint')}</T>
        <T v="label" c={color.inkSoft} style={{ marginBottom: 6 }}>{t('unit.counted')}</T>
        <Segmented value={f.whole} onChange={(v) => setF({ ...f, whole: v })} options={[
          { value: 'yes', label: t('unit.whole') }, { value: 'no', label: t('unit.fraction') },
        ]} />
        <T v="caption" c={color.muted} style={{ marginTop: -6, marginBottom: space.md }}>{t('unit.wholeHint')}</T>
        <Button label={sheet?.mode === 'edit' ? t('common.save') : t('common.add')} icon="checkmark" busy={busy}
          disabled={!f.nameBn.trim() && !f.nameEn.trim()}
          onPress={() => {
            if (sheet?.mode === 'edit') void sheetAction(() => updateUom(api, sheet.unit.code, input()), t('unit.saved'));
            else void sheetAction(() => createUom(api, input()), t('unit.added'));
          }} />
        {sheet?.mode === 'edit' ? (
          <View style={{ marginTop: space.md }}>
            <Button label={t('unit.delete')} icon="trash-outline" kind="secondary" disabled={busy}
              onPress={() => void sheetAction(() => deleteUom(api, sheet.unit.code), t('unit.deleted'))} />
            <T v="caption" c={color.muted} style={{ marginTop: 6, textAlign: 'center' }}>{t('unit.deleteHint')}</T>
          </View>
        ) : null}
      </Sheet>
    </Screen>
  );
}
