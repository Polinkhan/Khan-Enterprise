import { useState } from 'react';
import { Switch, View } from 'react-native';
import { router } from 'expo-router';
import { useSession } from '@/auth/session';
import { createParty } from '@/api/shop';
import type { PartyKind } from '@/db/repo';
import { parseTaka } from '@/domain/money';
import { useI18n } from '@/i18n';
import { Button, Field, Group, NoAccess, Notice, Screen, Segmented, T, color, space, st, useToast } from '@/ui/kit';
import { Select } from '@/ui/Select';

export default function NewCustomer() {
  const toast = useToast();
  const { t, err: localErr } = useI18n();
  const { api, can } = useSession();
  const [kind, setKind] = useState<PartyKind>('customer');
  const [f, setF] = useState({ name: '', phone: '', address: '', note: '', openingDue: '', creditLimit: '' });
  const [dueSide, setDueSide] = useState<'owes' | 'advance'>('owes');
  const [consent, setConsent] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (v: string) => setF({ ...f, [k]: v });
  if (!can('customer.create')) return <NoAccess />;

  async function save() {
    setErr(null);
    if (!f.name.trim()) return setErr(t('newCust.errName'));
    const phone = f.phone.replace(/\D/g, '');
    if (phone && !/^(?:88)?01[3-9]\d{8}$/.test(phone)) return setErr(t('newCust.errPhone'));
    const opening = parseTaka(f.openingDue || '0');
    const limit = f.creditLimit ? parseTaka(f.creditLimit) : null;
    if (opening == null || (f.creditLimit && limit == null)) return setErr(t('newCust.errAmount'));
    setBusy(true);
    try {
      const id = await createParty(api, {
        kind, name: f.name, phone: phone.replace(/^88/, ''), address: f.address, note: f.note, creditLimit: limit,
        smsConsent: consent, openingDue: dueSide === 'owes' ? opening : -opening,
      });
      toast(t('newCust.toast', { name: f.name.trim() }));
      router.replace({ pathname: '/customers/[id]', params: { id } });
    } catch (e) {
      setErr(localErr(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen footer={<Button label={t('newCust.save')} icon="checkmark" size="lg" onPress={save} busy={busy} />}>
      <Notice text={err} />
      <Select label={t('select.kind')} value={kind} onChange={setKind} options={[
        { value: 'customer', label: t('kind.customer'), icon: 'person-outline' },
        { value: 'mistri', label: t('newCust.mistri'), icon: 'hammer-outline' },
        { value: 'supplier', label: t('kind.supplier'), icon: 'business-outline' },
        { value: 'both', label: t('newCust.both') },
      ]} />
      <Group title={t('newCust.details')}>
        <View style={{ padding: space.lg, paddingBottom: 4 }}>
          <Field label={t('common.name')} value={f.name} onChangeText={set('name')} icon="person-outline" autoFocus />
          <Field label={t('common.mobile')} value={f.phone} onChangeText={set('phone')} keyboardType="phone-pad" placeholder="01XXXXXXXXX" icon="call-outline" />
          <Field label={t('newCust.addressSite')} value={f.address} onChangeText={set('address')} icon="location-outline" />
          <Field label={t('common.note')} value={f.note} onChangeText={set('note')} />
        </View>
      </Group>

      <Group title={t('newCust.opening')}>
        <View style={{ padding: space.lg, paddingBottom: 4 }}>
          <Segmented value={dueSide} onChange={setDueSide} tone={dueSide === 'owes' ? color.khata : color.ledger} options={[
            { value: 'owes', label: t('newCust.owes') }, { value: 'advance', label: t('newCust.advance') },
          ]} />
          <Field label={t('common.amount')} value={f.openingDue} onChangeText={set('openingDue')} keyboardType="decimal-pad" placeholder="0" suffix="৳" />
          {can('sale.credit_over_limit') ? (
            <Field label={t('newCust.limit')} value={f.creditLimit} onChangeText={set('creditLimit')} keyboardType="decimal-pad"
              suffix="৳" hint={t('newCust.limitHint')} />
          ) : null}
        </View>
      </Group>

      <Group>
        <View style={[st.rowItem, { alignItems: 'flex-start' }]}>
          <View style={{ flex: 1 }}>
            <T v="bodyStrong">{t('newCust.smsTitle')}</T>
            <T v="caption" c={color.muted}>{t('newCust.smsBody')}</T>
          </View>
          <Switch value={consent} onValueChange={setConsent} trackColor={{ true: color.cobalt, false: color.lineStrong }} thumbColor="#fff" />
        </View>
      </Group>
    </Screen>
  );
}
