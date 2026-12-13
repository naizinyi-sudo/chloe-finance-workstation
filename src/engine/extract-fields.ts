import { round2 } from "./money";
import { FIELD_LABEL, type FieldKey } from "./sme";

/**
 * Deterministic field detection from document text (no AI). Every result is only a PROPOSAL:
 * it is stored as "pending" and is never used in a calculation until the user confirms it.
 * When a label is not found, nothing is proposed. Values are never guessed.
 */

export type DocCategory =
  | "payslip" | "ea_form" | "bank_statement" | "ctos" | "ccris" | "ssm" | "company_profile"
  | "pl" | "balance_sheet" | "cash_flow" | "ic" | "other";

export const DOC_CATEGORY_LABEL: Record<DocCategory, string> = {
  payslip: "Payslip",
  ea_form: "EA form",
  bank_statement: "Bank statement",
  pl: "Financial statements: profit & loss",
  balance_sheet: "Financial statements: balance sheet",
  cash_flow: "Financial statements: cash flow",
  ctos: "CTOS report",
  ccris: "CCRIS report",
  ssm: "SSM / company registration",
  company_profile: "Company profile",
  ic: "IC / identity document",
  other: "Other",
};

export const FS_CATEGORIES: DocCategory[] = ["pl", "balance_sheet", "cash_flow"];

export interface Candidate {
  key: string;
  label: string;
  value: number | string;
  kind: "money" | "text";
  /** The text the value was read from (evidence shown to the user). */
  raw: string;
  /** 0–1. Below 0.8 the review screen says "check carefully". */
  confidence: number;
  note?: string;
}

export interface Detection {
  candidates: Candidate[];
  notes: string[];
}

type Rule = { key: string; label: string; re: RegExp; multi?: boolean; abs?: boolean; anywhere?: boolean };

const PAYSLIP: Rule[] = [
  { key: "basic_salary", label: "Basic salary", re: /^\s*(basic\s+(salary|pay|wages?)|gaji\s+(pokok|asas))\b/i },
  { key: "allowance", label: "Allowance", re: /^\s*([a-z]+\s+){0,3}(allowance|elaun)\b/i, multi: true },
  { key: "overtime", label: "Overtime", re: /^\s*(overtime|o\.?t\.?|(kerja\s+)?lebih\s+masa)\b/i, multi: true },
  { key: "commission", label: "Commission / incentive", re: /^\s*(commissions?|komisen|incentives?|insentif)\b/i, multi: true },
  { key: "bonus", label: "Bonus", re: /^\s*(bonus|bonus\s+tahunan)\b/i, multi: true },
  { key: "gross_pay", label: "Gross pay", re: /^\s*(gross\s+(pay|salary|earnings|income|wages)|total\s+(earnings|gross(\s+pay)?|income)|jumlah\s+(pendapatan|perolehan|gaji\s+kasar)|gaji\s+kasar)\b/i },
  { key: "epf", label: "EPF / KWSP (employee)", re: /^\s*(epf|kwsp)\b/i },
  { key: "socso", label: "SOCSO / PERKESO", re: /^\s*(socso|perkeso)\b/i },
  { key: "eis", label: "EIS / SIP", re: /^\s*(eis|sip)\b/i },
  { key: "pcb", label: "PCB / MTD (tax)", re: /^\s*(pcb|mtd|income\s+tax|cukai(\s+pendapatan)?)\b/i },
  { key: "total_deductions", label: "Total deductions", re: /^\s*(total\s+deductions?|jumlah\s+potongan)\b/i },
  { key: "net_pay", label: "Net pay", re: /^\s*(net\s+(pay|salary|wages|income)|take[\s-]*home(\s+pay)?|gaji\s+bersih|(jumlah|bayaran)\s+bersih)\b/i },
];

