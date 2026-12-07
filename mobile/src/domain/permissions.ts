// Role-based access control. Deny by default: a permission not listed for a role is not allowed.
// MVP ships Owner, Manager, Salesman (masterplan §5). The other roles exist as templates.

export const ROLES = ['owner', 'manager', 'salesman', 'cashier', 'storekeeper', 'delivery'] as const;
export type Role = (typeof ROLES)[number];
export const MVP_ROLES: readonly Role[] = ['owner', 'manager', 'salesman'];

export const PERMISSIONS = [
  'sale.create',
  'sale.void',
  'sale.return',
  'sale.below_min_price',
  'sale.credit_over_limit',
  'payment.receive',
  'payment.supplier',
  'expense.create',
  'cost.view', // purchase cost, margin, profit
  'purchase.create',
  'stock.adjust',
  'product.edit',
  'product.edit_price',
  'party.view_all_dues',
  'customer.create',
  'customer.edit',
  'report.view',
  'user.manage',
  'settings.manage',
  'audit.view',
] as const;
export type Permission = (typeof PERMISSIONS)[number];

const ALL = new Set<Permission>(PERMISSIONS);

const MATRIX: Record<Role, ReadonlySet<Permission>> = {
  owner: ALL,
  manager: new Set<Permission>([
    'sale.create', 'sale.void', 'sale.return', 'payment.receive', 'purchase.create',
    'product.edit', 'product.edit_price', 'party.view_all_dues', 'customer.create',
    'customer.edit', 'report.view', 'cost.view',
  ]),
  salesman: new Set<Permission>(['sale.create', 'customer.create']),
  cashier: new Set<Permission>([
    'sale.create', 'sale.return', 'payment.receive', 'payment.supplier', 'expense.create',
    'party.view_all_dues', 'customer.create',
  ]),
  storekeeper: new Set<Permission>(['purchase.create', 'product.edit']),
  delivery: new Set<Permission>([]),
};

/** Max discount a role may give without manager-PIN approval, as basis points (100 = 1%). */
export const MAX_DISCOUNT_BP: Record<Role, number> = {
  owner: 10_000,
  manager: 1_000,
  salesman: 300,
  cashier: 300,
  storekeeper: 0,
  delivery: 0,
};

export function can(role: Role, permission: Permission): boolean {
  return MATRIX[role]?.has(permission) ?? false;
}

export function canGiveDiscount(role: Role, discountPoisha: number, grossPoisha: number): boolean {
  if (discountPoisha <= 0) return true;
  if (grossPoisha <= 0) return false;
  return discountPoisha * 10_000 <= grossPoisha * MAX_DISCOUNT_BP[role];
}

export const ROLE_LABEL: Record<Role, { bn: string; en: string }> = {
  owner: { bn: 'মালিক', en: 'Owner' },
  manager: { bn: 'ম্যানেজার', en: 'Manager' },
  salesman: { bn: 'বিক্রয়কর্মী', en: 'Salesman' },
  cashier: { bn: 'ক্যাশিয়ার', en: 'Cashier' },
  storekeeper: { bn: 'স্টোরকিপার', en: 'Storekeeper' },
  delivery: { bn: 'ডেলিভারি', en: 'Delivery' },
};
