/**
 * Invoice arithmetic, in integer cents only (no floating point).
 *
 * VAT is calculated and rounded per line, then summed, so each line's VAT is
 * an amount that can be printed next to it and the invoice adds up exactly.
 */

/** a / b rounded half up, exactly, for non-negative integers. */
export function divRound(a: number, b: number): number {
  return Math.floor((2 * a + b) / (2 * b));
}

/** hours_x100 is hours × 100, so 1.5 h at 60.00 → 150 × 6000 / 100 = 9000 cents. */
export const laborNetCents = (hoursX100: number, rateCents: number) => divRound(hoursX100 * rateCents, 100);

export const partNetCents = (qty: number, unitPriceCents: number) => qty * unitPriceCents;

/** vat_bp is basis points: 2000 = 20%. */
export const vatCents = (netCents: number, vatBp: number) => divRound(netCents * vatBp, 10_000);

export function totals(lines: { netCents: number; vatCents: number }[]) {
  const subtotalCents = lines.reduce((sum, l) => sum + l.netCents, 0);
  const vat = lines.reduce((sum, l) => sum + l.vatCents, 0);
  return { subtotalCents, vatCents: vat, totalCents: subtotalCents + vat };
}
