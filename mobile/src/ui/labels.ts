import type { PartyKind, PayMethod } from '@/db/repo';
import type { StringKey } from '@/i18n';

export const KIND_KEY: Record<PartyKind, StringKey> = {
  customer: 'kind.customer', supplier: 'kind.supplier', both: 'kind.both', mistri: 'kind.mistri',
};

export const METHOD_KEY: Record<PayMethod, StringKey> = {
  cash: 'method.cash', bkash: 'method.bkash', nagad: 'method.nagad', rocket: 'method.rocket', upay: 'method.upay',
  bank: 'method.bank', card: 'method.card', cheque: 'method.cheque',
};

export const methodKey = (m: string): StringKey => METHOD_KEY[m as PayMethod] ?? 'method.cash';
