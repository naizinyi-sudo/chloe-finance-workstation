import { describe, expect, it } from "vitest";
import { extractText, getDocumentProxy } from "unpdf";
import { buildReportDoc, maskIc, T, type Lang, type ReportModel, type ReportOptions } from "@/engine/report";
import { computeDsr } from "@/engine/dsr";
import { loanSummary } from "@/engine/loan";
import { analyseSme } from "@/engine/sme";
import { analyseCredit } from "@/engine/credit";
import { SAMPLE_SME_PERIODS } from "@/engine/sample-sme";
import { renderPdf } from "@/lib/pdf-render";

const CJK = /[一-鿿]/;

function sampleModel(): ReportModel {
  const loan = loanSummary({ principal: 50000, annualRatePct: 6.5, tenureMonths: 60, method: "flat" });
  const result = computeDsr({
    rules: { name: "Starting default", income_basis: "net", thresholds: [{ max_income: 3000, limit_pct: 60 }, { max_income: null, limit_pct: 70 }], credit_card_pct_of_balance: 5, variable_income_recognition_pct: 100, rental_income_recognition_pct: 100, business_income_recognition_pct: 100, include_new_instalment: true, min_disposable_income: null },
    newInstalment: loan.instalment,
    incomes: [
      { income_type: "basic_salary", gross_monthly: 6000, net_monthly: 4950 },
      { income_type: "fixed_allowance", gross_monthly: 500, net_monthly: 500 },
      { income_type: "commission", gross_monthly: 1200, net_monthly: 1000 },
    ],
    commitments: [
      { commitment_type: "housing", lender: "Sample Bank X", monthly_instalment: 1450, outstanding_balance: 320000, to_be_settled: false },
      { commitment_type: "car", lender: "Sample Bank Y", monthly_instalment: 780, outstanding_balance: 41000, to_be_settled: false },
      { commitment_type: "credit_card", lender: "Sample Bank Z", monthly_instalment: null, outstanding_balance: 8000, to_be_settled: false },
      { commitment_type: "personal", lender: "Sample Credit Co", monthly_instalment: 520, outstanding_balance: 9500, to_be_settled: true },
    ],
  });
  const cr = analyseCredit({
    bureau: "ccris", subject: "individual", report_date: "2026-12-01", score: null, bankruptcy: false, legal_cases: 0, dishonoured_cheques: 0, enquiries_12m: 2,
    facilities: [
      { lender: "Sample Bank X", facility_type: "housing", limit_amount: 350000, outstanding: 320000, instalment: 1450, conduct_12m: "000000000000", special_attention: false, legal_action: false, restructured: false },
      { lender: "Sample Bank Y", facility_type: "hire_purchase", limit_amount: 60000, outstanding: 41000, instalment: 780, conduct_12m: "000010000000", special_attention: false, legal_action: false, restructured: false },
    ],
  }, 2750);
  return {
    generatedAt: "2026-12-12T08:00:00.000Z",
    version: 1,
    synthetic: true,
    customer: { name: "[SAMPLE] Tan Mei Ling", idMasked: maskIc("900101-14-5678"), employer: "Sample Logistics Sdn Bhd", jobTitle: "Senior Executive", employmentType: "salaried", employmentStart: "2019-03-01" },
    company: null,
    case: { ref: "PL-2612-SMP1", type: "personal_loan", purpose: "Home renovation", bank: "Sample Bank A", amount: 50000, tenureMonths: 60, ratePct: 6.5, method: "flat" },
    loan,
    dsr: { result, ruleName: "Starting default", incomeBasis: "net" },
    sme: analyseSme(SAMPLE_SME_PERIODS, { existingMonthlyInstalments: 9300, proposedMonthlyInstalment: 12172.15 }, new Date("2026-12-12")),
    credit: [{ bureau: "ccris", subject: "individual", reportDate: "2026-12-01", score: null, band: cr.band, totals: cr.totals, worstArrears: cr.worstArrears, revolvingUtilisationPct: cr.revolvingUtilisationPct, facilities: cr.facilities, flags: cr.flags }],
    documents: { total: 3, reviewed: 2, pending: 1 },
    notes: { en: "Customer will settle the personal loan with this financing.", zh: "客户将以此融资清还个人贷款。" },
  };
}
const ALL: ReportOptions["sections"] = { loan: true, dsr: true, sme: true, credit: true, flags: true };
const text = (d: ReturnType<typeof buildReportDoc>) =>
  [d.title, d.subtitle, d.banner, ...d.sections.flatMap((s) => [s.title, ...s.blocks.flatMap((b) =>
    b.type === "kv" ? b.rows.flat() : b.type === "table" ? [...b.head, ...b.rows.flat()] : b.type === "flags" ? b.items.flatMap((i) => [i.text, i.sub ?? ""]) : [b.text, b.sub ?? ""])])].join("\n");

describe("maskIc", () => {
  it("keeps birth date and last 2 digits only", () => {
    expect(maskIc("900101-14-5678")).toBe("900101-**-**78");
    expect(maskIc("900101145678")).toBe("900101-**-**78");
    expect(maskIc("A1234567")).toBe("****4567");
    expect(maskIc(null)).toBeNull();
  });
});

