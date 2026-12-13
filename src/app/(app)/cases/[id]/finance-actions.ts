"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { get, newId, run, NOW } from "@/lib/db";
import { audit } from "@/lib/audit";
import { money, str } from "@/lib/format";
import { COMMITMENT_LABEL, INCOME_LABEL } from "@/engine/dsr";
import { ENGINE_VERSION } from "@/engine/money";
import { loadCaseFinance } from "@/lib/case-finance";
import { getRuleSet } from "@/lib/rules";

const enc = encodeURIComponent;
const back = (caseId: string, q: string) => redirect(`/cases/${caseId}/dsr?${q}`);

function ensureCase(caseId: string) {
  if (!get("SELECT 1 AS x FROM cases WHERE id = ?", caseId)) redirect(`/cases?error=${enc("Case not found")}`);
}
function touch(caseId: string) {
  run(`UPDATE cases SET updated_at = ${NOW} WHERE id = ?`, caseId);
  revalidatePath(`/cases/${caseId}/dsr`);
}

export async function addIncome(caseId: string, form: FormData) {
  await requireUser();
  ensureCase(caseId);
  let err: string | null = null;
  try {
    const type = str(form, "income_type");
    if (!type || !(type in INCOME_LABEL)) throw new Error("Choose an income type");
    const gross = money(form, "gross_monthly", "Gross monthly");
    const net = money(form, "net_monthly", "Net monthly");
    if (gross === null && net === null) throw new Error("Enter at least the gross or the net monthly amount");
    if ((gross ?? 0) < 0 || (net ?? 0) < 0) throw new Error("Amounts cannot be negative");
    const id = newId();
    run("INSERT INTO incomes (id, case_id, income_type, description, gross_monthly, net_monthly) VALUES (?,?,?,?,?,?)",
      id, caseId, type, str(form, "description"), gross, net);
    audit("income", id, "create", { case_id: caseId, type, gross, net });
    touch(caseId);
  } catch (e) {
    err = (e as Error).message;
  }
  back(caseId, err ? `error=${enc(err)}` : `ok=${enc("Income added")}`);
}

export async function deleteIncome(caseId: string, incomeId: string) {
  await requireUser();
  run("DELETE FROM incomes WHERE id = ? AND case_id = ?", incomeId, caseId);
  audit("income", incomeId, "delete", { case_id: caseId });
  touch(caseId);
  back(caseId, `ok=${enc("Income line removed")}`);
}

export async function addCommitment(caseId: string, form: FormData) {
  await requireUser();
  ensureCase(caseId);
  let err: string | null = null;
  try {
    const type = str(form, "commitment_type");
    if (!type || !(type in COMMITMENT_LABEL)) throw new Error("Choose a commitment type");
    const inst = money(form, "monthly_instalment", "Monthly instalment");
    const bal = money(form, "outstanding_balance", "Outstanding balance");
    const limit = money(form, "credit_limit", "Credit limit");
    if (inst === null && bal === null) throw new Error("Enter the monthly instalment (or, for credit cards, the outstanding balance)");
    if ((inst ?? 0) < 0 || (bal ?? 0) < 0 || (limit ?? 0) < 0) throw new Error("Amounts cannot be negative");
    const id = newId();
    run(
      `INSERT INTO commitments (id, case_id, commitment_type, lender, monthly_instalment, outstanding_balance, credit_limit, to_be_settled)
       VALUES (?,?,?,?,?,?,?,?)`,
      id, caseId, type, str(form, "lender"), inst, bal, limit, form.get("to_be_settled") === "on",
    );
    audit("commitment", id, "create", { case_id: caseId, type, inst, bal });
    touch(caseId);
  } catch (e) {
    err = (e as Error).message;
  }
  back(caseId, err ? `error=${enc(err)}` : `ok=${enc("Commitment added")}`);
}

export async function deleteCommitment(caseId: string, commitmentId: string) {
  await requireUser();
  run("DELETE FROM commitments WHERE id = ? AND case_id = ?", commitmentId, caseId);
  audit("commitment", commitmentId, "delete", { case_id: caseId });
  touch(caseId);
  back(caseId, `ok=${enc("Commitment removed")}`);
}

export async function toggleSettled(caseId: string, commitmentId: string) {
  await requireUser();
  run(`UPDATE commitments SET to_be_settled = 1 - to_be_settled, updated_at = ${NOW} WHERE id = ? AND case_id = ?`, commitmentId, caseId);
  audit("commitment", commitmentId, "toggle_settled", { case_id: caseId });
  touch(caseId);
  back(caseId, `ok=${enc("Commitment updated")}`);
}

export async function setRuleSet(caseId: string, form: FormData) {
  await requireUser();
  const id = str(form, "dsr_rule_set_id");
  if (!id || !getRuleSet(id)) back(caseId, `error=${enc("Choose a valid rule set")}`);
  run(`UPDATE cases SET dsr_rule_set_id = ?, updated_at = ${NOW} WHERE id = ?`, id, caseId);
  audit("case", caseId, "set_rule_set", { dsr_rule_set_id: id });
  revalidatePath(`/cases/${caseId}/dsr`);
  back(caseId, `ok=${enc("Rule set changed. Results recalculated.")}`);
}

/** Freezes the exact inputs, rules and results into analysis history. */
export async function saveDsrAnalysis(caseId: string, form: FormData) {
  await requireUser();
  const f = loadCaseFinance(caseId);
  if (!f || !f.dsr || !f.rules) back(caseId, `error=${enc("Nothing to save: no rule set or case found")}`);
  const { c, incomes, commitments, rules, loan, dsr } = f!;
  const id = newId();
  run(
    `INSERT INTO analyses (id, case_id, analysis_type, engine_version, inputs, assumptions, results, flags, label)
     VALUES (?, ?, 'dsr', ?, ?, ?, ?, ?, ?)`,
    id,
    caseId,
    ENGINE_VERSION,
    JSON.stringify({
      incomes,
      commitments,
      loan: { requested_amount: c.requested_amount, tenure_months: c.tenure_months, rate_percent: c.rate_percent, rate_method: c.rate_method },
    }),
    JSON.stringify({ rule_set: rules }),
    JSON.stringify({ dsr: { ...dsr!, flags: undefined }, loan }),
    JSON.stringify(dsr!.flags),
    str(form, "label"),
  );
  audit("analysis", id, "create", { case_id: caseId, type: "dsr" });
  run(`UPDATE cases SET updated_at = ${NOW} WHERE id = ?`, caseId);
  redirect(`/cases/${caseId}/history/${id}?ok=${enc("Analysis saved to history")}`);
}
