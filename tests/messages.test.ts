import { describe, expect, it } from "vitest";
import { buildMessage, DOC_ITEMS, forbiddenHits, PURPOSES, waNumber, type MsgContext, type MsgLang, type Purpose } from "@/engine/messages";
import { loanSummary } from "@/engine/loan";

const CJK = /[一-鿿]/;
const base: MsgContext = {
  customerName: "[SAMPLE] Tan Mei Ling",
  senderName: "Test Consultant",
  caseRef: "PL-2612-SMP1",
  caseType: "personal_loan",
  status: "under_analysis",
  bank: "Sample Bank A",
  amount: 50000,
  tenureMonths: 60,
  ratePct: 6.5,
  method: "flat",
  instalment: loanSummary({ principal: 50000, annualRatePct: 6.5, tenureMonths: 60, method: "flat" }).instalment,
  docs: ["payslip", "bank_personal"],
  appointment: { date: "2026-12-15", time: "3:00 pm", place: null },
};
const ALL = Object.keys(PURPOSES) as Purpose[];
const LANGS: MsgLang[] = ["en", "zh"];

describe("WhatsApp drafts", () => {
  it.each(ALL.flatMap((p) => LANGS.map((l) => [p, l] as const)))("%s / %s: complete context has no placeholders and no approval promise", (p, l) => {
    const d = buildMessage(p, l, { ...base, status: p === "bank_approved" ? "approved" : p === "bank_declined" ? "rejected" : base.status });
    expect(d.missing).toEqual([]);
    expect(d.blocked).toBeNull();
    expect(d.body.replaceAll(base.customerName, "NAME")).not.toMatch(/\[[^\]]+\]/);
    expect(forbiddenHits(d.body)).toEqual([]);
    expect(d.body).toContain(base.customerName);
    if (l === "zh") expect(d.body).toMatch(CJK);
    else expect(d.body).not.toMatch(CJK);
  });

  it("indicative uses the engine's instalment and always says approval is not guaranteed", () => {
    const en = buildMessage("indicative", "en", base).body;
    expect(en).toContain("RM 1,104.17");
    expect(en).toContain("approval is not guaranteed");
    const zh = buildMessage("indicative", "zh", base).body;
    expect(zh).toContain("RM 1,104.17");
    expect(zh).toContain("不保证获得批核");
    expect(zh).toContain("60个月（5年）");
  });

  it("missing data is a visible placeholder and listed, never invented", () => {
    const d = buildMessage("indicative", "en", { ...base, amount: null, instalment: null, senderName: null });
    expect(d.missing).toEqual(expect.arrayContaining(["amount", "monthly instalment", "your name"]));
    expect(d.body).toContain("[amount]");
    expect(d.body).toContain("[monthly instalment]");
    const z = buildMessage("submitted", "zh", { ...base, bank: null });
    expect(z.body).toContain("[银行名称]");
    expect(z.missing).toContain("bank name");
    const a = buildMessage("appointment", "en", { ...base, appointment: null });
    expect(a.missing).toEqual(expect.arrayContaining(["date", "time"]));
  });

  it("doc request lists exactly the ticked items, numbered, in the chosen language", () => {
    const d = buildMessage("doc_request", "zh", { ...base, docs: ["ic", "ctos_consent", "nonsense"] });
    expect(d.body).toContain(`1. ${DOC_ITEMS.ic.zh}`);
    expect(d.body).toContain(`2. ${DOC_ITEMS.ctos_consent.zh}`);
    expect(d.body).not.toContain("3.");
    expect(buildMessage("doc_request", "en", { ...base, docs: [] }).missing.length).toBe(1);
  });

  it("approval / decline messages are blocked unless the case status says so", () => {
    expect(buildMessage("bank_approved", "en", base).blocked).toMatch(/not .Approved by bank/);
    expect(buildMessage("bank_declined", "zh", base).blocked).not.toBeNull();
    expect(buildMessage("bank_approved", "en", { ...base, status: "approved" }).blocked).toBeNull();
  });

  it("forbidden-phrase checker catches promises but allows 'not guaranteed'", () => {
    expect(forbiddenHits("You are guaranteed approval!")).not.toEqual([]);
    expect(forbiddenHits("100% approve one")).not.toEqual([]);
    expect(forbiddenHits("这个一定会批")).not.toEqual([]);
    expect(forbiddenHits("保证批核")).not.toEqual([]);
    expect(forbiddenHits("Approval is not guaranteed. 不保证获得批核。")).toEqual([]);
  });

  it("waNumber normalises Malaysian numbers and refuses junk", () => {
    expect(waNumber("012-345 6789")).toBe("60123456789");
    expect(waNumber("+60 12-000 0001")).toBe("60120000001");
    expect(waNumber("60123456789")).toBe("60123456789");
    expect(waNumber("abc")).toBeNull();
    expect(waNumber("12345")).toBeNull();
    expect(waNumber(null)).toBeNull();
  });
});
