/**
 * Round to 2 decimals (sen), half away from zero.
 * The tiny relative nudge fixes binary floating-point cases such as 1.005 -> 1.01.
 */
export function round2(x: number): number {
  if (!Number.isFinite(x)) return x;
  const sign = x < 0 ? -1 : 1;
  return (sign * Math.round(Math.abs(x) * 100 * (1 + 1e-12))) / 100;
}

/** Ratio as a percentage, rounded to 2 decimals. Returns null when the denominator is 0 or missing. */
export function pct(numerator: number, denominator: number | null): number | null {
  if (denominator === null || denominator <= 0) return null;
  return round2((numerator / denominator) * 100);
}

export const ENGINE_VERSION = "1.0.0";
