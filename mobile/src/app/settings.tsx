import { useState } from 'react';
import { View } from 'react-native';
import { useSession } from '@/auth/session';
import { updateShop } from '@/api/shop';
import { LANG_NAMES, translate, useI18n, type Lang } from '@/i18n';
import type { Paper } from '@/print/memo';
import { Button, Field, Group, NoAccess, Notice, Screen, Segmented, T, color, space, useToast } from '@/ui/kit';

export default function Settings() {
  const toast = useToast();
  const { t, lang, err: localErr } = useI18n();
  const { api, shop, can, reloadShop, setLang } = useSession();
  const [f, setF] = useState({
    shopNameBn: shop?.nameBn ?? '', shopNameEn: shop?.nameEn ?? '', shopAddress: shop?.address ?? '',
    shopPhone: shop?.phone ?? '', memoFooter: shop?.memoFooter ?? '', memoExtra: shop?.memoExtra ?? '',
  });
  const [paper, setPaper] = useState<Paper>(shop?.memoPaper ?? '80mm');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!can('settings.manage')) return <NoAccess />;
  const set = (k: keyof typeof f) => (v: string) => setF({ ...f, [k]: v });

  // Language applies immediately, so the owner sees the change at once.
  async function changeLang(l: Lang) {
    if (l === lang) return;
    try {
      await setLang(l);
      toast(translate(l, 'settings.langChanged'));
    } catch (e) {
      setErr(localErr(e));
    }
  }

  async function save() {
    setErr(null);
    if (!f.shopNameBn.trim() && !f.shopNameEn.trim()) return setErr(t('setup.errShopName'));
    setBusy(true);
    try {
      await updateShop(api, {
        nameBn: f.shopNameBn, nameEn: f.shopNameEn, address: f.shopAddress, phone: f.shopPhone,
        memoFooter: f.memoFooter, memoExtra: f.memoExtra, memoPaper: paper,
      });
      await reloadShop();
      toast(t('settings.saved'));
    } catch (e) {
      setErr(localErr(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen footer={<Button label={t('common.save')} icon="checkmark" size="lg" onPress={save} busy={busy} />}>
      <Notice text={err} />
      <Group title={t('settings.language')}>
        <View style={{ padding: space.lg, paddingBottom: 4 }}>
          <Segmented value={lang} onChange={changeLang}
            options={(['en', 'bn'] as Lang[]).map((l) => ({ value: l, label: LANG_NAMES[l] }))} />
          <T v="caption" c={color.muted} style={{ marginTop: -4, marginBottom: space.md }}>{t('settings.languageHint')}</T>
        </View>
      </Group>
      <Group title={t('settings.header')}>
        <View style={{ padding: space.lg, paddingBottom: 4 }}>
          <Field label={t('setup.shopNameBn')} value={f.shopNameBn} onChangeText={set('shopNameBn')} />
          <Field label={t('setup.shopNameEn')} value={f.shopNameEn} onChangeText={set('shopNameEn')} />
          <Field label={t('common.address')} value={f.shopAddress} onChangeText={set('shopAddress')} multiline />
          <Field label={t('common.mobile')} value={f.shopPhone} onChangeText={set('shopPhone')} keyboardType="phone-pad" icon="call-outline" />
          <Field label={t('settings.extra')} value={f.memoExtra} onChangeText={set('memoExtra')} placeholder={t('settings.extraPh')} />
        </View>
      </Group>
      <Group title={t('settings.footer')}>
        <View style={{ padding: space.lg, paddingBottom: 4 }}>
          <Field label={t('settings.footerLabel')} value={f.memoFooter} onChangeText={set('memoFooter')} multiline />
        </View>
      </Group>
      <Group title={t('settings.paper')}>
        <View style={{ padding: space.lg, paddingBottom: 4 }}>
          <Segmented value={paper} onChange={setPaper} options={[
            { value: '58mm', label: t('view.mm58'), icon: 'receipt-outline' },
            { value: '80mm', label: t('view.mm80'), icon: 'receipt-outline' },
            { value: 'a5', label: 'A5', icon: 'document-outline' },
          ]} />
        </View>
      </Group>
      <T v="caption" c={color.muted} style={{ paddingHorizontal: 4 }}>{t('settings.audit')}</T>
    </Screen>
  );
}
