import "server-only";
import { all, get } from "./db";
import { ruleSetForCase, type RuleSet } from "./rules";
import type { Case } from "./types";
import { computeDsr, type CommitmentLine, type DsrResult, type IncomeLine } from "@/engine/dsr";
import { loanSummary, validateLoan, type LoanInput, type LoanSummary } from "@/engine/loan";

export type IncomeRow = IncomeLine & { id: string; source: string };
export type CommitmentRow = Omit<CommitmentLine, "to_be_settled"> & { id: string; to_be_settled: number; credit_limit: number | null; source: string };

export function caseLoanInput(c: Pick<Case, "requested_amount" | "rate_percent" | "tenure_months" | "rate_method">): LoanInput | null {
  const l = {
    principal: c.requested_amount ?? undefined,
    annualRatePct: c.rate_percent ?? undefined,
    tenureMonths: c.tenure_months ?? undefined,
    method: c.rate_method ?? undefined,
  };
  return validateLoan(l).length ? null : (l as LoanInput);
}

export function loadCaseFinance(caseId: string) {
  const c = get<Case>("SELECT * FROM cases WHERE id = ?", caseId);
  if (!c) return null;
  const incomes = all<IncomeRow>("SELECT * FROM incomes WHERE case_id = ? ORDER BY created_at", caseId);
  const commitments = all<CommitmentRow>("SELECT * FROM commitments WHERE case_id = ? AND party = 'individual' ORDER BY created_at", caseId);
  const rules: RuleSet | null = ruleSetForCase(c.dsr_rule_set_id);
  const loanInput = caseLoanInput(c);
  const loan: LoanSummary | null = loanInput ? loanSummary(loanInput) : null;
  const dsr: DsrResult | null = rules
    ? computeDsr({
        rules,
        newInstalment: loan ? loan.instalment : null,
        incomes: incomes.map((i) => ({ id: i.id, income_type: i.income_type, description: i.description, gross_monthly: i.gross_monthly, net_monthly: i.net_monthly })),
        commitments: commitments.map((k) => ({
          id: k.id,
          commitment_type: k.commitment_type,
          lender: k.lender,
          monthly_instalment: k.monthly_instalment,
          outstanding_balance: k.outstanding_balance,
          to_be_settled: !!k.to_be_settled,
        })),
      })
    : null;
  return { c, incomes, commitments, rules, loanInput, loan, dsr };
}