const EA: Rule[] = [
  { key: "annual_gross", label: "Total gross remuneration (year)", re: /(jumlah\s+(saraan|pendapatan)\s+kasar|total\s+gross\s+remuneration)/i, anywhere: true },
  { key: "annual_epf", label: "EPF contribution (year)", re: /(kumpulan\s+wang\s+simpanan\s+pekerja|\bkwsp\b|\bepf\b)/i, anywhere: true },
  { key: "annual_pcb", label: "PCB / MTD deducted (year)", re: /(potongan\s+cukai\s+bulanan|\bpcb\b|\bmtd\b)/i, anywhere: true },
];

const BANK: Rule[] = [
  { key: "opening_balance", label: "Opening balance", re: /(opening|beginning|previous)\s+balance|balance\s+(b\/f|brought\s+forward)|baki\s+(awal|dibawa\s+ke\s+hadapan)/i, anywhere: true },
  { key: "total_credits", label: "Total credits / deposits", re: /total\s+(credits?|deposits?)|jumlah\s+(kredit|deposit)/i, anywhere: true },
  { key: "total_debits", label: "Total debits / withdrawals", re: /total\s+(debits?|withdrawals?)|jumlah\s+(debit|pengeluaran)/i, anywhere: true },
  { key: "closing_balance", label: "Closing balance", re: /(closing|ending)\s+balance|balance\s+(c\/f|carried\s+forward)|baki\s+(akhir|dibawa\s+ke\s+bawah)/i, anywhere: true },
];

