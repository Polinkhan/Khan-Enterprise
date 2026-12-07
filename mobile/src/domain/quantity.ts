// Quantities are stored as integer milli-units of the item's BASE unit (1 pcs = 1000).
// Each alternate unit has a factor_to_base (e.g. 1 dozen = 12 pcs, 1 bundle of 20ft pipe = 10 lengths).
// Every transaction line keeps the factor it used, so editing a factor never rewrites history.

export const QTY_SCALE = 1000;

export function toBaseMilli(qtyInUnit: number, factorToBase: number): number {
  return Math.round(qtyInUnit * factorToBase * QTY_SCALE);
}

export function fromBaseMilli(baseMilli: number, factorToBase = 1): number {
  return Math.round((baseMilli / QTY_SCALE / factorToBase) * 1000) / 1000;
}

/** Display a quantity, trimming trailing zeros: 12, 12.5, 0.125 */
export function formatQty(n: number): string {
  return String(Math.round(n * 1000) / 1000);
}

export function isWhole(n: number): boolean {
  return Math.abs(n - Math.round(n)) < 1e-9;
}

/**
 * Moving-average cost after a purchase receipt.
 * Costs are poisha per BASE unit; quantities in base milli-units.
 * If current stock is <= 0 the new average is simply the incoming cost.
 */
export function movingAverage(
  currentQtyMilli: number,
  currentAvgCost: number,
  incomingQtyMilli: number,
  incomingUnitCost: number,
): number {
  if (incomingQtyMilli <= 0) return currentAvgCost;
  if (currentQtyMilli <= 0) return incomingUnitCost;
  const total = currentQtyMilli * currentAvgCost + incomingQtyMilli * incomingUnitCost;
  return Math.round(total / (currentQtyMilli + incomingQtyMilli));
}