describe("report content", () => {
  it("every vocabulary entry has English and Chinese", () => {
    for (const [k, [en, zh]] of Object.entries(T)) {
      expect(en.trim(), k).not.toBe("");
      expect(zh, k).toMatch(CJK);
    }
  });

  it("English report: exact sample figures, no Chinese, disclaimer, never promises approval", () => {
    const d = buildReportDoc(sampleModel(), { lang: "en", sections: ALL });
    const t = text(d);
    for (const s of ["RM 1,104.17", "57.89%", "40.78%", "RM 1,885.00", "RM 85,358.49", "RM 2,715.83", "900101-**-**78", "Approval is not guaranteed"]) expect(t).toContain(s);
    expect(t).not.toMatch(CJK);
    expect(t).not.toContain("900101-14-5678");
    expect(t.replace("Approval is not guaranteed", "")).not.toMatch(/guarantee/i);
    expect(d.banner).toContain("SYNTHETIC");
  });

  it("中文 report: every flag and label is Chinese", () => {
    const d = buildReportDoc(sampleModel(), { lang: "zh", sections: ALL });
    expect(d.title).toBe("融资评估报告");
    for (const s of d.sections) {
      expect(s.title, s.title).toMatch(CJK);
      for (const b of s.blocks) {
        if (b.type === "flags") for (const i of b.items) expect(i.text, i.text).toMatch(CJK);
        if (b.type === "kv") for (const [k] of b.rows) expect(k, k).toMatch(CJK);
      }
    }
    expect(text(d)).toContain("不保证获得批核");
    expect(text(d)).toContain("客户将以此融资清还个人贷款");
    expect(text(d)).not.toContain("Customer will settle");
  });

  it("bilingual report has both", () => {
    const t = text(buildReportDoc(sampleModel(), { lang: "bilingual", sections: ALL }));
    expect(t).toContain("Debt service ratio (DSR) / 债务偿还比率（DSR）");
    expect(t).toContain("Approval is not guaranteed");
    expect(t).toContain("不保证获得批核");
  });

  it("sections can be left out; disclaimer is always included", () => {
    const d = buildReportDoc(sampleModel(), { lang: "en", sections: { loan: false, dsr: false, sme: false, credit: false, flags: false } });
    expect(d.sections.map((s) => s.title)).toEqual(["Case summary", "Consultant's notes", "Important notice"]);
  });

  it("missing values show as — and are listed as information still needed", () => {
    const m = sampleModel();
    m.loan = null;
    m.case.amount = null;
    m.credit[0].flags = analyseCredit({ bureau: "ctos", subject: "individual", report_date: null, score: null, bankruptcy: null, legal_cases: null, dishonoured_cheques: null, enquiries_12m: null, facilities: [] }).flags;
    const d = buildReportDoc(m, { lang: "en", sections: ALL });
    const t = text(d);
    expect(t).toContain("Financing amount, rate, tenure or method not yet decided.");
    expect(t).toContain("Amount requested\nRM —".replace("RM —", "—"));
    const needed = d.sections.find((s) => s.title === "Information still needed")!;
    expect(JSON.stringify(needed)).toContain("Not yet recorded: bankruptcy status, legal cases, CTOS score");
  });
});

describe("no income is 'missing', never 'negative disposable income'", () => {
  it("SME director with no income: no negative_disposable flag, disposable unknown", () => {
    const r = computeDsr({ rules: { name: "x", income_basis: "net", thresholds: [{ max_income: null, limit_pct: 70 }], credit_card_pct_of_balance: 5, variable_income_recognition_pct: 100, rental_income_recognition_pct: 100, business_income_recognition_pct: 100, include_new_instalment: true, min_disposable_income: null }, newInstalment: 12172.15, incomes: [], commitments: [] });
    expect(r.disposableIncome).toBeNull();
    expect(r.flags.map((f) => f.code)).not.toContain("negative_disposable");
  });
});

describe("PDF rendering (fonts already on this PC; nothing downloaded)", () => {
  it("minus sign (U+2212, missing from DengXian) is printed as '-'", async () => {
    const m = sampleModel();
    m.notes.en = "Cash flow −RM 35,000";
    const pdf = await getDocumentProxy(new Uint8Array(await renderPdf(buildReportDoc(m, { lang: "en", sections: ALL }))));
    const { text: t } = await extractText(pdf, { mergePages: true });
    expect(t).toContain("-RM 35,000");
  }, 60000);

  it.each<Lang>(["en", "zh", "bilingual"])("%s PDF renders and the text can be read back", async (lang) => {
    const buf = await renderPdf(buildReportDoc(sampleModel(), { lang, sections: ALL }));
    expect(buf.subarray(0, 5).toString()).toBe("%PDF-");
    expect(buf.length).toBeLessThan(600_000);
    const pdf = await getDocumentProxy(new Uint8Array(buf));
    const { text: raw, totalPages } = await extractText(pdf, { mergePages: true });
    const t = raw.replace(/\s+/g, " ");
    expect(totalPages).toBeGreaterThanOrEqual(2);
    expect(totalPages).toBeLessThanOrEqual(6);
    expect(t).toContain("57.89%");
    if (lang !== "en") expect(t).toContain("债务偿还比率");
    if (lang !== "zh") expect(t).toContain("Approval is not guaranteed");
  }, 60000);
});
