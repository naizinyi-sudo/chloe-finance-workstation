import { describe, expect, it } from "vitest";
import { round2 } from "@/engine/money";
import {
  amortisationSchedule,
  flatToEffectiveRatePct,
  loanSummary,
  monthlyInstalment,
  principalFromInstalment,
  rawInstalment,
  validateLoan,
} from "@/engine/loan";

describe("round2 (sen rounding)", () => {
  it("rounds half away from zero, including float edge cases", () => {
    expect(round2(1.005)).toBe(1.01);
    expect(round2(1104.1666667)).toBe(1104.17);
    expect(round2(2.344)).toBe(2.34);
    expect(round2(-2.345)).toBe(-2.35);
    expect(round2(0)).toBe(0);
  });
});

describe("flat-rate loans", () => {
  // Hand check: interest = 50,000 × 6.5% × 5 yrs = 16,250; total 66,250; ÷ 60 = 1,104.1667 → RM 1,104.17
  const loan = { principal: 50000, annualRatePct: 6.5, tenureMonths: 60, method: "flat" as const };

  it("instalment = (P + P×r×n/12) / n", () => {
    expect(rawInstalment(loan)).toBeCloseTo(1104.16667, 4);
    expect(monthlyInstalment(loan)).toBe(1104.17);
  });

  it("total interest and repayment are exact; schedule ends at zero", () => {
    const s = loanSummary(loan);
    expect(s.totalInterest).toBe(16250);
    expect(s.totalRepayment).toBe(66250);
    const sched = amortisationSchedule(loan);
    expect(sched).toHaveLength(60);
    expect(sched[0].payment).toBe(1104.17);
    expect(sched[59].balance).toBe(0);
    expect(round2(sched.reduce((a, r) => a + r.principal, 0))).toBe(50000);
  });

  it("effective (reducing-balance) rate reproduces the flat instalment", () => {
    const eff = flatToEffectiveRatePct(6.5, 60);
    expect(eff).toBeGreaterThan(11.5);
    expect(eff).toBeLessThan(12.5);
    const asReducing = rawInstalment({ ...loan, method: "reducing", annualRatePct: eff });
    expect(Math.abs(asReducing - 1104.17)).toBeLessThan(0.05);
  });

  it("inverse: max principal for RM 1,885/month at 6.5% flat, 60 months", () => {
    // P = 1,885 × 60 / (1 + 0.065 × 5) = 113,100 / 1.325 = 85,358.49 (rounded down)
    const p = principalFromInstalment(1885, 6.5, 60, "flat");
    expect(p).toBe(85358.49);
    expect(monthlyInstalment({ ...loan, principal: p })).toBeLessThanOrEqual(1885);
  });
});

describe("reducing-balance loans", () => {
  // Textbook value: RM 100,000 at 6% p.a. over 12 months = RM 8,606.64/month
  const loan = { principal: 100000, annualRatePct: 6, tenureMonths: 12, method: "reducing" as const };

  it("instalment = P×i / (1 − (1+i)^−n)", () => {
    expect(monthlyInstalment(loan)).toBe(8606.64);
  });

  it("schedule: interest on reducing balance, ends at zero, principal sums to P", () => {
    const sched = amortisationSchedule(loan);
    expect(sched).toHaveLength(12);
    expect(sched[0].interest).toBe(500); // 100,000 × 0.5%
    expect(sched[0].principal).toBe(8106.64);
    expect(sched[11].balance).toBe(0);
    expect(round2(sched.reduce((a, r) => a + r.principal, 0))).toBe(100000);
    const s = loanSummary(loan);
    expect(Math.abs(s.totalRepayment - 8606.64 * 12)).toBeLessThan(0.1);
    expect(s.effectiveAnnualRatePct).toBe(6);
  });

  it("0% rate divides evenly", () => {
    expect(monthlyInstalment({ principal: 12000, annualRatePct: 0, tenureMonths: 12, method: "reducing" })).toBe(1000);
  });

  it("inverse round-trips", () => {
    const p = principalFromInstalment(8606.64, 6, 12, "reducing");
    expect(Math.abs(p - 100000)).toBeLessThan(0.05);
  });

  it("long SME tenure: RM 800,000 at 7.25%, 84 months", () => {
    const l = { principal: 800000, annualRatePct: 7.25, tenureMonths: 84, method: "reducing" as const };
    const i = 0.0725 / 12;
    const expected = round2((800000 * i) / (1 - Math.pow(1 + i, -84)));
    expect(monthlyInstalment(l)).toBe(expected);
    expect(expected).toBeGreaterThan(12000);
    expect(expected).toBeLessThan(12300);
    expect(amortisationSchedule(l).at(-1)!.balance).toBe(0);
  });
});

describe("validation (never guesses)", () => {
  it("rejects missing or invalid inputs", () => {
    expect(validateLoan({ principal: 0, annualRatePct: 5, tenureMonths: 12, method: "flat" })).toHaveLength(1);
    expect(validateLoan({ principal: 1000, annualRatePct: -1, tenureMonths: 12.5, method: "flat" })).toHaveLength(2);
    expect(validateLoan({})).toHaveLength(4);
    expect(() => monthlyInstalment({ principal: 1000, annualRatePct: 5, tenureMonths: 0, method: "flat" })).toThrow();
  });
});
