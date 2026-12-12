// Every shop read and write goes to the server. The server checks the role on each call and
// trims what the role may not see (cost, profit, other staff's customers and memos).
import type {
  BrandRow, CategoryRow, LedgerRow, MovementType, PartyKind, PartyListRow, ProductDetail, ProductListRow, UomUsageRow, UserRow,
} from '@/db/repo';
import { NeedsApproval, type getSale as localGetSale, type SaleListRow, type SaleInput } from '@/db/sales';
import type { Role } from '@/domain/permissions';
import { ApiError, qs, type Method } from './http';

/** Bound to the signed-in session (see useSession().api). */
export interface Api { request<T>(method: Method, path: string, body?: unknown): Promise<T> }

export interface ShopInfo {
  nameBn: string; nameEn: string; address: string; phone: string;
  memoFooter: string; memoExtra: string; memoPaper: 'a5' | '80mm' | '58mm'; lang: 'en' | 'bn';
}

export interface Dashboard { duesTotal: number; duesCount: number; collectedToday: number; lowStockCount: number; stockValue: number }
export interface SalesSummary { count: number; total: number; due: number; profit: number; byMethod: { method: string; total: number }[] }
export interface ProductUnit { uom_code: string; name_bn: string; name_en: string; factor_to_base: number; price: number; must_be_whole: number }

// ---- shop
export const getShop = (api: Api) => api.request<ShopInfo>('GET', '/shop');
export const updateShop = (api: Api, patch: Partial<ShopInfo>) => api.request<ShopInfo>('PATCH', '/shop', patch);
export const dashboardSummary = (api: Api, date: string) => api.request<Dashboard>('GET', `/dashboard${qs({ date })}`);
export const listUoms = (api: Api) => api.request<UomUsageRow[]>('GET', '/uoms');
export interface UomInput { nameBn: string; nameEn: string; mustBeWhole: boolean }
export const createUom = (api: Api, u: UomInput) => api.request<{ code: string }>('POST', '/uoms', u).then((r) => r.code);
export const updateUom = (api: Api, code: string, u: UomInput) => api.request('PATCH', `/uoms/${code}`, u);
export const deleteUom = (api: Api, code: string) => api.request('DELETE', `/uoms/${code}`);

// ---- brands (owner sets them up; everyone picks from them)
export const listBrands = (api: Api) => api.request<BrandRow[]>('GET', '/brands');
export const createBrand = (api: Api, name: string) => api.request<{ id: string }>('POST', '/brands', { name }).then((r) => r.id);
export const renameBrand = (api: Api, id: string, name: string) => api.request('PATCH', `/brands/${id}`, { name });
export const deleteBrand = (api: Api, id: string) => api.request('DELETE', `/brands/${id}`);

// ---- products & stock
export const listProducts = (api: Api, search = '', lowOnly = false, category?: string) =>
  api.request<ProductListRow[]>('GET', `/products${qs({ search, low: lowOnly, category })}`);
export const getProduct = (api: Api, id: string) => api.request<ProductDetail>('GET', `/products/${id}`);
/** The photo itself is loaded by <ProductPhoto>, with the session token. */
export const setProductPhoto = (api: Api, id: string, base64: string, mime = 'image/jpeg') =>
  api.request<{ photo_at: number }>('PUT', `/products/${id}/photo`, { mime, base64 });
export const removeProductPhoto = (api: Api, id: string) => api.request('DELETE', `/products/${id}/photo`);

// ---- categories (owner sets them up; everyone picks from them)
export const listCategories = (api: Api) => api.request<CategoryRow[]>('GET', '/categories');
export const createCategory = (api: Api, name: string, parentId?: string | null) =>
  api.request<{ id: string }>('POST', '/categories', { name, parentId: parentId ?? null }).then((r) => r.id);
export const renameCategory = (api: Api, id: string, name: string) => api.request('PATCH', `/categories/${id}`, { name });
export const deleteCategory = (api: Api, id: string) => api.request('DELETE', `/categories/${id}`);
export const productUnits = (api: Api, id: string) => api.request<ProductUnit[]>('GET', `/products/${id}/units`);
export const createProduct = (api: Api, input: Record<string, unknown>) =>
  api.request<{ id: string }>('POST', '/products', input).then((r) => r.id);
export const updateProductPrices = (api: Api, id: string, salePrice: number, minPrice: number) =>
  api.request('PATCH', `/products/${id}/prices`, { salePrice, minPrice });
export const postStockMovement = (api: Api, input: {
  productId: string; type: MovementType; qty: number; uom: string; unitCost?: number; reason?: string;
}) => api.request<{ id: string }>('POST', `/products/${input.productId}/stock`, input);

// ---- customers & ledger
export const listParties = (api: Api, o: { search?: string; kind?: PartyKind | 'all'; onlyDue?: boolean } = {}) =>
  api.request<PartyListRow[]>('GET', `/parties${qs({ search: o.search, kind: o.kind, due: o.onlyDue })}`);
export type PartyDetail = PartyListRow & { note: string | null; credit_limit: number | null; consent_sms_at: number | null };
export const getParty = (api: Api, id: string) => api.request<{ party: PartyDetail; ledger: LedgerRow[] }>('GET', `/parties/${id}`);
export const createParty = (api: Api, input: Record<string, unknown>) =>
  api.request<{ id: string }>('POST', '/parties', input).then((r) => r.id);
export const receivePayment = (api: Api, input: { partyId: string; amount: number; method: string; trxId?: string; note?: string }) =>
  api.request('POST', `/parties/${input.partyId}/payments`, input);
export const addDue = (api: Api, partyId: string, amount: number, note: string) =>
  api.request('POST', `/parties/${partyId}/dues`, { amount, note });
export const reverseLedgerEntry = (api: Api, entryId: string, reason: string) =>
  api.request('POST', `/ledger/${entryId}/reverse`, { reason });

// ---- memos
export const listSales = (api: Api, o: { date?: string; search?: string; mine?: boolean } = {}) =>
  api.request<SaleListRow[]>('GET', `/sales${qs({ date: o.date, search: o.search, mine: o.mine })}`);
export const salesSummary = (api: Api, date: string, mine = false) =>
  api.request<SalesSummary>('GET', `/sales/summary${qs({ date, mine })}`);
export type SaleFull = NonNullable<Awaited<ReturnType<typeof localGetSale>>>;
export const getSale = (api: Api, id: string) => api.request<SaleFull>('GET', `/sales/${id}`);
export const cancelSale = (api: Api, id: string, reason: string) => api.request('POST', `/sales/${id}/cancel`, { reason });

/** Posts a memo. A discount or price beyond the role's limit throws NeedsApproval. */
export async function postSale(api: Api, input: Omit<SaleInput, 'locationId'>): Promise<string> {
  try {
    return (await api.request<{ id: string }>('POST', '/sales', input)).id;
  } catch (e) {
    if (e instanceof ApiError && e.code === 'needs_approval') throw new NeedsApproval(e.message);
    throw e;
  }
}

// ---- staff (owner)
export const listUsers = (api: Api) => api.request<UserRow[]>('GET', '/users');
export const createUser = (api: Api, input: { name: string; phone: string; role: Role }) => api.request('POST', '/users', input);
export const resetUser = (api: Api, id: string) => api.request('POST', `/users/${id}/reset`, {});
export const setUserActive = (api: Api, id: string, active: boolean) => api.request('PATCH', `/users/${id}`, { active });
