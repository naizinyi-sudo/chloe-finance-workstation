import "server-only";
import { all, get } from "./db";
import { analyseCredit, type CreditResult, type FacilityType, type ReportInput } from "@/engine/credit";

export type CreditReportRow = {
  id: string;
  case_id: string;
  document_id: string | null;
  bureau: "ctos" | "ccris";
  subject: "individual" | "company";
  report_date: string | null;
  score: number | null;
  bankruptcy: number | null;
  legal_cases: number | null;
  dishonoured_cheques: number | null;
  enquiries_12m: number | null;
  notes: string | null;
  created_at: string;
};

export type CreditFacilityRow = {
  id: string;
  credit_report_id: string;
  lender: string | null;
  facility_type: FacilityType;
  limit_amount: number | null;
  outstanding: number | null;
  instalment: number | null;
  conduct_12m: string | null;
  special_attention: number;
  legal_action: number;
  restructured: number;
};

export type LoadedReport = { row: CreditReportRow; facilities: CreditFacilityRow[]; input: ReportInput; result: CreditResult };

export function toInput(row: CreditReportRow, facilities: CreditFacilityRow[]): ReportInput {
  return {
    bureau: row.bureau,
    subject: row.subject,
    report_date: row.report_date,
    score: row.score,
    bankruptcy: row.bankruptcy === null ? null : !!row.bankruptcy,
    legal_cases: row.legal_cases,
    dishonoured_cheques: row.dishonoured_cheques,
    enquiries_12m: row.enquiries_12m,
    facilities: facilities.map((f) => ({
      lender: f.lender,
      facility_type: f.facility_type,
      limit_amount: f.limit_amount,
      outstanding: f.outstanding,
      instalment: f.instalment,
      conduct_12m: f.conduct_12m,
      special_attention: !!f.special_attention,
      legal_action: !!f.legal_action,
      restructured: !!f.restructured,
    })),
  };
}

/** Sum of monthly instalments entered for the individual on the DSR tab (known amounts only). */
export function enteredIndividualCommitments(caseId: string): number {
  return get<{ s: number | null }>("SELECT SUM(monthly_instalment) AS s FROM commitments WHERE case_id = ? AND party = 'individual'", caseId)?.s ?? 0;
}

export function loadCredit(caseId: string): LoadedReport[] {
  const rows = all<CreditReportRow>("SELECT * FROM credit_reports WHERE case_id = ? ORDER BY created_at", caseId);
  const entered = enteredIndividualCommitments(caseId);
  return rows.map((row) => {
    const facilities = all<CreditFacilityRow>("SELECT * FROM credit_facilities WHERE credit_report_id = ? ORDER BY created_at, rowid", row.id);
    const input = toInput(row, facilities);
    return { row, facilities, input, result: analyseCredit(input, entered) };
  });
}
