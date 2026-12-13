import { describe, expect, it } from "vitest";
import { analyseSme, type PeriodInput } from "@/engine/sme";
import { SAMPLE_SME_PERIODS } from "@/engine/sample-sme";
import { monthlyInstalment } from "@/engine/loan";
import { round2 } from "@/engine/money";

const TODAY = new Date("2026-12-12");
const ratio = (r: ReturnType<typeof analyseSme>, key: string) => r.latest!.ratios.find((x) => x.key === key)!;
const codes = (r: ReturnType<typeof analyseSme>) => r.flags.map((f) => f.code);

describe("SME: synthetic [SAMPLE] Harimau Trading, FY2025 vs FY2024", () => {
  const newInst = monthlyInstalment({ principal: 800000, annualRatePct: 7.25, tenureMonths: 84, method: "reducing" });
  const r = analyseSme(SAMPLE_SME_PERIODS, { existingMonthlyInstalments: 9300, proposedMonthlyInstalment: newInst }, TODAY);

  it("profitability (hand-checked)", () => {
    expect(ratio(r, "gross_margin").value).toBe(21); // 970,000 / 4,620,000
    expect(ratio(r, "ebitda").value).toBe(320000); // 155,000 + 70,000 + 95,000
    expect(ratio(r, "ebitda_margin").value).toBe(6.93);
    expect(ratio(r, "net_margin").value).toBe(2.55); // 117,800 / 4,620,000
    expect(ratio(r, "roa").value).toBe(3.74);
    expect(ratio(r, "roe").value).toBe(11.33);
  });

  it("liquidity and efficiency", () => {
    expect(ratio(r, "current_ratio").value).toBe(1.56); // 2,100,000 / 1,350,000
    expect(ratio(r, "quick_ratio").value).toBe(0.99); // (2,100,000 − 760,000) / 1,350,000
    expect(ratio(r, "cash_ratio").value).toBe(0.07);
    expect(ratio(r, "working_capital").value).toBe(750000);
    expect(ratio(r, "debtor_days").value).toBe(93.23); // 1,180,000 × 365 / 4,620,000
    expect(ratio(r, "inventory_days").value).toBe(76);
    expect(ratio(r, "creditor_days").value).toBe(70);
    expect(ratio(r, "cash_cycle").value).toBe(99.23);
  });

  it("leverage and cash flow", () => {
    expect(ratio(r, "gearing").value).toBe(1.11); // 1,150,000 / 1,040,000
    expect(ratio(r, "debt_to_ebitda").value).toBe(3.59);
    expect(ratio(r, "liabilities_to_assets").value).toBe(66.98);
    expect(ratio(r, "interest_cover").value).toBe(3.21); // 225,000 / 70,000
    expect(ratio(r, "free_cash_flow").value).toBe(-230000);
    expect(ratio(r, "ocf_to_profit").value).toBe(-0.3);
  });

  it("growth vs FY2024", () => {
    expect(ratio(r, "revenue_growth").value).toBe(10);
    expect(ratio(r, "net_profit_growth").value).toBe(-6.06);
    expect(ratio(r, "ebitda_growth").value).toBe(1.91); // 320,000 vs 314,000
  });

  it("DSCR: existing 2.87x; after the new RM 800k facility just below 1.25x", () => {
    expect(r.dscr.existingAnnualDebtService).toBe(111600);
    expect(r.dscr.dscrExisting).toBe(2.87);
    const expected = round2(320000 / (111600 + round2(newInst * 12)));
    expect(r.dscr.dscrAfter).toBe(expected);
    expect(expected).toBeGreaterThan(1.2);
    expect(expected).toBeLessThan(1.25);
    expect(codes(r)).toContain("dscr_low");
  });

  it("red flags raised (and not raised) as expected", () => {
    expect(codes(r)).toEqual(expect.arrayContaining(["slow_collection", "profit_not_cash"]));
    expect(codes(r)).not.toContain("low_current_ratio");
    expect(codes(r)).not.toContain("high_gearing");
    expect(codes(r)).not.toContain("inconsistent");
    expect(r.flags.filter((f) => f.level === "error")).toHaveLength(0);
  });
});

