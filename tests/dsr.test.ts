import { describe, expect, it } from "vitest";
import { computeDsr, limitForIncome, type DsrRules } from "@/engine/dsr";

const DEFAULT: DsrRules = {
  name: "Default",
  income_basis: "net",
  thresholds: [
    { max_income: 3000, limit_pct: 60 },
    { max_income: null, limit_pct: 70 },
  ],
  credit_card_pct_of_balance: 5,
  variable_income_recognition_pct: 100,
  rental_income_recognition_pct: 100,
  business_income_recognition_pct: 100,
  include_new_instalment: true,
  min_disposable_income: null,
};

describe("DSR: synthetic Personal Loan sample ([SAMPLE] Tan Mei Ling)", () => {
  // Hand calculation (net basis):
  //   income      = 4,950 + 500 + 1,000                         = 6,450.00
  //   commitments = housing 1,450 + car 780 + card 8,000 × 5%   = 2,630.00  (personal loan 520 settled → excluded)
  //   new loan    = 50,000 @ 6.5% flat, 60 months               = 1,104.17
  //   DSR before  = 2,630 / 6,450                               = 40.78%
  //   DSR after   = 3,734.17 / 6,450                            = 57.89%   limit 70% → within
  //   max new instalment = 70% × 6,450 − 2,630                  = 1,885.00
  //   disposable  = 6,450 − 3,734.17                            = 2,715.83
  const r = computeDsr({
    rules: DEFAULT,
    newInstalment: 1104.17,
    incomes: [
      { income_type: "basic_salary", gross_monthly: 6000, net_monthly: 4950 },
      { income_type: "fixed_allowance", gross_monthly: 500, net_monthly: 500 },
      { income_type: "commission", gross_monthly: 1200, net_monthly: 1000 },
    ],
    commitments: [
      { commitment_type: "housing", monthly_instalment: 1450, outstanding_balance: 320000, to_be_settled: false },
      { commitment_type: "car", monthly_instalment: 780, outstanding_balance: 41000, to_be_settled: false },
      { commitment_type: "credit_card", monthly_instalment: null, outstanding_balance: 8000, to_be_settled: false },
      { commitment_type: "personal", monthly_instalment: 520, outstanding_balance: 9500, to_be_settled: true },
    ],
  });

  it("produces the hand-calculated figures", () => {
    expect(r.recognisedIncome).toBe(6450);
    expect(r.existingCommitments).toBe(2630);
    expect(r.settledCommitments).toBe(520);
    expect(r.totalCommitments).toBe(3734.17);
    expect(r.dsrBeforePct).toBe(40.78);
    expect(r.dsrAfterPct).toBe(57.89);
    expect(r.limitPct).toBe(70);
    expect(r.withinLimit).toBe(true);
    expect(r.maxNewInstalment).toBe(1885);
    expect(r.disposableIncome).toBe(2715.83);
    expect(r.complete).toBe(true);
    expect(r.flags.filter((f) => f.level === "error")).toHaveLength(0);
  });

  it("explains how each commitment was counted", () => {
    expect(r.commitmentLines.map((c) => c.method)).toEqual(["instalment", "instalment", "card_pct_of_balance", "settled_excluded"]);
    expect(r.commitmentLines[2].counted).toBe(400);
  });
});

describe("DSR tiers", () => {
  it("tier applies when income is strictly below max_income", () => {
    expect(limitForIncome(2999.99, DEFAULT.thresholds)).toBe(60);
    expect(limitForIncome(3000, DEFAULT.thresholds)).toBe(70);
    expect(limitForIncome(10000, DEFAULT.thresholds)).toBe(70);
    expect(limitForIncome(5000, [])).toBeNull();
  });

  it("variable income haircut can move the customer into a lower tier", () => {
    const r = computeDsr({
      rules: { ...DEFAULT, variable_income_recognition_pct: 50 },
      newInstalment: 500,
      incomes: [
        { income_type: "basic_salary", gross_monthly: 2300, net_monthly: 2000 },
        { income_type: "commission", gross_monthly: 1100, net_monthly: 1000 },
      ],
      commitments: [],
    });
    expect(r.recognisedIncome).toBe(2500); // 2,000 + 1,000 × 50%
    expect(r.limitPct).toBe(60);
    expect(r.dsrAfterPct).toBe(20);
    expect(r.flags.some((f) => f.code === "income_haircut")).toBe(true);
  });

  it("gross basis uses gross amounts", () => {
    const r = computeDsr({
      rules: { ...DEFAULT, income_basis: "gross" },
      newInstalment: 1000,
      incomes: [{ income_type: "basic_salary", gross_monthly: 5000, net_monthly: 4100 }],
      commitments: [],
    });
    expect(r.recognisedIncome).toBe(5000);
    expect(r.dsrAfterPct).toBe(20);
    expect(r.disposableIncome).toBe(3100); // disposable always on net: 4,100 − 1,000
  });
});

