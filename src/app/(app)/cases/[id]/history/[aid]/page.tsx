import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { get } from "@/lib/db";
import { describeTiers, type RuleSet } from "@/lib/rules";
import { TYPE_LABEL } from "@/lib/analysis-labels";
import { formatMYR } from "@/lib/format";
import { RATE_METHODS } from "@/lib/constants";
import { COMMITMENT_LABEL, INCOME_LABEL, type CommitmentResult, type DsrResult, type Flag, type IncomeResult } from "@/engine/dsr";
import type { LoanSummary } from "@/engine/loan";
import { Flash } from "@/components/Badges";
import { FlagList } from "@/components/Flags";
import { RatioTable, fmtRatio } from "@/components/RatioTable";
import type { DscrResult, PeriodResult } from "@/engine/sme";
import { BAND_LABEL, type Band } from "@/engine/credit";

type Row = { id: string; case_id: string; analysis_type: string; engine_version: string; assumptions: string; results: string; flags: string; label: string | null; created_at: string };

const p = (v: number | null | undefined) => (v === null || v === undefined ? "—" : `${v.toFixed(2)}%`);

export default async function AnalysisView({ params, searchParams }: { params: Promise<{ id: string; aid: string }>; searchParams: Promise<{ ok?: string }> }) {
  const { id, aid } = await params;
  const { ok } = await searchParams;
  await requireUser();
  const a = get<Row>("SELECT * FROM analyses WHERE id = ? AND case_id = ?", aid, id);
  if (!a) notFound();
  const c = get<{ reference_code: string }>("SELECT reference_code FROM cases WHERE id = ?", id)!;
  const assumptions = JSON.parse(a.assumptions) as { rule_set?: RuleSet | null; note?: string };
  const results = JSON.parse(a.results) as {
    dsr?: Omit<DsrResult, "flags"> | null; loan?: LoanSummary | null; periods?: PeriodResult[]; dscr?: DscrResult;
    credit?: { bureau: string; subject: string; report_date: string | null; score: number | null; band: Band; totals: { count: number; outstanding: number; instalment: number }; worstArrears: number | null; revolvingUtilisationPct: number | null }[];
  };
  const flags = JSON.parse(a.flags) as Flag[];
  const rs = assumptions.rule_set;
  const dsr = results.dsr;
  const loan = results.loan;

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <Link href={`/cases/${id}/history`} className="text-sm text-slate-500 hover:underline">← Analysis history · {c.reference_code}</Link>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-2xl font-semibold">{TYPE_LABEL[a.analysis_type] ?? a.analysis_type}{a.label ? `: ${a.label}` : ""}</h1>
        <div className="text-sm text-slate-500">Saved {new Date(a.created_at).toLocaleString("en-MY", { dateStyle: "medium", timeStyle: "short" })} · engine v{a.engine_version}</div>
      </div>
      <Flash ok={ok} />
      <p className="rounded-md bg-slate-50 p-3 text-xs text-slate-600">This is a frozen snapshot. Later changes to the case, its income or commitments, or the DSR rules do not change it.</p>

      {loan && (
        <section className="card">
          <h2 className="mb-3 font-semibold">Financing</h2>
          <div className="grid gap-2 text-sm sm:grid-cols-3">
            <div>Amount: <strong>{formatMYR(loan.input.principal)}</strong></div>
            <div>Rate: <strong>{loan.input.annualRatePct}% {RATE_METHODS[loan.input.method].toLowerCase()}</strong></div>
            <div>Tenure: <strong>{loan.input.tenureMonths} months</strong></div>
            <div>Instalment: <strong>{formatMYR(loan.instalment)}</strong></div>
            <div>Total interest: <strong>{formatMYR(loan.totalInterest)}</strong></div>
            <div>Effective rate: <strong>{loan.effectiveAnnualRatePct.toFixed(2)}%</strong></div>
          </div>
        </section>
      )}

      {dsr && (
        <section className="card">
          <h2 className="mb-3 font-semibold">DSR</h2>
          <div className="grid gap-2 text-sm sm:grid-cols-3">
            <div>Recognised income: <strong>{formatMYR(dsr.recognisedIncome)}</strong></div>
            <div>Existing commitments: <strong>{formatMYR(dsr.existingCommitments)}</strong></div>
            <div>New instalment: <strong>{dsr.newInstalment === null ? "Unknown" : formatMYR(dsr.newInstalment)}</strong></div>
            <div>DSR before: <strong>{p(dsr.dsrBeforePct)}</strong></div>
            <div>DSR after: <strong className={dsr.withinLimit === false ? "text-rose-700" : ""}>{p(dsr.dsrAfterPct)}</strong></div>
            <div>Limit: <strong>{p(dsr.limitPct)}</strong> {dsr.withinLimit === null ? "" : dsr.withinLimit ? "(within)" : "(exceeds)"}</div>
            <div>Max new instalment: <strong>{dsr.maxNewInstalment === null ? "—" : formatMYR(dsr.maxNewInstalment)}</strong></div>
            <div>Disposable income: <strong>{dsr.disposableIncome === null ? "—" : formatMYR(dsr.disposableIncome)}</strong></div>
          </div>
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <table className="min-w-full text-sm">
              <thead><tr><th className="th">Income</th><th className="th text-right">Counted</th></tr></thead>
              <tbody>{dsr.incomeLines.map((i: IncomeResult, k) => (
                <tr key={k}><td className="td">{INCOME_LABEL[i.income_type]}{i.description ? ` (${i.description})` : ""}{i.recognition_pct < 100 ? ` @${i.recognition_pct}%` : ""}</td><td className="td text-right">{i.recognised === null ? "Missing" : formatMYR(i.recognised)}</td></tr>
              ))}</tbody>
            </table>
            <table className="min-w-full text-sm">
              <thead><tr><th className="th">Commitment</th><th className="th text-right">Counted</th></tr></thead>
              <tbody>{dsr.commitmentLines.map((x: CommitmentResult, k) => (
                <tr key={k}><td className="td">{COMMITMENT_LABEL[x.commitment_type]}{x.lender ? ` (${x.lender})` : ""}</td><td className="td text-right">{x.method === "settled_excluded" ? "Settled, excluded" : x.method === "missing" ? "Missing" : formatMYR(x.counted)}</td></tr>
              ))}</tbody>
            </table>
          </div>
        </section>
      )}

      {results.dscr && (
        <section className="card">
          <h2 className="mb-3 font-semibold">Debt service cover (latest period)</h2>
          <div className="grid gap-2 text-sm sm:grid-cols-3">
            <div>EBITDA: <strong>{formatMYR(results.dscr.ebitda)}</strong></div>
            <div>Existing debt service / yr: <strong>{formatMYR(results.dscr.existingAnnualDebtService)}</strong></div>
            <div>New financing / yr: <strong>{formatMYR(results.dscr.proposedAnnualDebtService)}</strong></div>
            <div>DSCR existing: <strong>{fmtRatio(results.dscr.dscrExisting, "x")}</strong></div>
            <div>DSCR after: <strong>{fmtRatio(results.dscr.dscrAfter, "x")}</strong></div>
          </div>
        </section>
      )}
      {results.credit && results.credit.map((r, k) => (
        <section key={k} className="card">
          <h2 className="mb-3 font-semibold">
            {r.bureau.toUpperCase()} · {r.subject === "company" ? "Company" : "Individual"} · {BAND_LABEL[r.band].en}
          </h2>
          <div className="grid gap-2 text-sm sm:grid-cols-3">
            <div>Report date: <strong>{r.report_date ?? "—"}</strong></div>
            <div>Score: <strong>{r.score ?? "—"}</strong></div>
            <div>Facilities: <strong>{r.totals.count}</strong></div>
            <div>Outstanding: <strong>{formatMYR(r.totals.outstanding)}</strong></div>
            <div>Instalments / month: <strong>{formatMYR(r.totals.instalment)}</strong></div>
            <div>Worst arrears: <strong>{r.worstArrears === null ? "—" : `${r.worstArrears} month(s)`}</strong></div>
            <div>Card / OD usage: <strong>{r.revolvingUtilisationPct === null ? "—" : `${r.revolvingUtilisationPct}%`}</strong></div>
          </div>
        </section>
      ))}
      {results.periods && (
        <section className="card">
          <h2 className="mb-3 font-semibold">Ratios at the time</h2>
          <RatioTable periods={results.periods} />
        </section>
      )}

      <section className="card">
        <h2 className="mb-3 font-semibold">Missing information and concerns at the time</h2>
        <FlagList flags={flags} />
      </section>

      {rs && (
        <section className="card text-sm">
          <h2 className="mb-2 font-semibold">Assumptions used</h2>
          <ul className="space-y-1 text-slate-700">
            <li>Rule set: <strong>{rs.name}</strong>{rs.bank_name ? ` (${rs.bank_name})` : ""}</li>
            <li>Income basis: {rs.income_basis}; limits: {describeTiers(rs.thresholds)}</li>
            <li>Credit cards: {rs.credit_card_pct_of_balance === null ? "monthly payment as entered" : `${rs.credit_card_pct_of_balance}% of outstanding`}</li>
            <li>Recognition: variable {rs.variable_income_recognition_pct}%, rental {rs.rental_income_recognition_pct}%, business {rs.business_income_recognition_pct}%</li>
            {assumptions.note && <li>{assumptions.note}</li>}
          </ul>
        </section>
      )}
      {!rs && assumptions.note && <p className="text-xs text-slate-500">Assumptions: {assumptions.note}</p>}
      <p className="text-xs text-slate-500">Indicative calculation only. It is not a bank decision and does not guarantee approval.</p>
    </div>
  );
}