describe("SME: missing and messy data", () => {
  const base: PeriodInput = { period_end: "2026-06-30", period_months: 12, audited: true, data: {} };

  it("missing items → ratio is null (never 0%) and names what is needed", () => {
    const r = analyseSme([{ ...base, data: { gross_profit: 100000 } }], { existingMonthlyInstalments: 0, proposedMonthlyInstalment: null }, TODAY);
    const gm = ratio(r, "gross_margin");
    expect(gm.value).toBeNull();
    expect(gm.note).toContain("Revenue");
    expect(codes(r)).toEqual(expect.arrayContaining(["missing_key_items", "dscr_missing", "loan_incomplete"]));
  });

  it("derives totals from parts only when the total is blank", () => {
    const r = analyseSme(
      [{ ...base, data: { current_assets: 500, non_current_assets: 300, current_liabilities: 200, non_current_liabilities: 100 } }],
      { existingMonthlyInstalments: 0, proposedMonthlyInstalment: 0 },
      TODAY,
    );
    expect(r.latest!.values.total_assets).toBe(800);
    expect(r.latest!.values.total_liabilities).toBe(300);
    expect(r.latest!.values.total_equity).toBe(500);
    expect(r.latest!.derived).toEqual(["total_assets", "total_liabilities", "total_equity"]);
  });

  it("balance sheet that doesn't balance → error flag", () => {
    const r = analyseSme(
      [{ ...base, data: { total_assets: 1000000, total_liabilities: 600000, total_equity: 350000 } }],
      { existingMonthlyInstalments: 0, proposedMonthlyInstalment: 0 },
      TODAY,
    );
    const f = r.flags.find((x) => x.code === "inconsistent");
    expect(f?.level).toBe("error");
    expect(f?.message).toContain("Balance sheet");
  });

  it("negative equity → flag; ROE and gearing marked not meaningful", () => {
    const r = analyseSme(
      [{ ...base, data: { net_profit: -50000, total_equity: -20000, short_term_borrowings: 100000, long_term_borrowings: 0, revenue: 500000 } }],
      { existingMonthlyInstalments: 0, proposedMonthlyInstalment: 0 },
      TODAY,
    );
    expect(codes(r)).toEqual(expect.arrayContaining(["negative_equity", "net_loss"]));
    expect(ratio(r, "roe").value).toBeNull();
    expect(ratio(r, "roe").note).toContain("Not meaningful");
    expect(ratio(r, "gearing").value).toBeNull();
  });

  it("6-month period is annualised for days ratios and flagged", () => {
    const r = analyseSme(
      [{ ...base, period_months: 6, data: { revenue: 1000000, trade_receivables: 200000 } }],
      { existingMonthlyInstalments: 0, proposedMonthlyInstalment: 0 },
      TODAY,
    );
    expect(ratio(r, "debtor_days").value).toBe(36.5); // 200,000 × 365 / (1,000,000 × 2)
    expect(codes(r)).toContain("partial_period");
  });

  it("revenue decline, stale accounts, unaudited and missing facility instalment are flagged", () => {
    const r = analyseSme(
      [
        { period_end: "2023-12-31", period_months: 12, audited: false, data: { revenue: 1000000 } },
        { period_end: "2024-12-31", period_months: 12, audited: false, data: { revenue: 850000 } },
      ],
      { existingMonthlyInstalments: null, proposedMonthlyInstalment: 1000 },
      TODAY,
    );
    expect(ratio(r, "revenue_growth").value).toBe(-15);
    expect(codes(r)).toEqual(expect.arrayContaining(["revenue_decline", "stale_accounts", "unaudited", "facility_missing"]));
  });

  it("no statements at all → error", () => {
    const r = analyseSme([], { existingMonthlyInstalments: 0, proposedMonthlyInstalment: 0 }, TODAY);
    expect(r.latest).toBeNull();
    expect(codes(r)).toContain("no_statements");
  });
});