describe("DSR: missing or messy data is flagged, never guessed", () => {
  it("missing commitment instalment → error flag, excluded, incomplete", () => {
    const r = computeDsr({
      rules: DEFAULT,
      newInstalment: 800,
      incomes: [{ income_type: "basic_salary", gross_monthly: 6000, net_monthly: 5000 }],
      commitments: [{ commitment_type: "car", lender: "Bank X", monthly_instalment: null, outstanding_balance: 30000, to_be_settled: false }],
    });
    expect(r.existingCommitments).toBe(0);
    expect(r.complete).toBe(false);
    expect(r.flags.find((f) => f.code === "missing_commitment")?.message).toContain("Bank X");
  });

  it("missing income amount on the chosen basis → excluded + error", () => {
    const r = computeDsr({
      rules: DEFAULT,
      newInstalment: 800,
      incomes: [
        { income_type: "basic_salary", gross_monthly: 6000, net_monthly: 5000 },
        { income_type: "rental", gross_monthly: 1500, net_monthly: null },
      ],
      commitments: [],
    });
    expect(r.recognisedIncome).toBe(5000);
    expect(r.disposableIncome).toBeNull();
    expect(r.flags.map((f) => f.code)).toEqual(expect.arrayContaining(["missing_income_amount", "net_missing"]));
    expect(r.complete).toBe(false);
  });

  it("no income → no DSR at all", () => {
    const r = computeDsr({ rules: DEFAULT, newInstalment: 500, incomes: [], commitments: [] });
    expect(r.dsrBeforePct).toBeNull();
    expect(r.dsrAfterPct).toBeNull();
    expect(r.flags.some((f) => f.code === "no_income")).toBe(true);
  });

  it("unknown new instalment → DSR after not calculated", () => {
    const r = computeDsr({
      rules: DEFAULT,
      newInstalment: null,
      incomes: [{ income_type: "basic_salary", gross_monthly: 6000, net_monthly: 5000 }],
      commitments: [{ commitment_type: "car", monthly_instalment: 1000, outstanding_balance: null, to_be_settled: false }],
    });
    expect(r.dsrBeforePct).toBe(20);
    expect(r.dsrAfterPct).toBeNull();
    expect(r.withinLimit).toBeNull();
    expect(r.complete).toBe(false);
  });

  it("credit card: % of balance when configured; entered payment when card % is off", () => {
    const card = { commitment_type: "credit_card" as const, monthly_instalment: 300, outstanding_balance: 10000, to_be_settled: false };
    const income = [{ income_type: "basic_salary" as const, gross_monthly: 6000, net_monthly: 5000 }];
    expect(computeDsr({ rules: DEFAULT, newInstalment: 0, incomes: income, commitments: [card] }).existingCommitments).toBe(500);
    expect(computeDsr({ rules: { ...DEFAULT, credit_card_pct_of_balance: null }, newInstalment: 0, incomes: income, commitments: [card] }).existingCommitments).toBe(300);
    const noBal = computeDsr({ rules: DEFAULT, newInstalment: 0, incomes: income, commitments: [{ ...card, outstanding_balance: null }] });
    expect(noBal.existingCommitments).toBe(300);
    expect(noBal.flags.some((f) => f.code === "card_balance_missing")).toBe(true);
  });

  it("over the limit → warning flag, maxNewInstalment never negative", () => {
    const r = computeDsr({
      rules: DEFAULT,
      newInstalment: 1500,
      incomes: [{ income_type: "basic_salary", gross_monthly: 3000, net_monthly: 2500 }],
      commitments: [{ commitment_type: "car", monthly_instalment: 1600, outstanding_balance: null, to_be_settled: false }],
    });
    expect(r.limitPct).toBe(60);
    expect(r.dsrAfterPct).toBe(124);
    expect(r.withinLimit).toBe(false);
    expect(r.maxNewInstalment).toBe(0);
    expect(r.flags.map((f) => f.code)).toEqual(expect.arrayContaining(["exceeds_limit", "already_over", "negative_disposable"]));
  });
});
