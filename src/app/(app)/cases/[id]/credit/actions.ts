"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { get, newId, run, NOW } from "@/lib/db";
import { audit } from "@/lib/audit";
import { money, num, str } from "@/lib/format";
import { FACILITY_TYPES, parseConduct } from "@/engine/credit";
import { ENGINE_VERSION } from "@/engine/money";
import { loadCredit } from "@/lib/credit-data";

const enc = encodeURIComponent;
const back = (caseId: string, q: string, anchor = ""): never => redirect(`/cases/${caseId}/credit?${q}${anchor}`);

function intOrNull(form: FormData, key: string, label: string, min: number, max: number): number | null {
  const n = num(form, key, label);
  if (n === null) return null;
  if (!Number.isInteger(n) || n < min || n > max) throw new Error(`${label} must be a whole number from ${min} to ${max}`);
  return n;
}

function triState(form: FormData, key: string): number | null {
  const v = str(form, key);
  return v === "yes" ? 1 : v === "no" ? 0 : null;
}

function reportFields(form: FormData) {
  const bureau = str(form, "bureau");
  if (bureau !== "ctos" && bureau !== "ccris") throw new Error("Choose CTOS or CCRIS");
  const subject = str(form, "subject");
  if (subject !== "individual" && subject !== "company") throw new Error("Choose who the report is for");
  const date = str(form, "report_date");
  if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("Report date is not a valid date");
  return {
    bureau,
    subject,
    report_date: date,
    score: intOrNull(form, "score", "CTOS score", 300, 850),
    bankruptcy: triState(form, "bankruptcy"),
    legal_cases: intOrNull(form, "legal_cases", "Legal cases", 0, 999),
    dishonoured_cheques: intOrNull(form, "dishonoured_cheques", "Dishonoured cheques", 0, 999),
    enquiries_12m: intOrNull(form, "enquiries_12m", "Credit enquiries in 12 months", 0, 999),
    notes: str(form, "notes")?.slice(0, 2000) ?? null,
    document_id: str(form, "document_id"),
  };
}

export async function addReport(caseId: string, form: FormData) {
  await requireUser();
  let err: string | null = null;
  let id = "";
  try {
    if (!get("SELECT 1 AS x FROM cases WHERE id = ?", caseId)) throw new Error("Case not found");
    const f = reportFields(form);
    if (f.document_id && !get("SELECT 1 AS x FROM documents WHERE id = ? AND case_id = ?", f.document_id, caseId)) throw new Error("Linked document not found");
    id = newId();
    run(
      `INSERT INTO credit_reports (id, case_id, document_id, bureau, subject, report_date, score, bankruptcy, legal_cases, dishonoured_cheques, enquiries_12m, notes, confirmed)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,1)`,
      id, caseId, f.document_id, f.bureau, f.subject, f.report_date, f.score, f.bankruptcy, f.legal_cases, f.dishonoured_cheques, f.enquiries_12m, f.notes,
    );
    run(`UPDATE cases SET updated_at = ${NOW} WHERE id = ?`, caseId);
    audit("credit_report", id, "create", { case_id: caseId, bureau: f.bureau, subject: f.subject });
  } catch (e) {
    err = (e as Error).message;
  }
  revalidatePath(`/cases/${caseId}/credit`);
  back(caseId, err ? `error=${enc(err)}` : `ok=${enc("Credit report added. Now add each facility listed in it.")}`, id ? `#r-${id}` : "");
}

export async function updateReport(caseId: string, reportId: string, form: FormData) {
  await requireUser();
  let err: string | null = null;
  try {
    const f = reportFields(form);
    const res = run(
      `UPDATE credit_reports SET bureau = ?, subject = ?, report_date = ?, score = ?, bankruptcy = ?, legal_cases = ?, dishonoured_cheques = ?, enquiries_12m = ?, notes = ?, updated_at = ${NOW}
       WHERE id = ? AND case_id = ?`,
      f.bureau, f.subject, f.report_date, f.score, f.bankruptcy, f.legal_cases, f.dishonoured_cheques, f.enquiries_12m, f.notes, reportId, caseId,
    );
    if (res.changes === 0) throw new Error("Credit report not found");
    audit("credit_report", reportId, "update", { case_id: caseId });
  } catch (e) {
    err = (e as Error).message;
  }
  revalidatePath(`/cases/${caseId}/credit`);
  back(caseId, err ? `error=${enc(err)}` : `ok=${enc("Credit report details saved")}`, `#r-${reportId}`);
}

