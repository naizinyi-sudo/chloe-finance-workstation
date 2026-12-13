import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { get } from "@/lib/db";
import { loadCaseFinance } from "@/lib/case-finance";
import { amortisationSchedule, loanSummary, principalFromInstalment, validateLoan, type LoanInput, type RateMethod } from "@/engine/loan";
import { computeDsr } from "@/engine/dsr";
import { formatMYR } from "@/lib/format";
import { RATE_METHODS } from "@/lib/constants";
import { CaseTabs } from "@/components/CaseTabs";
import { Flash, StatusBadge, SyntheticBadge, TypeBadge } from "@/components/Badges";
import { SubmitButton } from "@/components/SubmitButton";
import { applyToCase, saveSimulation } from "./actions";

const TENURES = [12, 24, 36, 48, 60, 72, 84, 96, 108, 120, 180, 240, 300, 360];

export default async function SimulatePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ amount?: string; rate?: string; tenure?: string; method?: string; ok?: string; error?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  await requireUser();
  const f = loadCaseFinance(id);
  if (!f) notFound();
  const { c, rules, incomes, commitments } = f;
  const customer = get<{ id: string; full_name: string }>("SELECT id, full_name FROM customers WHERE id = ?", c.customer_id)!;

  const pick = (q: string | undefined, fallback: number | null) => (q !== undefined && q !== "" ? Number(q.replace(/,/g, "")) : fallback ?? undefined);
  const raw = {
    principal: pick(sp.amount, c.requested_amount),
    annualRatePct: pick(sp.rate, c.rate_percent),
    tenureMonths: pick(sp.tenure, c.tenure_months),
    method: (sp.method ?? c.rate_method ?? undefined) as RateMethod | undefined,
  };
  const errors = validateLoan(raw);
  const loan = errors.length ? null : (raw as LoanInput);

  const hasIncome = !!rules && incomes.length > 0;
  const dsrFor = (instalment: number) =>
    hasIncome
      ? computeDsr({ rules: rules!, newInstalment: instalment, incomes, commitments: commitments.map((k) => ({ ...k, to_be_settled: !!k.to_be_settled })) })
      : null;

  const summary = loan ? loanSummary(loan) : null;
  const other = loan ? loanSummary({ ...loan, method: loan.method === "flat" ? "reducing" : "flat" }) : null;
  const dsrNow = summary ? dsrFor(summary.instalment) : null;
  const maxInst = dsrNow?.maxNewInstalment ?? null;
  const maxLoan = loan && maxInst !== null ? principalFromInstalment(maxInst, loan.annualRatePct, loan.tenureMonths, loan.method) : null;
  const tenureRows = loan
    ? [...new Set([...TENURES.filter((n) => loan.method === "reducing" || n <= 120), loan.tenureMonths])].sort((a, b) => a - b).map((n) => {
        const s = loanSummary({ ...loan, tenureMonths: n });
        const d = dsrFor(s.instalment);
        return { n, s, d };
      })
    : [];
  const schedule = loan ? amortisationSchedule(loan) : [];
  const v = (x: number | undefined) => (x === undefined || Number.isNaN(x) ? "" : String(x));

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div>
        <Link href={`/customers/${customer.id}`} className="text-sm text-slate-500 hover:underline">← {customer.full_name}</Link>
        <h1 className="mt-1 flex flex-wrap items-center gap-2 text-2xl font-semibold">
          {c.reference_code} <TypeBadge type={c.case_type} /> <StatusBadge status={c.status} /> <SyntheticBadge show={!!c.is_synthetic} />
        </h1>
      </div>
      <CaseTabs caseId={id} active="simulate" caseType={c.case_type} />
      <Flash ok={sp.ok} error={sp.error} />

      <form className="card grid items-end gap-3 md:grid-cols-5">
        <div><label className="label">Loan amount (RM)</label><input className="input" name="amount" inputMode="decimal" defaultValue={v(raw.principal)} /></div>
        <div><label className="label">Rate (% p.a.)</label><input className="input" name="rate" inputMode="decimal" defaultValue={v(raw.annualRatePct)} /></div>
        <div><label className="label">Tenure (months)</label><input className="input" name="tenure" type="number" min={1} max={480} defaultValue={v(raw.tenureMonths)} /></div>
        <div>
          <label className="label">Rate method</label>
          <select className="input" name="method" defaultValue={raw.method ?? ""}>
            <option value="">— choose —</option>
            {Object.entries(RATE_METHODS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </div>
        <button className="btn-primary" type="submit">Calculate</button>
      </form>

      {errors.length > 0 && (
        <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          <strong>Can&apos;t calculate yet:</strong> {errors.join("; ")}.
        </div>
      )}

      {loan && summary && other && (
        <>
          <section className="card">
            <h2 className="mb-3 text-lg font-semibold">Result: {RATE_METHODS[loan.method]}</h2>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Box label="Monthly instalment" value={formatMYR(summary.instalment)} big />
              <Box label="Total interest / profit" value={formatMYR(summary.totalInterest)} />
              <Box label="Total repayment" value={formatMYR(summary.totalRepayment)} />
              <Box label="Effective annual rate" value={`${summary.effectiveAnnualRatePct.toFixed(2)}%`} sub={loan.method === "flat" ? "Reducing-balance equivalent of the flat rate" : "Same as stated rate"} />
            </div>
            <div className="mt-3 rounded-md bg-slate-50 p-3 text-sm">
              <strong>Compared with {RATE_METHODS[other.input.method].toLowerCase()}</strong> at the same {loan.annualRatePct}%: instalment {formatMYR(other.instalment)}, total interest {formatMYR(other.totalInterest)}.
            </div>
            {dsrNow ? (
              <div className="mt-3 grid gap-3 sm:grid-cols-3">
                <Box label="DSR after this financing" value={dsrNow.dsrAfterPct === null ? "—" : `${dsrNow.dsrAfterPct.toFixed(2)}%`} warn={dsrNow.withinLimit === false} sub={dsrNow.limitPct !== null ? `Limit ${dsrNow.limitPct}% (${rules!.name})` : undefined} />
                <Box label="Max instalment within limit" value={maxInst === null ? "—" : formatMYR(maxInst)} />
                <Box label="Max financing at this rate & tenure" value={maxLoan === null ? "—" : formatMYR(maxLoan)} />
              </div>
            ) : (
              <p className="mt-3 text-sm text-slate-500">Add income on the <Link className="underline" href={`/cases/${id}/dsr`}>Income, commitments &amp; DSR</Link> tab to see DSR for each option.</p>
            )}
            <div className="mt-4 flex flex-wrap items-end gap-2 border-t border-slate-100 pt-4">
              <form action={saveSimulation.bind(null, id)} className="flex flex-wrap items-end gap-2">
                <Hidden loan={loan} />
                <div><label className="label">Label (optional)</label><input className="input" name="label" placeholder="e.g. Option B: 84 months" /></div>
                <SubmitButton pendingText="Saving…">Save simulation to history</SubmitButton>
              </form>
              <form action={applyToCase.bind(null, id)}>
                <Hidden loan={loan} />
                <SubmitButton className="btn-secondary" pendingText="Updating…" confirmMessage={`Change case ${c.reference_code} to ${formatMYR(loan.principal)}, ${loan.annualRatePct}% ${RATE_METHODS[loan.method].toLowerCase()}, ${loan.tenureMonths} months?`}>
                  Use these terms for the case
                </SubmitButton>
              </form>
            </div>
          </section>

          <section className="card">
            <h2 className="mb-3 font-semibold">Compare tenures (same amount and rate)</h2>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-right">
                <thead><tr><th className="th text-left">Tenure</th><th className="th text-right">Instalment</th><th className="th text-right">Total interest</th><th className="th text-right">Total repayment</th>{hasIncome && <><th className="th text-right">DSR after</th><th className="th text-right">Within limit?</th></>}<th className="th"></th></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {tenureRows.map(({ n, s, d }) => (
                    <tr key={n} className={n === loan.tenureMonths ? "bg-brand-50 font-medium" : ""}>
                      <td className="td text-left">{n} months ({(n / 12).toFixed(n % 12 ? 1 : 0)} yrs)</td>
                      <td className="td">{formatMYR(s.instalment)}</td>
                      <td className="td">{formatMYR(s.totalInterest)}</td>
                      <td className="td">{formatMYR(s.totalRepayment)}</td>
                      {hasIncome && (
                        <>
                          <td className="td">{d?.dsrAfterPct === null || !d ? "—" : `${d.dsrAfterPct.toFixed(2)}%`}</td>
                          <td className={`td ${d?.withinLimit === false ? "text-rose-700" : "text-emerald-700"}`}>{d?.withinLimit === null || !d ? "—" : d.withinLimit ? "Yes" : "No"}</td>
                        </>
                      )}
                      <td className="td"><Link className="text-xs text-brand-700 hover:underline" href={`/cases/${id}/simulate?amount=${loan.principal}&rate=${loan.annualRatePct}&tenure=${n}&method=${loan.method}`}>Select</Link></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="card">
            <details>
              <summary className="cursor-pointer font-semibold">Repayment schedule ({schedule.length} months)</summary>
              {loan.method === "flat" && (
                <p className="mt-2 text-xs text-slate-500">Flat rate: total interest is fixed upfront and shown spread evenly. Early-settlement rebates (usually Rule of 78) are not modelled here.</p>
              )}
              <div className="mt-3 max-h-[480px] overflow-auto">
                <table className="min-w-full divide-y divide-slate-200 text-right">
                  <thead className="sticky top-0 bg-white"><tr><th className="th text-left">Month</th><th className="th text-right">Payment</th><th className="th text-right">Interest</th><th className="th text-right">Principal</th><th className="th text-right">Balance</th></tr></thead>
                  <tbody className="divide-y divide-slate-100">
                    {schedule.map((r) => (
                      <tr key={r.month}><td className="td text-left">{r.month}</td><td className="td">{formatMYR(r.payment)}</td><td className="td">{formatMYR(r.interest)}</td><td className="td">{formatMYR(r.principal)}</td><td className="td">{formatMYR(r.balance)}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          </section>
        </>
      )}
    </div>
  );
}

function Hidden({ loan }: { loan: LoanInput }) {
  return (
    <>
      <input type="hidden" name="amount" value={loan.principal} />
      <input type="hidden" name="rate" value={loan.annualRatePct} />
      <input type="hidden" name="tenure" value={loan.tenureMonths} />
      <input type="hidden" name="method" value={loan.method} />
    </>
  );
}

function Box({ label, value, sub, warn, big }: { label: string; value: string; sub?: string; warn?: boolean; big?: boolean }) {
  return (
    <div className="rounded-md border border-slate-200 p-3">
      <div className="text-xs text-slate-500">{label}</div>
      <div className={`${big ? "text-2xl" : "text-lg"} font-semibold ${warn ? "text-rose-700" : "text-brand-900"}`}>{value}</div>
      {sub && <div className="mt-0.5 text-xs text-slate-500">{sub}</div>}
    </div>
  );
}
