"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { randomBytes } from "node:crypto";
import { requireUser } from "@/lib/auth";
import { get, newId, run, tx, NOW } from "@/lib/db";
import { audit } from "@/lib/audit";
import { money, num, str } from "@/lib/format";
import { CASE_STATUSES, CASE_TYPES, RATE_METHODS, type CaseType } from "@/lib/constants";

const enc = encodeURIComponent;

function makeReference(type: CaseType) {
  const d = new Date();
  const yymm = `${String(d.getFullYear()).slice(2)}${String(d.getMonth() + 1).padStart(2, "0")}`;
  return `${type === "sme_financing" ? "SME" : "PL"}-${yymm}-${randomBytes(2).toString("hex").toUpperCase()}`;
}

function loanFields(form: FormData, customerId: string) {
  const amount = money(form, "requested_amount", "Requested amount");
  if (amount !== null && amount < 0) throw new Error("Requested amount cannot be negative");
  const tenure = num(form, "tenure_months", "Tenure");
  if (tenure !== null && (!Number.isInteger(tenure) || tenure < 1 || tenure > 480))
    throw new Error("Tenure must be a whole number of months between 1 and 480");
  const rate = num(form, "rate_percent", "Rate");
  if (rate !== null && (rate < 0 || rate > 100)) throw new Error("Rate must be between 0 and 100%");
  const method = str(form, "rate_method");
  if (method && !(method in RATE_METHODS)) throw new Error("Invalid rate method");
  const companyId = str(form, "company_id");
  if (companyId && !get("SELECT 1 AS x FROM companies WHERE id = ? AND customer_id = ?", companyId, customerId))
    throw new Error("Selected company does not belong to this customer");
  const followUp = str(form, "next_follow_up");
  if (followUp && !/^\d{4}-\d{2}-\d{2}$/.test(followUp)) throw new Error("Follow-up date is invalid");
  return {
    company_id: companyId,
    requested_amount: amount,
    tenure_months: tenure,
    rate_percent: rate,
    rate_method: method,
    purpose: str(form, "purpose"),
    bank_name: str(form, "bank_name"),
    next_follow_up: followUp,
    notes: str(form, "notes"),
  };
}

export async function createCase(customerId: string, form: FormData) {
  await requireUser();
  const id = newId();
  let err: string | null = null;
  try {
    if (!get("SELECT 1 AS x FROM customers WHERE id = ?", customerId)) throw new Error("Customer not found");
    const type = str(form, "case_type") as CaseType | null;
    if (!type || !CASE_TYPES.includes(type)) throw new Error("Choose a case type");
    const f = loanFields(form, customerId);
    if (type === "sme_financing" && !f.company_id)
      throw new Error("SME financing cases need a company. Add the company first, then select it.");
    tx(() => {
      const cols = Object.keys(f);
      run(
        `INSERT INTO cases (id, customer_id, case_type, reference_code, ${cols.join(", ")})
         VALUES (?, ?, ?, ?, ${cols.map(() => "?").join(", ")})`,
        id,
        customerId,
        type,
        makeReference(type),
        ...Object.values(f),
      );
      run("INSERT INTO case_status_history (id, case_id, from_status, to_status, note) VALUES (?, ?, NULL, 'lead', 'Case created')", newId(), id);
      audit("case", id, "create", { case_type: type });
    });
  } catch (e) {
    err = (e as Error).message;
  }
  if (err) redirect(`/customers/${customerId}?error=${enc(err)}`);
  revalidatePath(`/customers/${customerId}`);
  redirect(`/cases/${id}?ok=${enc("Case created")}`);
}

export async function updateCase(caseId: string, form: FormData) {
  await requireUser();
  let err: string | null = null;
  try {
    const existing = get<{ case_type: string; customer_id: string }>("SELECT case_type, customer_id FROM cases WHERE id = ?", caseId);
    if (!existing) throw new Error("Case not found");
    const f = loanFields(form, existing.customer_id);
    if (existing.case_type === "sme_financing" && !f.company_id) throw new Error("SME financing cases need a company");
    run(
      `UPDATE cases SET ${Object.keys(f).map((k) => `${k} = ?`).join(", ")}, updated_at = ${NOW} WHERE id = ?`,
      ...Object.values(f),
      caseId,
    );
    audit("case", caseId, "update", f);
  } catch (e) {
    err = (e as Error).message;
  }
  revalidatePath(`/cases/${caseId}`);
  redirect(`/cases/${caseId}?${err ? `error=${enc(err)}` : `ok=${enc("Case details saved")}`}`);
}

export async function changeStatus(caseId: string, form: FormData) {
  await requireUser();
  const to = str(form, "status");
  const note = str(form, "note");
  if (!to || !(CASE_STATUSES as readonly string[]).includes(to)) redirect(`/cases/${caseId}?error=${enc("Invalid status")}`);
  const c = get<{ status: string }>("SELECT status FROM cases WHERE id = ?", caseId);
  if (!c) redirect(`/cases?error=${enc("Case not found")}`);
  if (c.status === to) redirect(`/cases/${caseId}?error=${enc("Case is already in that status")}`);
  tx(() => {
    run(`UPDATE cases SET status = ?, updated_at = ${NOW} WHERE id = ?`, to, caseId);
    run("INSERT INTO case_status_history (id, case_id, from_status, to_status, note) VALUES (?, ?, ?, ?, ?)", newId(), caseId, c.status, to, note);
    audit("case", caseId, "status_change", { from: c.status, to, note });
  });
  revalidatePath(`/cases/${caseId}`);
  revalidatePath("/");
  redirect(`/cases/${caseId}?ok=${enc("Status updated")}`);
}

export async function deleteCase(caseId: string) {
  await requireUser();
  const c = get<{ customer_id: string; reference_code: string }>("SELECT customer_id, reference_code FROM cases WHERE id = ?", caseId);
  if (!c) redirect(`/cases?error=${enc("Case not found")}`);
  run("DELETE FROM cases WHERE id = ?", caseId);
  audit("case", caseId, "delete", { reference_code: c.reference_code });
  revalidatePath("/cases");
  redirect(`/customers/${c.customer_id}?ok=${enc(`Case ${c.reference_code} deleted`)}`);
}
