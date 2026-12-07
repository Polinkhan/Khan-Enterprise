// Pure memo arithmetic. All money in poisha (integers).

export interface CartLineCalc {
  qty: number;          // in the line's unit
  unitPrice: number;    // poisha per that unit
  lineDiscount: number; // poisha
}

export interface LineResult {
  gross: number;        // qty * unitPrice
  net: number;          // gross - lineDiscount
  memoShare: number;    // this line's part of the memo-level discount
  total: number;        // net - memoShare
}

export interface MemoTotals {
  lines: LineResult[];
  grossTotal: number;     // before any discount
  subtotal: number;       // after line discounts, before memo discount
  memoDiscount: number;
  totalDiscount: number;  // line + memo
  grandTotal: number;
}

/**
 * Spreads the memo discount across lines in proportion to each line's net amount, so returns
 * and per-line profit stay correct. Rounding leftovers go to the largest line.
 */
export function computeMemo(lines: CartLineCalc[], memoDiscount: number): MemoTotals {
  const base = lines.map((l) => {
    const gross = Math.round(l.qty * l.unitPrice);
    return { gross, net: gross - l.lineDiscount };
  });
  const grossTotal = base.reduce((a, l) => a + l.gross, 0);
  const subtotal = base.reduce((a, l) => a + l.net, 0);
  const md = Math.max(0, Math.min(memoDiscount, subtotal));
  const shares = base.map((l) => (subtotal > 0 ? Math.floor((md * l.net) / subtotal) : 0));
  const leftover = md - shares.reduce((a, b) => a + b, 0);
  if (leftover > 0 && base.length) {
    let big = 0;
    base.forEach((l, i) => { if (l.net > base[big].net) big = i; });
    shares[big] += leftover;
  }
  const out = base.map((l, i) => ({ gross: l.gross, net: l.net, memoShare: shares[i], total: l.net - shares[i] }));
  const lineDisc = lines.reduce((a, l) => a + l.lineDiscount, 0);
  return {
    lines: out,
    grossTotal,
    subtotal,
    memoDiscount: md,
    totalDiscount: lineDisc + md,
    grandTotal: subtotal - md,
  };
}

/** Effective price per BASE unit after all discounts (poisha), for the minimum-price check. */
export function effectiveBasePrice(lineTotal: number, qtyBaseMilli: number): number {
  if (qtyBaseMilli <= 0) return 0;
  return Math.floor((lineTotal * 1000) / qtyBaseMilli);
}
