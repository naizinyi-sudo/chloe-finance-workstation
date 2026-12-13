import { formatMYR } from "./format";

export const TYPE_LABEL: Record<string, string> = {
  dsr: "DSR analysis",
  loan_simulation: "Repayment simulation",
  sme_ratios: "SME ratios",
  credit: "Credit report",
  narrative: "Written analysis",
};

export function headline(type: string, resultsJson: string): string {
  try {
    const r = JSON.parse(resultsJson);
    const dsr = r.dsr;
    const loan = r.loan;
    const parts: string[] = [];
    if (loan?.instalment !== undefined) parts.push(`${formatMYR(loan.input?.principal)} → ${formatMYR(loan.instalment)}/mth`);
    if (dsr?.dsrAfterPct !== null && dsr?.dsrAfterPct !== undefined) parts.push(`DSR ${dsr.dsrAfterPct}% vs limit ${dsr.limitPct ?? "—"}%`);
    else if (dsr?.dsrBeforePct !== null && dsr?.dsrBeforePct !== undefined) parts.push(`DSR (existing only) ${dsr.dsrBeforePct}%`);
    if (r.dscr) {
      const p = r.periods?.at(-1);
      if (p) parts.unshift(`FY ${p.period_end}`);
      parts.push(r.dscr.dscrAfter !== null ? `DSCR after ${Number(r.dscr.dscrAfter).toFixed(2)}×` : r.dscr.dscrExisting !== null ? `DSCR ${Number(r.dscr.dscrExisting).toFixed(2)}×` : "DSCR n/a");
    }
    if (Array.isArray(r.credit))
      for (const c of r.credit as { bureau: string; band: string; worstArrears: number | null }[])
        parts.push(`${c.bureau.toUpperCase()}: ${c.band}${c.worstArrears ? `, worst arrears ${c.worstArrears}m` : ""}`);
    return parts.join(" · ") || TYPE_LABEL[type] || type;
  } catch {
    return "—";
  }
}
