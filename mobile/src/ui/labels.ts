import type { PartyKind } from '@/db/repo';

export const KIND_LABEL: Record<PartyKind, string> = {
  customer: 'কাস্টমার', supplier: 'সাপ্লায়ার', both: 'কাস্টমার+সাপ্লায়ার', mistri: 'মিস্ত্রি',
};
