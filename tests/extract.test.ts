import { describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { detectFields, parseAmount } from "@/engine/extract-fields";
import { detectKind, extractText } from "@/lib/extract-text";

const val = (d: ReturnType<typeof detectFields>, key: string) => d.candidates.find((c) => c.key === key)?.value;
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "cfw-ocr-"));

describe("parseAmount", () => {
  it.each([
    ["1,234.50", 1234.5], ["(1,234)", -1234], ["-1234", -1234], ["1,234-", -1234], ["RM 6,450.00", 6450], ["RM6450", 6450], ["0.5", 0.5],
  ])("%s → %d", (s, n) => expect(parseAmount(s)).toBe(n));
  it.each(["12,34", "1.234.5", "abc", ""])("rejects %s", (s) => expect(parseAmount(s)).toBeNull());
});

describe("file type is checked by content, not by name", () => {
  it("recognises PDF/PNG/JPG and rejects everything else", () => {
    expect(detectKind(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31]))).toBe("pdf");
    expect(detectKind(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe("png");
    expect(detectKind(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("jpg");
    expect(detectKind(new TextEncoder().encode("MZ fake.exe renamed to .pdf"))).toBeNull();
  });
});

describe("payslip: real OCR of the synthetic sample image (runs fully offline)", () => {
  it("reads and detects every value, and cross-checks gross − deductions = net", async () => {
    const buf = fs.readFileSync("tests/fixtures/sample-payslip.png");
    const r = await extractText(buf, detectKind(buf)!, tmp());
    expect(r.method).toBe("ocr");
    expect(r.confidence).toBeGreaterThan(80);
    const d = detectFields(r.text, "payslip", r.confidence);
    expect(val(d, "basic_salary")).toBe(6000);
    expect(val(d, "gross_pay")).toBe(7700);
    expect(val(d, "net_pay")).toBe(6450);
    expect(val(d, "epf")).toBe(660);
    expect(val(d, "socso")).toBe(29.75);
    expect(val(d, "eis")).toBe(11.9);
    expect(val(d, "pcb")).toBe(548.35);
    expect(val(d, "total_deductions")).toBe(1250);
    expect(val(d, "commission")).toBe(1200);
    expect(val(d, "allowance")).toBe(500);
    expect(val(d, "pay_period")).toBe("October 2026");
    expect(d.notes.join(" ")).toContain("Cross-check passed");
  }, 60000);
});

describe("financial statements: synthetic text PDF", () => {
  it("takes the current-year column, ignores note numbers, stores bracketed costs as positive", async () => {
    const buf = fs.readFileSync("tests/fixtures/sample-financials.pdf");
    const r = await extractText(buf, "pdf", tmp());
    expect(r.method).toBe("pdf_text");
    const d = detectFields(r.text, "pl");
    expect(val(d, "revenue")).toBe(4620000); // note "4" ignored
    expect(val(d, "cost_of_sales")).toBe(3650000);
    expect(val(d, "gross_profit")).toBe(970000);
    expect(val(d, "operating_expenses")).toBe(650000);
    expect(val(d, "depreciation")).toBe(95000);
    expect(val(d, "finance_cost")).toBe(70000); // note "5" ignored
    expect(val(d, "profit_before_tax")).toBe(155000);
    expect(val(d, "tax")).toBe(37200);
    expect(val(d, "net_profit")).toBe(117800);
    expect(val(d, "cash")).toBe(95000);
    expect(val(d, "trade_receivables")).toBe(1180000);
    expect(val(d, "inventory")).toBe(760000);
    expect(val(d, "current_assets")).toBe(2100000);
    expect(val(d, "non_current_assets")).toBe(1050000);
    expect(val(d, "total_assets")).toBe(3150000);
    expect(val(d, "trade_payables")).toBe(700000);
    expect(val(d, "current_liabilities")).toBe(1350000);
    expect(val(d, "non_current_liabilities")).toBe(760000);
    expect(val(d, "total_liabilities")).toBe(2110000);
    expect(val(d, "total_equity")).toBe(1040000);
    expect(val(d, "operating_cash_flow")).toBe(-35000); // signed: outflow stays negative
    expect(val(d, "capex")).toBe(195000);
    expect(val(d, "period_end_text")).toBe("31 December 2025");
  });

  it("RM'000 statements are scaled and say so", () => {
    const d = detectFields("Amounts in RM'000\nRevenue 4,620 4,200\nTotal assets 3,150 2,650", "pl");
    expect(val(d, "revenue")).toBe(4620000);
    expect(val(d, "total_assets")).toBe(3150000);
    expect(d.notes[0]).toContain("RM'000");
    expect(d.candidates[0].note).toContain("multiplied");
  });

  it("value on the next line (common in OCR) is found but marked lower confidence", () => {
    const d = detectFields("Revenue\n4,620,000 4,200,000", "pl");
    expect(val(d, "revenue")).toBe(4620000);
    expect(d.candidates[0].confidence).toBeLessThan(0.8);
  });
});

describe("never guesses", () => {
  it("label without an amount → nothing proposed", () => {
    const d = detectFields("Net Pay\nSee attached", "payslip");
    expect(val(d, "net_pay")).toBeUndefined();
    expect(d.notes.join(" ")).toContain("Net pay was not found");
  });
  it("percentages are not taken as amounts", () => {
    const d = detectFields("EPF 11% 660.00\nNet Pay 5,000.00", "payslip");
    expect(val(d, "epf")).toBe(660);
  });
  it("payslip that doesn't add up is flagged", () => {
    const d = detectFields("Gross Pay 7,700.00\nTotal Deductions 1,250.00\nNet Pay 6,540.00", "payslip");
    expect(d.notes.join(" ")).toContain("does not equal net pay");
  });
  it("low OCR confidence lowers every field's confidence", () => {
    const d = detectFields("Net Pay 6,450.00", "payslip", 50);
    expect(d.candidates[0].confidence).toBe(0.45);
  });
  it("Malay payslip labels", () => {
    const d = detectFields("Gaji Pokok 3,500.00\nElaun Perjalanan 200.00\nKWSP 407.00\nGaji Bersih 3,100.00", "payslip");
    expect(val(d, "basic_salary")).toBe(3500);
    expect(val(d, "allowance")).toBe(200);
    expect(val(d, "epf")).toBe(407);
    expect(val(d, "net_pay")).toBe(3100);
  });
  it("bank statement totals with reconciliation check", () => {
    const d = detectFields("Opening Balance 10,000.00\nTotal Credits 8,500.00\nTotal Debits 7,200.00\nClosing Balance 11,300.00", "bank_statement");
    expect(val(d, "closing_balance")).toBe(11300);
    expect(d.notes.join(" ")).toContain("Cross-check passed");
  });
  it("empty text and unsupported types produce no fields", () => {
    expect(detectFields("   ", "payslip").candidates).toHaveLength(0);
    expect(detectFields("anything 1,000", "ic").candidates).toHaveLength(0);
  });
});
