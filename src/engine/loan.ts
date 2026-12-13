import { round2 } from "./money";

/**
 * Loan repayment formulas (deterministic, documented in docs/FORMULAS.md).
 *
 * FLAT RATE (common for Malaysian personal loans / hire purchase):
 *   total interest = P × r × (n / 12)
 *   instalment     = (P + total interest) / n
 *
 * REDUCING BALANCE (annuity):
 *   i = r / 12
 *   instalment = P × i / (1 − (1 + i)^−n)      (i = 0  →  P / n)
 *
 * where P = principal (RM), r = annual rate as a decimal, n = tenure in months.
 * Instalments are rounded to the sen. In schedules, the final instalment absorbs rounding.
 */

export type RateMethod = "flat" | "reducing";

export interface LoanInput {
  principal: number;
  annualRatePct: number;
  tenureMonths: number;
  method: RateMethod;
}

export interface ScheduleRow {
  month: number;
  payment: number;
  interest: number;
  principal: number;
  balance: number;
}

export interface LoanSummary {
  input: LoanInput;
  instalment: number;
  totalRepayment: number;
  totalInterest: number;
  /** For flat-rate loans: the equivalent reducing-balance (effective) annual rate. Equals the stated rate for reducing loans. */
  effectiveAnnualRatePct: number;
}

export function validateLoan(l: Partial<LoanInput>): string[] {
  const e: string[] = [];
  if (l.principal === undefined || l.principal === null || !Number.isFinite(l.principal) || l.principal <= 0)
    e.push("Loan amount must be greater than 0");
  if (l.annualRatePct === undefined || l.annualRatePct === null || !Number.isFinite(l.annualRatePct) || l.annualRatePct < 0 || l.annualRatePct > 100)
    e.push("Rate must be between 0% and 100%");
  if (l.tenureMonths === undefined || l.tenureMonths === null || !Number.isInteger(l.tenureMonths) || l.tenureMonths < 1 || l.tenureMonths > 480)
    e.push("Tenure must be a whole number of months between 1 and 480");
  if (l.method !== "flat" && l.method !== "reducing") e.push("Rate method must be flat or reducing");
  return e;
}

function assertValid(l: LoanInput) {
  const e = validateLoan(l);
  if (e.length) throw new Error(e.join("; "));
}

/** Unrounded monthly instalment. */
export function rawInstalment(l: LoanInput): number {
  assertValid(l);
  const { principal: P, annualRatePct, tenureMonths: n, method } = l;
  const r = annualRatePct / 100;
  if (method === "flat") return (P + P * r * (n / 12)) / n;
  const i = r / 12;
  if (i === 0) return P / n;
  return (P * i) / (1 - Math.pow(1 + i, -n));
}

export function monthlyInstalment(l: LoanInput): number {
  return round2(rawInstalment(l));
}

/** Largest principal whose instalment does not exceed `instalment` (inverse of the formulas above). */
export function principalFromInstalment(instalment: number, annualRatePct: number, tenureMonths: number, method: RateMethod): number {
  if (!(instalment > 0)) return 0;
  const r = annualRatePct / 100;
  const n = tenureMonths;
  let p: number;
  if (method === "flat") p = (instalment * n) / (1 + r * (n / 12));
  else {
    const i = r / 12;
    p = i === 0 ? instalment * n : (instalment * (1 - Math.pow(1 + i, -n))) / i;
  }
  // Round DOWN to the sen so the resulting instalment never exceeds the limit.
  return Math.floor(p * 100 + 1e-6) / 100;
}

/**
 * Equivalent effective (reducing-balance) annual rate for a flat-rate loan, found by bisection:
 * the monthly rate i at which a reducing-balance loan has the same instalment as the flat loan.
 */
export function flatToEffectiveRatePct(flatRatePct: number, tenureMonths: number): number {
  const target = (1 + (flatRatePct / 100) * (tenureMonths / 12)) / tenureMonths; // flat instalment per RM1
  if (flatRatePct === 0) return 0;
  let lo = 0, hi = 1; // monthly rate bounds (0% – 100% per month)
  for (let k = 0; k < 200; k++) {
    const mid = (lo + hi) / 2;
    const pay = mid / (1 - Math.pow(1 + mid, -tenureMonths));
    if (pay > target) hi = mid;
    else lo = mid;
  }
  return round2(((lo + hi) / 2) * 12 * 100);
}

export function amortisationSchedule(l: LoanInput): ScheduleRow[] {
  assertValid(l);
  const n = l.tenureMonths;
  const pay = monthlyInstalment(l);
  const rows: ScheduleRow[] = [];
  let balance = l.principal;

  if (l.method === "reducing") {
    const i = l.annualRatePct / 100 / 12;
    for (let m = 1; m <= n; m++) {
      const interest = round2(balance * i);
      let principal = round2(pay - interest);
      let payment = pay;
      if (m === n || principal > balance) {
        principal = round2(balance);
        payment = round2(principal + interest);
      }
      balance = round2(balance - principal);
      rows.push({ month: m, payment, interest, principal, balance });
      if (balance <= 0) break;
    }
    return rows;
  }

  // Flat rate: interest is fixed upfront and spread evenly (straight-line). The final month absorbs rounding.
  // Note: banks usually use the Rule of 78 for early-settlement rebates; that affects settlement only, not the instalment.
  const totalInterest = round2(l.principal * (l.annualRatePct / 100) * (n / 12));
  const interestPm = round2(totalInterest / n);
  let interestLeft = totalInterest;
  for (let m = 1; m <= n; m++) {
    const last = m === n;
    const interest = last ? round2(interestLeft) : interestPm;
    const principal = last ? round2(balance) : round2(pay - interestPm);
    interestLeft = round2(interestLeft - interest);
    balance = round2(balance - principal);
    rows.push({ month: m, payment: round2(interest + principal), interest, principal, balance });
  }
  return rows;
}

export function loanSummary(l: LoanInput): LoanSummary {
  const schedule = amortisationSchedule(l);
  const totalRepayment = round2(schedule.reduce((s, r) => s + r.payment, 0));
  return {
    input: l,
    instalment: monthlyInstalment(l),
    totalRepayment,
    totalInterest: round2(totalRepayment - l.principal),
    effectiveAnnualRatePct: l.method === "flat" ? flatToEffectiveRatePct(l.annualRatePct, l.tenureMonths) : round2(l.annualRatePct),
  };
}
