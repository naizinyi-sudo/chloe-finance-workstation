import { describe, expect, it } from "vitest";
import { analyseCredit, parseConduct, type FacilityInput, type ReportInput } from "@/engine/credit";
import { computeDsr } from "@/engine/dsr";
import { analyseSme } from "@/engine/sme";
import { SAMPLE_SME_PERIODS } from "@/engine/sample-sme";
import { detectFields } from "@/engine/extract-fields";

const fac = (o: Partial<FacilityInput>): FacilityInput => ({
  lender: "Bank X", facility_type: "housing", limit_amount: null, outstanding: null, instalment: 1000, conduct_12m: "000000000000",
  special_attention: false, legal_action: false, restructured: false, ...o,
});
const rep = (o: Partial<ReportInput>): ReportInput => ({
  bureau: "ccris", subject: "individual", report_date: "2026-12-01", score: null, bankruptcy: false, legal_cases: 0,
  dishonoured_cheques: 0, enquiries_12m: 1, facilities: [], ...o,
});
const codes = (r: ReturnType<typeof analyseCredit>) => r.flags.map((f) => f.code);

describe("parseConduct", () => {
  it("reads compact, spaced and comma formats, most recent first", () => {
    expect(parseConduct("001200000000").values).toEqual([0, 0, 1, 2, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(parseConduct("0 0 1 2 0 0 0 0 0 0 0 0").values[3]).toBe(2);
    expect(parseConduct("0,1,-,0").values).toEqual([0, 1, null, 0]);
  });
  it("rejects garbage and more than 12 months", () => {
    expect(parseConduct("00A1").valid).toBe(false);
    expect(parseConduct("0000000000000").valid).toBe(false);
    expect(parseConduct("").valid).toBe(false);
  });
});

describe("credit analysis bands", () => {
  it("clean report", () => {
    const r = analyseCredit(rep({ score: 720, bureau: "ctos", facilities: [fac({}), fac({ facility_type: "credit_card", limit_amount: 10000, outstanding: 2000, instalment: null })] }));
    expect(r.band).toBe("clean");
    expect(r.totals).toEqual({ count: 2, limit: 10000, outstanding: 2000, instalment: 1000, missingInstalments: 0 });
    expect(r.revolvingUtilisationPct).toBe(20);
    expect(r.flags.filter((f) => f.level !== "info")).toHaveLength(0);
  });
  it("one month late → watch; 2 months → concern; 3+ → serious", () => {
    expect(analyseCredit(rep({ facilities: [fac({ conduct_12m: "000100000100" })] })).band).toBe("watch");
    expect(analyseCredit(rep({ facilities: [fac({ conduct_12m: "000200000000" })] })).band).toBe("concern");
    const s = analyseCredit(rep({ facilities: [fac({ conduct_12m: "000300000000" })] }));
    expect(s.band).toBe("serious");
    expect(s.worstArrears).toBe(3);
  });
  it("current arrears, restructuring, utilisation and enquiries", () => {
    const r = analyseCredit(rep({
      enquiries_12m: 8,
      facilities: [
        fac({ conduct_12m: "100000000000" }),
        fac({ facility_type: "personal", restructured: true }),
        fac({ facility_type: "credit_card", limit_amount: 10000, outstanding: 9500, instalment: null }),
      ],
    }));
    expect(codes(r)).toEqual(expect.arrayContaining(["current_arrears", "restructured", "high_utilisation", "many_enquiries", "arrears_1"]));
    expect(r.band).toBe("concern");
  });
  it("legal action, special attention, bankruptcy → serious", () => {
    expect(analyseCredit(rep({ facilities: [fac({ legal_action: true })] })).band).toBe("serious");
    expect(analyseCredit(rep({ facilities: [fac({ special_attention: true })] })).band).toBe("serious");
    expect(analyseCredit(rep({ bankruptcy: true })).band).toBe("serious");
    expect(analyseCredit(rep({ legal_cases: 2 })).band).toBe("serious");
  });
  it("low CTOS score and dishonoured cheques → concern", () => {
    expect(analyseCredit(rep({ bureau: "ctos", score: 550 })).band).toBe("concern");
    expect(analyseCredit(rep({ dishonoured_cheques: 1 })).band).toBe("concern");
  });
});

describe("unknown is never assumed clean", () => {
  it("unchecked bankruptcy / legal / score → error flag", () => {
    const r = analyseCredit(rep({ bureau: "ctos", bankruptcy: null, legal_cases: null, score: null }));
    const f = r.flags.find((x) => x.code === "credit_unknown")!;
    expect(f.level).toBe("error");
    expect(f.message).toContain("bankruptcy status");
    expect(f.zh).toContain("破产");
  });
  it("bad conduct text and missing instalment are flagged", () => {
    const r = analyseCredit(rep({ facilities: [fac({ conduct_12m: "ok" }), fac({ instalment: null })] }));
    expect(codes(r)).toEqual(expect.arrayContaining(["conduct_invalid", "facility_instalment_missing"]));
  });
});

describe("cross-check with DSR commitments", () => {
  it("flags instalments on the report that are missing from the DSR tab", () => {
    const r = analyseCredit(rep({ facilities: [fac({ instalment: 1450 }), fac({ facility_type: "hire_purchase", instalment: 780 })] }), 1450);
    const f = r.flags.find((x) => x.code === "commitments_gap")!;
    expect(f.message).toContain("RM 780.00");
  });
  it("no flag when they agree", () => {
    const r = analyseCredit(rep({ facilities: [fac({ instalment: 1450 })] }), 1450);
    expect(codes(r)).not.toContain("commitments_gap");
  });
});

describe("every flag has a Chinese version (for 中文 reports)", () => {
  it("credit", () => {
    const r = analyseCredit(rep({
      bureau: "ctos", score: 500, bankruptcy: true, legal_cases: 1, dishonoured_cheques: 2, enquiries_12m: 9, report_date: null,
      facilities: [fac({ conduct_12m: "321000000000", legal_action: true, special_attention: true, restructured: true }), fac({ conduct_12m: "x" }),
        fac({ facility_type: "credit_card", limit_amount: 1000, outstanding: 1200, instalment: null, conduct_12m: null })],
    }), 0);
    expect(r.flags.length).toBeGreaterThan(10);
    for (const f of r.flags) expect(f.zh, f.code).toMatch(/[一-鿿]/);
  });
  it("DSR", () => {
    const d = computeDsr({
      incomes: [{ income_type: "basic_salary", gross_monthly: 3000, net_monthly: 3500 }, { income_type: "commission", gross_monthly: null, net_monthly: null }],
      commitments: [{ commitment_type: "car", monthly_instalment: null, outstanding_balance: null, to_be_settled: false }, { commitment_type: "credit_card", monthly_instalment: 100, outstanding_balance: null, to_be_settled: false }, { commitment_type: "housing", monthly_instalment: 3000, outstanding_balance: 1, to_be_settled: false }],
      rules: { name: "R", income_basis: "net", thresholds: [{ max_income: null, limit_pct: 60 }], credit_card_pct_of_balance: 5, variable_income_recognition_pct: 50, rental_income_recognition_pct: 100, business_income_recognition_pct: 100, include_new_instalment: true, min_disposable_income: 5000 },
      newInstalment: 900,
    });
    expect(d.flags.length).toBeGreaterThan(4);
    for (const f of d.flags) expect(f.zh, f.code).toMatch(/[一-鿿]/);
  });
  it("SME", () => {
    const s = analyseSme(
      [...SAMPLE_SME_PERIODS, { period_end: "2026-06-30", period_months: 6, audited: false, data: { revenue: 1000, net_profit: -5, total_equity: -1, total_assets: 10, total_liabilities: 5, current_assets: 1, current_liabilities: 9, operating_cash_flow: -3 } }],
      { existingMonthlyInstalments: null, proposedMonthlyInstalment: null }, new Date("2030-01-01"),
    );
    expect(s.flags.length).toBeGreaterThan(8);
    for (const f of s.flags) expect(f.zh, f.code).toMatch(/[一-鿿]/);
  });
});

describe("CTOS/CCRIS document text", () => {
  it("proposes the score and points at sensitive sections without deciding", () => {
    const d = detectFields("CTOS Score: 712\nLegal Status\nNo records found\n0 0 0 0 0 0 0 0 0 0 0 1", "ctos");
    expect(d.candidates.find((c) => c.key === "ctos_score")?.value).toBe("712");
    expect(d.notes.join(" ")).toContain("a heading alone does not mean there is a record");
    expect(d.notes.join(" ")).toContain("1 line(s) look like 12-month repayment conduct");
  });
});
