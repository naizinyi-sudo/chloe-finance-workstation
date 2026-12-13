"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { newId, run, NOW } from "@/lib/db";
import { audit } from "@/lib/audit";
import { str } from "@/lib/format";
import { ENGINE_VERSION } from "@/engine/money";
import { loanSummary, validateLoan, type LoanInput, type RateMethod } from "@/engine/loan";
import { computeDsr } from "@/engine/dsr";
import { loadCaseFinance } from "@/lib/case-finance";

const enc = encodeURIComponent;

function readLoan(form: FormData): LoanInput {
  const l = {
    principal: Number(form.get("amount")),
    annualRatePct: Number(form.get("rate")),
    tenureMonths: Number(form.get("tenure")),
    method: String(form.get("method")) as RateMethod,
  };
  const e = validateLoan(l);
  if (e.length) throw new Error(e.join("; "));
  return l;
}

const qs = (l: LoanInput) => `amount=${l.principal}&rate=${l.annualRatePct}&tenure=${l.tenureMonths}&method=${l.method}`;

export async function saveSimulation(caseId: string, form: FormData) {
  await requireUser();
  let l: LoanInput;
  try {
    l = readLoan(form);
  } catch (e) {
    redirect(`/cases/${caseId}/simulate?error=${enc((e as Error).message)}`);
  }
  const f = loadCaseFinance(caseId);
  if (!f) redirect(`/cases?error=${enc("Case not found")}`);
  const summary = loanSummary(l);
  const dsr = f.rules && f.incomes.length
    ? computeDsr({
        rules: f.rules,
        newInstalment: summary.instalment,
        incomes: f.incomes,
        commitments: f.commitments.map((k) => ({ ...k, to_be_settled: !!k.to_be_settled })),
      })
    : null;
  const id = newId();
  run(
    `INSERT INTO analyses (id, case_id, analysis_type, engine_version, inputs, assumptions, results, flags, label)
     VALUES (?, ?, 'loan_simulation', ?, ?, ?, ?, ?, ?)`,
    id, caseId, ENGINE_VERSION,
    JSON.stringify({ loan: l, incomes: f.incomes, commitments: f.commitments }),
    JSON.stringify({ rule_set: f.rules, note: "Flat-rate interest spread evenly in the schedule; instalments rounded to the sen, final instalment absorbs rounding." }),
    JSON.stringify({ loan: summary, dsr: dsr ? { ...dsr, flags: undefined } : null }),
    JSON.stringify(dsr?.flags ?? []),
    str(form, "label"),
  );
  audit("analysis", id, "create", { case_id: caseId, type: "loan_simulation" });
  redirect(`/cases/${caseId}/history/${id}?ok=${enc("Simulation saved to history")}`);
}

/** Copies the simulated terms onto the case (asks for confirmation in the UI first). */
export async function applyToCase(caseId: string, form: FormData) {
  await requireUser();
  let l: LoanInput;
  try {
    l = readLoan(form);
  } catch (e) {
    redirect(`/cases/${caseId}/simulate?error=${enc((e as Error).message)}`);
  }
  run(
    `UPDATE cases SET requested_amount = ?, rate_percent = ?, tenure_months = ?, rate_method = ?, updated_at = ${NOW} WHERE id = ?`,
    l.principal, l.annualRatePct, l.tenureMonths, l.method, caseId,
  );
  audit("case", caseId, "apply_simulation", { ...l });
  revalidatePath(`/cases/${caseId}`);
  redirect(`/cases/${caseId}/simulate?${qs(l)}&ok=${enc("Case updated with these loan terms")}`);
}
