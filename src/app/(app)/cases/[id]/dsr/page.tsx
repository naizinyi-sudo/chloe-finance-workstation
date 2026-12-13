import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { get } from "@/lib/db";
import { loadCaseFinance } from "@/lib/case-finance";
import { describeTiers, listRuleSets } from "@/lib/rules";
import { COMMITMENT_LABEL, INCOME_LABEL, type CommitmentType, type IncomeType } from "@/engine/dsr";
import { principalFromInstalment } from "@/engine/loan";
import { formatMYR } from "@/lib/format";
import { RATE_METHODS } from "@/lib/constants";
import { CaseTabs } from "@/components/CaseTabs";
import { Flash, StatusBadge, SyntheticBadge, TypeBadge } from "@/components/Badges";
import { FlagList } from "@/components/Flags";
import { SubmitButton } from "@/components/SubmitButton";
import { addCommitment, addIncome, deleteCommitment, deleteIncome, saveDsrAnalysis, setRuleSet, toggleSettled } from "../finance-actions";

const pctText = (v: number | null) => (v === null ? "—" : `${v.toFixed(2)}%`);

export default async function DsrPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const { id } = await params;
  const { ok, error } = await searchParams;
  await requireUser();
  const f = loadCaseFinance(id);
  if (!f) notFound();
  const { c, incomes, commitments, rules, loan, loanInput, dsr } = f;
  const customer = get<{ id: string; full_name: string }>("SELECT id, full_name FROM customers WHERE id = ?", c.customer_id)!;
  const ruleSets = listRuleSets();
  const maxLoan =
    dsr?.maxNewInstalment !== null && dsr?.maxNewInstalment !== undefined && loanInput
      ? principalFromInstalment(dsr.maxNewInstalment, loanInput.annualRatePct, loanInput.tenureMonths, loanInput.method)
      : null;

  const hasMissing = !!dsr?.flags.some((x) => x.level === "error");
  const status =
    !dsr || dsr.withinLimit === null
      ? { text: "Incomplete: see items below", cls: "bg-slate-100 text-slate-700" }
      : hasMissing
        ? { text: `Provisional: missing data (currently ${dsr.withinLimit ? "within" : "above"} ${dsr.limitPct}% limit)`, cls: "bg-amber-100 text-amber-900" }
        : dsr.withinLimit
        ? { text: `Within the ${dsr.limitPct}% limit of this rule set`, cls: "bg-emerald-100 text-emerald-800" }
        : { text: `Exceeds the ${dsr.limitPct}% limit of this rule set`, cls: "bg-rose-100 text-rose-800" };

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div>
        <Link href={`/customers/${customer.id}`} className="text-sm text-slate-500 hover:underline">← {customer.full_name}</Link>
        <h1 className="mt-1 flex flex-wrap items-center gap-2 text-2xl font-semibold">
          {c.reference_code} <TypeBadge type={c.case_type} /> <StatusBadge status={c.status} /> <SyntheticBadge show={!!c.is_synthetic} />
        </h1>
      </div>
      <CaseTabs caseId={id} active="dsr" caseType={c.case_type} />
      <Flash ok={ok} error={error} />

      {/* ---------- Results ---------- */}
      <section className="card">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">DSR result</h2>
          <span className={`rounded-full px-3 py-1 text-sm font-medium ${status.cls}`}>{status.text}</span>
        </div>
        {dsr && (
          <>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Metric label={`Recognised ${rules?.income_basis ?? ""} income / month`} value={formatMYR(dsr.recognisedIncome)} />
              <Metric label="Existing commitments / month" value={formatMYR(dsr.existingCommitments)} sub={dsr.settledCommitments > 0 ? `${formatMYR(dsr.settledCommitments)} to be settled, excluded` : undefined} />
              <Metric label="New financing instalment" value={dsr.newInstalment === null ? "Unknown" : formatMYR(dsr.newInstalment)} sub={loan ? `${formatMYR(loan.input.principal)} · ${loan.input.tenureMonths} mths · ${loan.input.annualRatePct}% ${RATE_METHODS[loan.input.method].toLowerCase()}` : "Complete the loan details on the Case details tab"} />
              <Metric label="Disposable income / month" value={dsr.disposableIncome === null ? "—" : formatMYR(dsr.disposableIncome)} warn={(dsr.disposableIncome ?? 0) < 0} />
              <Metric label="DSR before new financing" value={pctText(dsr.dsrBeforePct)} />
              <Metric label="DSR after new financing" value={pctText(dsr.dsrAfterPct)} warn={dsr.withinLimit === false} big />
              <Metric label="DSR limit (this income level)" value={pctText(dsr.limitPct)} />
              <Metric label="Max new instalment within limit" value={dsr.maxNewInstalment === null ? "—" : formatMYR(dsr.maxNewInstalment)} sub={maxLoan !== null ? `≈ ${formatMYR(maxLoan)} max financing at the same rate and tenure` : undefined} />
            </div>
            {dsr.dsrAfterPct !== null && dsr.limitPct !== null && (
              <div className="mt-4">
                <div className="relative h-3 w-full overflow-hidden rounded-full bg-slate-100">
                  <div className={`h-full ${dsr.withinLimit ? "bg-brand-600" : "bg-rose-500"}`} style={{ width: `${Math.min(100, dsr.dsrAfterPct)}%` }} />
                  <div className="absolute top-0 h-full w-0.5 bg-slate-800" style={{ left: `${Math.min(100, dsr.limitPct)}%` }} title={`Limit ${dsr.limitPct}%`} />
                </div>
                <div className="relative mt-1 h-4 text-xs text-slate-500">
                  <span className="absolute left-0">0%</span>
                  <span className="absolute -translate-x-1/2 font-medium text-slate-700" style={{ left: `${Math.min(100, dsr.limitPct)}%` }}>Limit {dsr.limitPct}%</span>
                  <span className="absolute right-0">100%</span>
                </div>
              </div>
            )}
            <h3 className="mb-2 mt-5 text-sm font-semibold text-slate-600">Missing information and concerns</h3>
            <FlagList flags={dsr.flags} />
            <p className="mt-4 text-xs text-slate-500">
              Indicative calculation using the rule set below. It is not a bank decision and does not guarantee approval; each bank applies its own credit assessment.
            </p>
            <form action={saveDsrAnalysis.bind(null, id)} className="mt-4 flex flex-wrap items-end gap-2 border-t border-slate-100 pt-4">
              <div className="min-w-64 flex-1"><label className="label">Label for this snapshot (optional)</label><input className="input" name="label" placeholder="e.g. Before settling personal loan" /></div>
              <SubmitButton pendingText="Saving…">Save to analysis history</SubmitButton>
            </form>
          </>
        )}
        {!rules && <p className="text-sm text-rose-700">No DSR rule set exists. <Link className="underline" href="/settings/dsr?new=1">Create one</Link>.</p>}
      </section>

      {/* ---------- Rule set ---------- */}
      <section className="card">
        <form action={setRuleSet.bind(null, id)} className="flex flex-wrap items-end gap-2">
          <div className="min-w-72 flex-1">
            <label className="label">DSR rule set for this case</label>
            <select className="input" name="dsr_rule_set_id" defaultValue={rules?.id}>
              {ruleSets.map((r) => <option key={r.id} value={r.id}>{r.name}{r.is_default ? " (default)" : ""}</option>)}
            </select>
          </div>
          <SubmitButton className="btn-secondary" pendingText="Applying…">Apply</SubmitButton>
          <Link className="btn-secondary" href="/settings/dsr">Manage rule sets</Link>
        </form>
        {rules && (
          <p className="mt-2 text-xs text-slate-500">
            {rules.income_basis === "net" ? "Net" : "Gross"} income · {describeTiers(rules.thresholds)} · Cards:{" "}
            {rules.credit_card_pct_of_balance === null ? "monthly payment" : `${rules.credit_card_pct_of_balance}% of balance`} · Variable income {rules.variable_income_recognition_pct}%
          </p>
        )}
      </section>

      {/* ---------- Income ---------- */}
      <section className="card">
        <h2 className="mb-3 font-semibold">Monthly income</h2>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200">
            <thead><tr><th className="th">Type</th><th className="th">Description</th><th className="th text-right">Gross</th><th className="th text-right">Net</th><th className="th text-right">Recognised</th><th className="th text-right">Counted</th><th className="th"></th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {incomes.map((i) => {
                const r = dsr?.incomeLines.find((x) => x.id === i.id);
                return (
                  <tr key={i.id}>
                    <td className="td">{INCOME_LABEL[i.income_type as IncomeType]}</td>
                    <td className="td">{i.description ?? "—"}</td>
                    <td className="td text-right">{formatMYR(i.gross_monthly)}</td>
                    <td className="td text-right">{formatMYR(i.net_monthly)}</td>
                    <td className="td text-right">{r ? `${r.recognition_pct}%` : "—"}</td>
                    <td className="td text-right font-medium">{r?.recognised === null || !r ? <span className="text-rose-700">Missing</span> : formatMYR(r.recognised)}</td>
                    <td className="td text-right">
                      <form action={deleteIncome.bind(null, id, i.id)}>
                        <SubmitButton className="text-xs text-rose-700 hover:underline" pendingText="…" confirmMessage="Remove this income line?">Remove</SubmitButton>
                      </form>
                    </td>
                  </tr>
                );
              })}
              {incomes.length === 0 && <tr><td colSpan={7} className="td text-slate-500">No income entered yet.</td></tr>}
            </tbody>
          </table>
        </div>
        <form action={addIncome.bind(null, id)} className="mt-4 grid items-end gap-3 rounded-md bg-slate-50 p-3 md:grid-cols-6">
          <div className="md:col-span-1">
            <label className="label">Type</label>
            <select className="input" name="income_type" defaultValue="basic_salary">
              {Object.entries(INCOME_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </div>
          <div className="md:col-span-2"><label className="label">Description / source</label><input className="input" name="description" placeholder="e.g. per Oct–Dec payslips" /></div>
          <div><label className="label">Gross / month (RM)</label><input className="input" name="gross_monthly" inputMode="decimal" /></div>
          <div><label className="label">Net / month (RM)</label><input className="input" name="net_monthly" inputMode="decimal" /></div>
          <SubmitButton>Add income</SubmitButton>
        </form>
      </section>

      {/* ---------- Commitments ---------- */}
      <section className="card">
        <h2 className="mb-3 font-semibold">Existing monthly commitments</h2>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200">
            <thead><tr><th className="th">Type</th><th className="th">Lender</th><th className="th text-right">Instalment</th><th className="th text-right">Outstanding</th><th className="th text-right">Counted in DSR</th><th className="th">Settle with new loan?</th><th className="th"></th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {commitments.map((k) => {
                const r = dsr?.commitmentLines.find((x) => x.id === k.id);
                return (
                  <tr key={k.id} className={k.to_be_settled ? "bg-slate-50 text-slate-500" : ""}>
                    <td className="td">{COMMITMENT_LABEL[k.commitment_type as CommitmentType]}</td>
                    <td className="td">{k.lender ?? "—"}</td>
                    <td className="td text-right">{formatMYR(k.monthly_instalment)}</td>
                    <td className="td text-right">{formatMYR(k.outstanding_balance)}</td>
                    <td className="td text-right font-medium">
                      {!r ? "—" : r.method === "settled_excluded" ? "Excluded" : r.method === "missing" ? <span className="text-rose-700">Missing</span> : formatMYR(r.counted)}
                      {r?.method === "card_pct_of_balance" && <div className="text-xs font-normal text-slate-500">{rules?.credit_card_pct_of_balance}% of balance</div>}
                    </td>
                    <td className="td">
                      <form action={toggleSettled.bind(null, id, k.id)}>
                        <SubmitButton className="text-xs text-brand-700 hover:underline" pendingText="…">{k.to_be_settled ? "Yes (undo)" : "No (mark as settled)"}</SubmitButton>
                      </form>
                    </td>
                    <td className="td text-right">
                      <form action={deleteCommitment.bind(null, id, k.id)}>
                        <SubmitButton className="text-xs text-rose-700 hover:underline" pendingText="…" confirmMessage="Remove this commitment?">Remove</SubmitButton>
                      </form>
                    </td>
                  </tr>
                );
              })}
              {commitments.length === 0 && <tr><td colSpan={7} className="td text-slate-500">No commitments entered. If the customer truly has none, that is fine; otherwise add them so DSR isn&apos;t understated.</td></tr>}
            </tbody>
          </table>
        </div>
        <form action={addCommitment.bind(null, id)} className="mt-4 grid items-end gap-3 rounded-md bg-slate-50 p-3 md:grid-cols-7">
          <div>
            <label className="label">Type</label>
            <select className="input" name="commitment_type" defaultValue="housing">
              {Object.entries(COMMITMENT_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </div>
          <div><label className="label">Lender</label><input className="input" name="lender" /></div>
          <div><label className="label">Instalment / month (RM)</label><input className="input" name="monthly_instalment" inputMode="decimal" /></div>
          <div><label className="label">Outstanding (RM)</label><input className="input" name="outstanding_balance" inputMode="decimal" /></div>
          <div><label className="label">Card limit (RM)</label><input className="input" name="credit_limit" inputMode="decimal" placeholder="cards only" /></div>
          <label className="flex items-center gap-2 pb-2 text-sm"><input type="checkbox" name="to_be_settled" /> Settle with new loan</label>
          <SubmitButton>Add commitment</SubmitButton>
        </form>
      </section>
    </div>
  );
}

function Metric({ label, value, sub, warn, big }: { label: string; value: string; sub?: string; warn?: boolean; big?: boolean }) {
  return (
    <div className="rounded-md border border-slate-200 p-3">
      <div className="text-xs text-slate-500">{label}</div>
      <div className={`${big ? "text-2xl" : "text-lg"} font-semibold ${warn ? "text-rose-700" : "text-brand-900"}`}>{value}</div>
      {sub && <div className="mt-0.5 text-xs text-slate-500">{sub}</div>}
    </div>
  );
}
