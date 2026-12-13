import "server-only";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { all, dataDir, get } from "./db";
import type { Case, Company, Customer } from "./types";
import { loadCaseFinance } from "./case-finance";
import { loadSme } from "./sme-data";
import { loadCredit } from "./credit-data";
import { buildReportDoc, maskIc, type Lang, type ReportDoc, type ReportModel, type ReportOptions } from "@/engine/report";

export type ReportVersionRow = {
  id: string;
  case_id: string;
  version: number;
  language: Lang;
  content: string;
  options: string;
  pdf_path: string | null;
  sha256: string | null;
  size_bytes: number | null;
  created_at: string;
};

export function reportsRoot(): string {
  return path.join(dataDir(), "reports");
}

/** Resolves a stored relative path inside the reports folder (never outside it). */
export function reportFilePath(rel: string): string {
  const root = path.resolve(reportsRoot());
  const p = path.resolve(root, rel);
  if (!p.startsWith(root + path.sep)) throw new Error("Invalid report path");
  return p;
}

export function deleteReportFile(rel: string | null) {
  if (!rel) return;
  try {
    fs.rmSync(reportFilePath(rel), { force: true });
  } catch {
    /* already gone */
  }
}

/** Gathers the live, saved data for a case into a report model. Only confirmed / entered data is used. */
export function buildModel(caseId: string, o: { showFullIc: boolean; notesEn: string | null; notesZh: string | null; version: number; now?: Date }): ReportModel | null {
  const fin = loadCaseFinance(caseId);
  if (!fin) return null;
  const c: Case = fin.c;
  const cu = get<Customer>("SELECT * FROM customers WHERE id = ?", c.customer_id)!;
  const co = c.company_id ? get<Company>("SELECT * FROM companies WHERE id = ?", c.company_id) : undefined;
  const sme = c.case_type === "sme_financing" ? loadSme(caseId) : null;
  const credit = loadCredit(caseId);
  const docs = get<{ total: number; reviewed: number; pending: number }>(
    `SELECT COUNT(*) AS total, SUM(processing_status = 'reviewed') AS reviewed, SUM(processing_status IN ('extracted','uploaded','extracting')) AS pending
     FROM documents WHERE case_id = ?`, caseId)!;

  return {
    generatedAt: (o.now ?? new Date()).toISOString(),
    version: o.version,
    synthetic: !!(c.is_synthetic || cu.is_synthetic),
    customer: {
      name: cu.full_name,
      idMasked: o.showFullIc ? cu.ic_number : maskIc(cu.ic_number),
      employer: cu.employer_name,
      jobTitle: cu.job_title,
      employmentType: cu.employment_type,
      employmentStart: cu.employment_start,
    },
    company: co ? { name: co.company_name, ssm: co.ssm_reg_no, entityType: co.entity_type, industry: co.industry, incorporated: co.date_incorporated } : null,
    case: {
      ref: c.reference_code, type: c.case_type, purpose: c.purpose, bank: c.bank_name, amount: c.requested_amount,
      tenureMonths: c.tenure_months, ratePct: c.rate_percent, method: c.rate_method,
    },
    loan: fin.loan,
    dsr: fin.dsr && fin.rules ? { result: fin.dsr, ruleName: fin.rules.name, incomeBasis: fin.rules.income_basis } : null,
    sme: sme && sme.periods.length ? sme.result : null,
    credit: credit.map((r) => ({
      bureau: r.row.bureau, subject: r.row.subject, reportDate: r.row.report_date, score: r.row.score, band: r.result.band,
      totals: r.result.totals, worstArrears: r.result.worstArrears, revolvingUtilisationPct: r.result.revolvingUtilisationPct,
      facilities: r.result.facilities, flags: r.result.flags,
    })),
    documents: { total: docs.total ?? 0, reviewed: docs.reviewed ?? 0, pending: docs.pending ?? 0 },
    notes: { en: o.notesEn, zh: o.notesZh },
  };
}

export function nextVersion(caseId: string): number {
  return (get<{ v: number | null }>("SELECT MAX(version) AS v FROM report_versions WHERE case_id = ?", caseId)?.v ?? 0) + 1;
}

export function reportFileName(ref: string, version: number, lang: Lang): string {
  const tag = lang === "en" ? "EN" : lang === "zh" ? "ZH" : "EN-ZH";
  return `${ref.replace(/[^A-Za-z0-9-]/g, "")}_v${version}_${tag}.pdf`;
}

export function listReports(caseId: string): ReportVersionRow[] {
  return all<ReportVersionRow>("SELECT * FROM report_versions WHERE case_id = ? ORDER BY version DESC, language", caseId);
}

export function writeReportPdf(rel: string, buf: Buffer): { sha256: string } {
  const p = reportFilePath(rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, buf, { flag: "wx" });
  return { sha256: crypto.createHash("sha256").update(buf).digest("hex") };
}

export type { ReportDoc, ReportOptions, Lang };
export { buildReportDoc };
