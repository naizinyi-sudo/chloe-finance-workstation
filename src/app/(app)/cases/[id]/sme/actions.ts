"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { get, newId, run, NOW } from "@/lib/db";
import { audit } from "@/lib/audit";
import { money, num, str } from "@/lib/format";
import { SME_FIELDS, type Statement } from "@/engine/sme";
import { COMMITMENT_LABEL } from "@/engine/dsr";
import { ENGINE_VERSION } from "@/engine/money";
import { loadSme } from "@/lib/sme-data";

const enc = encodeURIComponent;
const toSme = (caseId: string, q: string): never => redirect(`/cases/${caseId}/sme?${q}`);

function periodHeader(form: FormData) {
  const end = str(form, "period_end");
  if (!end || !/^\d{4}-\d{2}-\d{2}$/.test(end)) throw new Error("Enter the financial period end date");
  const months = num(form, "period_months", "Period length");
  if (months === null || !Number.isInteger(months) || months < 1 || months > 24) throw new Error("Period length must be 1–24 months");
  return { period_end: end, period_months: months, audited: form.get("audited") === "on" };
}

export async function addPeriod(caseId: string, form: FormData) {
  await requireUser();
  let id: string | null = null;
  let err: string | null = null;
  try {
    const c = get<{ company_id: string | null }>("SELECT company_id FROM cases WHERE id = ?", caseId);
    if (!c) throw new Error("Case not found");
    const h = periodHeader(form);
    if (get("SELECT 1 AS x FROM financial_statements WHERE case_id = ? AND period_end = ?", caseId, h.period_end))
      throw new Error(`A period ending ${h.period_end} already exists for this case`);
    id = newId();
    run("INSERT INTO financial_statements (id, case_id, company_id, period_end, period_months, audited, data) VALUES (?,?,?,?,?,?, '{}')",
      id, caseId, c.company_id, h.period_end, h.period_months, h.audited);
    audit("financial_statement", id, "create", { case_id: caseId, ...h });
  } catch (e) {
    err = (e as Error).message;
  }
  if (err) toSme(caseId, `error=${enc(err)}`);
  redirect(`/cases/${caseId}/sme/${id}?ok=${enc("Period created. Enter the figures below.")}`);
}

export async function savePeriod(caseId: string, periodId: string, form: FormData) {
  await requireUser();
  let err: string | null = null;
  try {
    const h = periodHeader(form);
    if (get("SELECT 1 AS x FROM financial_statements WHERE case_id = ? AND period_end = ? AND id <> ?", caseId, h.period_end, periodId))
      throw new Error(`Another period ending ${h.period_end} already exists`);
    const data: Statement = {};
    for (const f of SME_FIELDS) {
      const v = money(form, f.key, f.label);
      if (v === null) continue; // blank = not provided (never zero)
      if (v < 0 && !f.signed) throw new Error(`${f.label} cannot be negative`);
      data[f.key] = v;
    }
    const res = run(
      `UPDATE financial_statements SET period_end = ?, period_months = ?, audited = ?, data = ?, updated_at = ${NOW} WHERE id = ? AND case_id = ?`,
      h.period_end, h.period_months, h.audited, JSON.stringify(data), periodId, caseId,
    );
    if (res.changes === 0) throw new Error("Period not found");
    run(`UPDATE cases SET updated_at = ${NOW} WHERE id = ?`, caseId);
    audit("financial_statement", periodId, "update", { case_id: caseId, fields: Object.keys(data).length });
  } catch (e) {
    err = (e as Error).message;
  }
  revalidatePath(`/cases/${caseId}/sme`);
  if (err) redirect(`/cases/${caseId}/sme/${periodId}?error=${enc(err)}`);
  toSme(caseId, `ok=${enc("Financial statements saved. Ratios recalculated.")}`);
}

export async function deletePeriod(caseId: string, periodId: string) {
  await requireUser();
  run("DELETE FROM financial_statements WHERE id = ? AND case_id = ?", periodId, caseId);
  audit("financial_statement", periodId, "delete", { case_id: caseId });
  revalidatePath(`/cases/${caseId}/sme`);
  toSme(caseId, `ok=${enc("Financial period deleted")}`);
}

export async function addFacility(caseId: string, form: FormData) {
  await requireUser();
  let err: string | null = null;
  try {
    const type = str(form, "commitment_type");
    if (!type || !(type in COMMITMENT_LABEL)) throw new Error("Choose a facility type");
    const inst = money(form, "monthly_instalment", "Monthly instalment");
    const bal = money(form, "outstanding_balance", "Outstanding balance");
    const limit = money(form, "credit_limit", "Limit");
    if (inst === null && bal === null && limit === null) throw new Error("Enter at least the monthly instalment, outstanding balance or limit");
    if ((inst ?? 0) < 0 || (bal ?? 0) < 0 || (limit ?? 0) < 0) throw new Error("Amounts cannot be negative");
    const id = newId();
    run(
      `INSERT INTO commitments (id, case_id, party, commitment_type, lender, monthly_instalment, outstanding_balance, credit_limit, to_be_settled)
       VALUES (?, ?, 'company', ?, ?, ?, ?, ?, 0)`,
      id, caseId, type, str(form, "lender"), inst, bal, limit,
    );
    audit("company_facility", id, "create", { case_id: caseId, type, inst });
  } catch (e) {
    err = (e as Error).message;
  }
  revalidatePath(`/cases/${caseId}/sme`);
  toSme(caseId, err ? `error=${enc(err)}` : `ok=${enc("Company facility added")}`);
}

export async function deleteFacility(caseId: string, facilityId: string) {
  await requireUser();
  run("DELETE FROM commitments WHERE id = ? AND case_id = ? AND party = 'company'", facilityId, caseId);
  audit("company_facility", facilityId, "delete", { case_id: caseId });
  revalidatePath(`/cases/${caseId}/sme`);
  toSme(caseId, `ok=${enc("Company facility removed")}`);
}

export async function saveSmeAnalysis(caseId: string, form: FormData) {
  await requireUser();
  const s = loadSme(caseId);
  if (!s) redirect(`/cases?error=${enc("Case not found")}`);
  if (!s.periods.length) toSme(caseId, `error=${enc("Enter at least one financial period before saving")}`);
  const id = newId();
  run(
    `INSERT INTO analyses (id, case_id, analysis_type, engine_version, inputs, assumptions, results, flags, label)
     VALUES (?, ?, 'sme_ratios', ?, ?, ?, ?, ?, ?)`,
    id, caseId, ENGINE_VERSION,
    JSON.stringify({ periods: s.periods, facilities: s.facilities, loan: s.loan?.input ?? null }),
    JSON.stringify({ note: "Rule-of-thumb thresholds (not bank policy); P&L and cash flow annualised for periods not 12 months." }),
    JSON.stringify({ periods: s.result.periods, dscr: s.result.dscr, loan: s.loan }),
    JSON.stringify(s.result.flags),
    str(form, "label"),
  );
  audit("analysis", id, "create", { case_id: caseId, type: "sme_ratios" });
  run(`UPDATE cases SET updated_at = ${NOW} WHERE id = ?`, caseId);
  redirect(`/cases/${caseId}/history/${id}?ok=${enc("SME analysis saved to history")}`);
}
