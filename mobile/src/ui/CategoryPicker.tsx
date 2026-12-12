// Picks one category from the shop's list, as a searchable select. Kinds inside a main category are
// listed under it ("স্যানিটারি" → "পাইপ") and the closed box shows both ("স্যানিটারি › পাইপ").
// `value` is the picked category's id ('' for none / all).
import type { CategoryRow } from '@/db/repo';
import { useI18n } from '@/i18n';
import { Select, type SelectOption } from './Select';

export function CategoryPicker({ categories, value, onChange, allLabel, label, onAdd }: {
  categories: CategoryRow[]; value: string; onChange: (id: string) => void; allLabel?: string; label?: string; onAdd?: () => void;
}) {
  const { t } = useI18n();
  const options: SelectOption<string>[] = allLabel ? [{ value: '', label: allLabel, icon: 'albums-outline' }] : [];
  for (const top of categories.filter((c) => !c.parent_id)) {
    options.push({ value: top.id, label: top.name, icon: 'folder-open-outline' });
    for (const kid of categories.filter((c) => c.parent_id === top.id)) {
      options.push({ value: kid.id, label: kid.name, subtitle: top.name, display: `${top.name} › ${kid.name}`, indent: true });
    }
  }
  return <Select label={label} title={label ?? t('cat.title')} value={value} options={options} onChange={onChange}
    placeholder={t('cat.errPick')} addLabel={t('cat.add')} onAdd={onAdd} />;
}
