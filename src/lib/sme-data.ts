import "server-only";
import { all, get } from "./db";
import type { Case } from "./types";
import { caseLoanInput } from "./case-finance";
import { analyseSme, type PeriodInput, type SmeResult, type Statement } from "@/engine/sme";
import { loanSummary, type LoanSummary } from "@/engine/loan";
import { round2 } from "@/engine/money";

export type StatementRow = {
  id: string;
  case_id: string;
  period_end: string;
  period_months: number;
  audited: number;
  data: string;
  source: string;
  updated_at: string;
};

export type FacilityRow = {
  id: string;
  commitment_type: string;
  lender: string | null;
  monthly_instalment: number | null;
  outstanding_balance: number | null;
  credit_limit: number | null;
};

export function toPeriod(r: StatementRow): PeriodInput & { id: string } {
  let data: Statement = {};
  try {
    data = JSON.parse(r.data) as Statement;
  } catch {
    data = {};
  }
  return { id: r.id, period_end: r.period_end, period_months: r.period_months, audited: !!r.audited, data };
}

export function loadSme(caseId: string): {
  c: Case;
  periods: (PeriodInput & { id: string })[];
  facilities: FacilityRow[];
  loan: LoanSummary | null;
  existingMonthly: number | null;
  result: SmeResult;
} | null {
  const c = get<Case>("SELECT * FROM cases WHERE id = ?", caseId);
  if (!c) return null;
  const periods = all<StatementRow>("SELECT * FROM financial_statements WHERE case_id = ? ORDER BY period_end", caseId).map(toPeriod);
  const facilities = all<FacilityRow>(
    "SELECT id, commitment_type, lender, monthly_instalment, outstanding_balance, credit_limit FROM commitments WHERE case_id = ? AND party = 'company' ORDER BY created_at",
    caseId,
  );
  const li = caseLoanInput(c);
  const loan = li ? loanSummary(li) : null;
  const existingMonthly = facilities.some((f) => f.monthly_instalment === null)
    ? null
    : round2(facilities.reduce((s, f) => s + (f.monthly_instalment ?? 0), 0));
  const result = analyseSme(periods, { existingMonthlyInstalments: existingMonthly, proposedMonthlyInstalment: loan ? loan.instalment : null });
  return { c, periods, facilities, loan, existingMonthly, result };
}