export async function deleteReport(caseId: string, reportId: string) {
  await requireUser();
  run("DELETE FROM credit_reports WHERE id = ? AND case_id = ?", reportId, caseId);
  audit("credit_report", reportId, "delete", { case_id: caseId });
  revalidatePath(`/cases/${caseId}/credit`);
  back(caseId, `ok=${enc("Credit report and its facilities deleted")}`);
}

export async function addCreditFacility(caseId: string, reportId: string, form: FormData) {
  await requireUser();
  let err: string | null = null;
  try {
    if (!get("SELECT 1 AS x FROM credit_reports WHERE id = ? AND case_id = ?", reportId, caseId)) throw new Error("Credit report not found");
    const type = str(form, "facility_type");
    if (!type || !(type in FACILITY_TYPES)) throw new Error("Choose the facility type");
    const limit = money(form, "limit_amount", "Limit");
    const outstanding = money(form, "outstanding", "Outstanding");
    const instalment = money(form, "instalment", "Instalment");
    if ([limit, outstanding, instalment].some((v) => v !== null && v < 0)) throw new Error("Amounts cannot be negative");
    const conduct = str(form, "conduct_12m");
    const parsed = parseConduct(conduct);
    if (conduct && !parsed.valid) throw new Error(`12-month conduct "${conduct}" is not valid. Use up to 12 digits, most recent first, e.g. 000100000000 (use - for a month with no data).`);
    const known = parsed.values.filter((v): v is number => v !== null);
    const id = newId();
    run(
      `INSERT INTO credit_facilities (id, credit_report_id, lender, facility_type, limit_amount, outstanding, instalment, conduct_12m, max_arrears_months, special_attention, legal_action, restructured)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
      id, reportId, str(form, "lender"), type, limit, outstanding, instalment, conduct, known.length ? Math.max(...known) : null,
      form.get("special_attention") === "on", form.get("legal_action") === "on", form.get("restructured") === "on",
    );
    audit("credit_facility", id, "create", { report_id: reportId, type });
  } catch (e) {
    err = (e as Error).message;
  }
  revalidatePath(`/cases/${caseId}/credit`);
  back(caseId, err ? `error=${enc(err)}` : `ok=${enc("Facility added")}`, `#r-${reportId}`);
}

export async function deleteCreditFacility(caseId: string, reportId: string, facilityId: string) {
  await requireUser();
  if (get("SELECT 1 AS x FROM credit_reports WHERE id = ? AND case_id = ?", reportId, caseId))
    run("DELETE FROM credit_facilities WHERE id = ? AND credit_report_id = ?", facilityId, reportId);
  audit("credit_facility", facilityId, "delete", { report_id: reportId });
  revalidatePath(`/cases/${caseId}/credit`);
  back(caseId, `ok=${enc("Facility removed")}`, `#r-${reportId}`);
}

export async function saveCreditAnalysis(caseId: string, form: FormData) {
  await requireUser();
  const reports = loadCredit(caseId);
  if (!reports.length) back(caseId, `error=${enc("Add a credit report before saving")}`);
  const id = newId();
  run(
    `INSERT INTO analyses (id, case_id, analysis_type, engine_version, inputs, assumptions, results, flags, label) VALUES (?, ?, 'credit', ?, ?, ?, ?, ?, ?)`,
    id, caseId, ENGINE_VERSION,
    JSON.stringify(reports.map((r) => r.input)),
    JSON.stringify({ note: "Bands are rule-of-thumb summaries (not a bank decision). CTOS score below 600, 70%/90% revolving usage and 6+ enquiries are thresholds of thumb." }),
    JSON.stringify({ credit: reports.map((r) => ({ bureau: r.row.bureau, subject: r.row.subject, report_date: r.row.report_date, score: r.row.score, band: r.result.band, totals: r.result.totals, worstArrears: r.result.worstArrears, revolvingUtilisationPct: r.result.revolvingUtilisationPct })) }),
    JSON.stringify(reports.flatMap((r) => r.result.flags)),
    str(form, "label"),
  );
  audit("analysis", id, "create", { case_id: caseId, type: "credit" });
  redirect(`/cases/${caseId}/history/${id}?ok=${enc("Credit analysis saved to history")}`);
}