const fs = (key: FieldKey, re: RegExp, abs = false): Rule => ({ key, label: FIELD_LABEL[key], re, abs });
/** Order matters: more specific labels first. Values in brackets are losses/outflows; `abs` items are stored as positive costs. */
const FINANCIALS: Rule[] = [
  fs("revenue", /^\s*(revenue|turnover|sales|hasil|jualan)\b(?!\s+(tax|cost))/i),
  fs("cost_of_sales", /^\s*(cost\s+of\s+(sales|goods\s+sold|revenue)|kos\s+jualan)\b/i, true),
  fs("gross_profit", /^\s*(gross\s+(profit|loss|profit\s*\/\s*\(loss\))|untung\s+kasar)\b/i),
  fs("other_income", /^\s*(other\s+(operating\s+)?income|pendapatan\s+lain)\b/i),
  fs("depreciation", /^\s*(depreciation(\s+and\s+amortisation|\s+of\s+property,\s+plant\s+and\s+equipment)?|susut\s+nilai)\b/i, true),
  fs("operating_expenses", /^\s*(administrative(\s+and\s+(general|other\s+operating))?\s+expenses|operating\s+expenses|other\s+operating\s+expenses|selling\s+and\s+distribution\s+expenses|perbelanjaan\s+(pentadbiran|operasi))\b/i, true),
  fs("finance_cost", /^\s*(finance\s+costs?|interest\s+expenses?|kos\s+kewangan)\b/i, true),
  fs("profit_before_tax", /^\s*((profit|loss|\(loss\)|profit\s*\/\s*\(loss\))\s+before\s+tax(ation)?|untung\s+sebelum\s+cukai)\b/i),
  fs("tax", /^\s*(tax(ation)?(\s+expense)?|income\s+tax\s+expense|cukai)\b(?=\s*(\d|\(|-|RM|$))/i, true),
  fs("net_profit", /^\s*((net\s+)?(profit|loss|\(loss\)|profit\s*\/\s*\(loss\))\s+(for|after)\s+(the\s+)?(financial\s+)?(year|period|tax(ation)?)|net\s+profit|untung\s+bersih)\b/i),
  fs("cash", /^\s*(cash\s+and\s+(bank\s+balances|cash\s+equivalents)|cash\s+at\s+bank(\s+and\s+in\s+hand)?|tunai\s+dan\s+baki\s+bank)\b/i),
  fs("trade_receivables", /^\s*(trade\s+receivables|trade\s+debtors|penghutang\s+perdagangan)\b/i),
  fs("inventory", /^\s*(inventories|inventory|stocks?|inventori)\b/i),
  fs("current_assets", /^\s*(total\s+current\s+assets|jumlah\s+aset\s+semasa)\b/i),
  fs("non_current_assets", /^\s*(total\s+non[\s-]*current\s+assets|jumlah\s+aset\s+bukan\s+semasa)\b/i),
  fs("total_assets", /^\s*(total\s+assets|jumlah\s+aset)\b(?!\s+(semasa|bukan))/i),
  fs("trade_payables", /^\s*(trade\s+payables|trade\s+creditors|pemiutang\s+perdagangan)\b/i),
  fs("current_liabilities", /^\s*(total\s+current\s+liabilities|jumlah\s+liabiliti\s+semasa)\b/i),
  fs("non_current_liabilities", /^\s*(total\s+non[\s-]*current\s+liabilities|jumlah\s+liabiliti\s+bukan\s+semasa)\b/i),
  fs("total_liabilities", /^\s*(total\s+liabilities|jumlah\s+liabiliti)\b(?!\s+(semasa|bukan))/i),
  fs("total_equity", /^\s*(total\s+equity|shareholders['’]?\s+funds|jumlah\s+ekuiti)\b/i),
  fs("operating_cash_flow", /^\s*net\s+cash.*operating\s+activities/i),
  fs("investing_cash_flow", /^\s*net\s+cash.*investing\s+activities/i),
  fs("financing_cash_flow", /^\s*net\s+cash.*financing\s+activities/i),
  fs("capex", /^\s*(purchase|acquisition)s?\s+of\s+property,?\s+plant\s+and\s+equipment/i, true),
];

const TOKEN = /\(?-?\s?(?:RM\s?)?\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?\)?-?|\(?-?\s?(?:RM\s?)?\d+(?:\.\d{1,2})?\)?-?/gi;

/** Parses "1,234.50", "(1,234)", "-1234", "1,234-" and "RM 1,234". Returns null for anything else. */
export function parseAmount(tok: string): number | null {
  let t = tok.replace(/\s/g, "").replace(/^RM/i, "");
  let neg = false;
  if (/^\(.*\)$/.test(t)) { neg = true; t = t.slice(1, -1); }
  t = t.replace(/^\(?/, "").replace(/\)?$/, "");
  if (t.endsWith("-")) { neg = true; t = t.slice(0, -1); }
  if (t.startsWith("-")) { neg = true; t = t.slice(1); }
  t = t.replace(/^RM/i, "");
  if (!/^\d{1,3}(,\d{3})*(\.\d{1,2})?$|^\d+(\.\d{1,2})?$/.test(t)) return null;
  const n = Number(t.replace(/,/g, ""));
  return Number.isFinite(n) ? (neg ? -n : n) : null;
}

function amountsIn(s: string, dropNoteRef: boolean): { value: number; text: string }[] {
  const out: { value: number; text: string }[] = [];
  for (const m of s.matchAll(TOKEN)) {
    if (s[(m.index ?? 0) + m[0].length] === "%") continue; // a rate such as "EPF 11%", not an amount
    const v = parseAmount(m[0]);
    if (v !== null) out.push({ value: v, text: m[0].trim() });
  }
  // "Revenue  4  4,620,000  4,200,000": a small bare integer before other amounts is a note reference.
  if (dropNoteRef && out.length >= 2 && /^\d{1,2}$/.test(out[0].text)) out.shift();
  return out;
}

function detect(text: string, rules: Rule[], opts: { fs: boolean; ocrConf: number | null; scale: number }): Candidate[] {
  const lines = text.split(/\r?\n/).map((l) => l.replace(/\s+/g, " ").trim());
  const found: Candidate[] = [];
  const done = new Set<string>();
  const usedLines = new Set<number>();
  const ocrFactor = opts.ocrConf === null ? 1 : Math.min(1, Math.max(0.3, opts.ocrConf / 100));

  for (const rule of rules) {
    if (done.has(rule.key)) continue;
    for (let i = 0; i < lines.length; i++) {
      if (usedLines.has(i)) continue;
      const line = lines[i];
      const m = rule.anywhere ? rule.re.exec(line) : line.match(rule.re);
      if (!m) continue;
      const after = line.slice((m.index ?? 0) + m[0].length);
      let amts = amountsIn(after, opts.fs);
      let raw = line;
      let conf = 0.9;
      if (!amts.length && i + 1 < lines.length && /^[\s\d,.()RMrm-]+$/.test(lines[i + 1])) {
        amts = amountsIn(lines[i + 1], opts.fs);
        raw = `${line} ⏎ ${lines[i + 1]}`;
        conf = 0.6;
      }
      if (!amts.length) continue;
      let v = amts[0].value * opts.scale;
      const notes: string[] = [];
      if (opts.fs && amts.length >= 2) notes.push("First amount on the line taken (normally the current year). Check the column.");
      if (rule.abs && v < 0) {
        v = Math.abs(v);
        notes.push("Shown in brackets as a deduction; entered as a positive amount.");
      }
      if (opts.scale !== 1) notes.push(`Statement is in RM'000; multiplied by ${opts.scale.toLocaleString("en-MY")}.`);
      const label = rule.multi ? `${rule.label}: ${line.slice(0, (m.index ?? 0) + m[0].length).trim()}` : rule.label;
      found.push({ key: rule.key, label, value: round2(v), kind: "money", raw, confidence: round2(conf * ocrFactor), note: notes.join(" ") || undefined });
      usedLines.add(i);
      if (!rule.multi) {
        done.add(rule.key);
        break;
      }
    }
  }
  return found;
}

const MONTHS = "jan(uary)?|feb(ruary)?|mar(ch)?|apr(il)?|may|jun(e)?|jul(y)?|aug(ust)?|sep(t(ember)?)?|oct(ober)?|nov(ember)?|dec(ember)?|januari|februari|mac|mei|julai|ogos|oktober|disember";

export function detectFields(text: string, category: DocCategory, ocrConfidence: number | null = null): Detection {
  const notes: string[] = [];
  const candidates: Candidate[] = [];
  if (!text.trim()) return { candidates, notes: ["No text could be read from this document."] };

  if (category === "payslip") {
    candidates.push(...detect(text, PAYSLIP, { fs: false, ocrConf: ocrConfidence, scale: 1 }));
    const pm = text.match(new RegExp(`(pay\\s*period|period|month|bulan|tempoh)\\s*[:\\-]?\\s*((${MONTHS})[a-z]*[\\s\\-/,]*\\d{4}|\\d{1,2}\\s*[/\\-]\\s*\\d{4})`, "i"));
    if (pm) candidates.push({ key: "pay_period", label: "Pay period", value: pm[2].trim(), kind: "text", raw: pm[0], confidence: 0.8 });
    const g = candidates.find((c) => c.key === "gross_pay")?.value as number | undefined;
    const n = candidates.find((c) => c.key === "net_pay")?.value as number | undefined;
    const d = candidates.find((c) => c.key === "total_deductions")?.value as number | undefined;
    if (g !== undefined && n !== undefined && n > g) notes.push("Net pay read as higher than gross pay. One of them is probably misread.");
    if (g !== undefined && n !== undefined && d !== undefined && Math.abs(g - d - n) > 1)
      notes.push(`Gross pay − total deductions (${round2(g - d)}) does not equal net pay (${n}). Check these three values.`);
    if (g !== undefined && n !== undefined && d !== undefined && Math.abs(g - d - n) <= 1)
      notes.push("Cross-check passed: gross pay − total deductions = net pay.");
    if (!candidates.some((c) => c.key === "net_pay")) notes.push("Net pay was not found. Enter it manually if needed.");
  } else if (category === "ea_form") {
    candidates.push(...detect(text, EA, { fs: false, ocrConf: ocrConfidence, scale: 1 }));
    notes.push("EA forms have many layouts; check each value against the form.");
  } else if (category === "bank_statement") {
    candidates.push(...detect(text, BANK, { fs: false, ocrConf: ocrConfidence, scale: 1 }));
    const pm = text.match(new RegExp(`(statement\\s+(date|period)|tarikh\\s+penyata)\\s*:?\\s*([^\\n]{4,40})`, "i"));
    if (pm) candidates.push({ key: "statement_period", label: "Statement date / period", value: pm[3].trim(), kind: "text", raw: pm[0], confidence: 0.7 });
    const v = (k: string) => candidates.find((c) => c.key === k)?.value as number | undefined;
    const [o, cr, db, cl] = [v("opening_balance"), v("total_credits"), v("total_debits"), v("closing_balance")];
    if (o !== undefined && cr !== undefined && db !== undefined && cl !== undefined)
      notes.push(Math.abs(o + cr - Math.abs(db) - cl) <= 1 ? "Cross-check passed: opening + credits − debits = closing." : "Opening + credits − debits does not equal the closing balance. Check the values.");
  } else if (FS_CATEGORIES.includes(category)) {
    const scale = /RM\s*['’]\s*000|RM\s*000\b|in\s+thousands/i.test(text) ? 1000 : 1;
    if (scale !== 1) notes.push("The statement appears to be presented in RM'000. Values have been multiplied by 1,000. Please confirm.");
    candidates.push(...detect(text, FINANCIALS, { fs: true, ocrConf: ocrConfidence, scale }));
    const ye = text.match(/(?:year|period)\s+ended\s+(\d{1,2}\s+[a-z]+\s+\d{4})|as\s+at\s+(\d{1,2}\s+[a-z]+\s+\d{4})/i);
    if (ye) candidates.unshift({ key: "period_end_text", label: "Financial period end (as written)", value: (ye[1] ?? ye[2]).trim(), kind: "text", raw: ye[0], confidence: 0.8 });
  } else if (category === "ctos" || category === "ccris") {
    const sm = text.match(/(ctos\s*score|credit\s*score|skor(\s+ctos)?)\D{0,20}?\b([3-8]\d{2})\b/i);
    if (sm) {
      const s = Number(sm[3]);
      if (s >= 300 && s <= 850) candidates.push({ key: "ctos_score", label: "CTOS score", value: String(s), kind: "text", raw: sm[0], confidence: 0.8 });
    }
    const lines = text.split(/\r?\n/);
    const hits: [RegExp, string][] = [
      [/bankrupt|kebankrapan|muflis/i, "bankruptcy"],
      [/\b(legal\s+(action|status|case)|litigation|summons|writ|saman)\b/i, "legal action / litigation"],
      [/special\s+attention/i, "Special Attention Account"],
      [/\bakpk\b|restructur|reschedul/i, "restructuring / AKPK"],
      [/dishonou?red\s+cheque|dcheq/i, "dishonoured cheques"],
    ];
    for (const [re, what] of hits) {
      const n = lines.filter((l) => re.test(l)).length;
      if (n) notes.push(`The report mentions "${what}" on ${n} line(s). Read those sections: a heading alone does not mean there is a record.`);
    }
    const conduct = lines.filter((l) => /(\b\d\b[\s,]+){11}\b\d\b/.test(l)).length;
    if (conduct) notes.push(`${conduct} line(s) look like 12-month repayment conduct. Enter each facility on the case's Credit report tab.`);
    notes.push("Credit reports are not filled in automatically. Use the text here to enter the report on the Credit report tab.");
  } else {
    notes.push("No automatic field detection for this document type yet. The text is kept for reference.");
  }
  if (category !== "other" && !candidates.length) notes.push("No recognisable fields were found. You can still enter the figures manually.");
  return { candidates, notes };
}
