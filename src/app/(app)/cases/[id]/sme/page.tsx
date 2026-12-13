import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { get } from "@/lib/db";
import { loadSme } from "@/lib/sme-data";
import { formatMYR } from "@/lib/format";
import { RATE_METHODS } from "@/lib/constants";
import { COMMITMENT_LABEL, type CommitmentType } from "@/engine/dsr";
import { SME_FIELDS, THRESHOLDS } from "@/engine/sme";
import { CaseTabs } from "@/components/CaseTabs";
import { Flash, StatusBadge, SyntheticBadge, TypeBadge } from "@/components/Badges";
import { FlagList } from "@/components/Flags";
import { RatioTable, fmtRatio } from "@/components/RatioTable";
import { SubmitButton } from "@/components/SubmitButton";
import { addFacility, addPeriod, deleteFacility, saveSmeAnalysis } from "./actions";

export default async function SmePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { id } = await params;
  const { ok, error } = await searchParams;
  await requireUser();
  const s = loadSme(id);
  if (!s) notFound();
  const { c, periods, facilities, loan, existingMonthly, result } = s;
  const customer = get<{ id: string; full_name: string }>("SELECT id, full_name FROM customers WHERE id = ?", c.customer_id)!;
  const company = c.company_id ? get<{ company_name: string }>("SELECT company_name FROM companies WHERE id = ?", c.company_id) : null;
  const latest = result.latest;
  const R = (k: string) => latest?.ratios.find((r) => r.key === k);
  const errors = result.flags.filter((f) => f.level === "error").length;
  const concerns = result.flags.filter((f) => f.level === "warning").length;

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div>
        <Link href={`/customers/${customer.id}`} className="text-sm text-slate-500 hover:underline">← {customer.full_name}</Link>
        <h1 className="mt-1 flex flex-wrap items-center gap-2 text-2xl font-semibold">
          {c.reference_code} <TypeBadge type={c.case_type} /> <StatusBadge status={c.status} /> <SyntheticBadge show={!!c.is_synthetic} />
        </h1>
        {company && <p className="text-sm text-slate-500">{company.company_name}</p>}
      </div>
      <CaseTabs caseId={id} active="sme" caseType={c.case_type} />
      <Flash ok={ok} error={error} />

      {/* ---------- Summary ---------- */}
      <section className="card">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">Summary{latest ? `: latest FY ${latest.period_end}` : ""}</h2>
          <span className={`rounded-full px-3 py-1 text-sm font-medium ${errors ? "bg-amber-100 text-amber-900" : concerns ? "bg-rose-50 text-rose-800" : "bg-emerald-100 text-emerald-800"}`}>
            {errors ? `Provisional: ${errors} missing / inconsistent item${errors > 1 ? "s" : ""}` : concerns ? `${concerns} potential concern${concerns > 1 ? "s" : ""} to review` : "No concerns detected by the rules"}
          </span>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Metric label="Revenue" value={latest ? formatMYR(latest.values.revenue ?? null) : "—"} sub={R("revenue_growth")?.value != null ? `${R("revenue_growth")!.value! >= 0 ? "+" : ""}${R("revenue_growth")!.value!.toFixed(1)}% vs previous` : undefined} />
          <Metric label="Net profit" value={latest ? formatMYR(latest.values.net_profit ?? null) : "—"} sub={R("net_margin")?.value != null ? `${fmtRatio(R("net_margin")!.value, "pct")} margin` : undefined} />
          <Metric label="EBITDA (annualised)" value={result.dscr.ebitda === null ? "—" : formatMYR(result.dscr.ebitda)} />
          <Metric label="Operating cash flow" value={latest ? formatMYR(latest.values.operating_cash_flow ?? null) : "—"} warn={(latest?.values.operating_cash_flow ?? 0) < 0} />
          <Metric label="Current ratio" value={fmtRatio(R("current_ratio")?.value ?? null, "x")} warn={R("current_ratio")?.status === "concern"} />
          <Metric label="Gearing" value={fmtRatio(R("gearing")?.value ?? null, "x")} warn={R("gearing")?.status === "concern"} />
          <Metric label="DSCR: existing facilities" value={fmtRatio(result.dscr.dscrExisting, "x")} sub={result.dscr.existingAnnualDebtService !== null ? `${formatMYR(result.dscr.existingAnnualDebtService)}/yr debt service` : "Facility instalment missing"} />
          <Metric
            label="DSCR: after new financing"
            value={fmtRatio(result.dscr.dscrAfter, "x")}
            big
            warn={result.dscr.dscrAfter !== null && result.dscr.dscrAfter < THRESHOLDS.dscr_min}
            sub={loan ? `New: ${formatMYR(loan.instalment)}/mth (${formatMYR(loan.input.principal)}, ${loan.input.tenureMonths}m, ${loan.input.annualRatePct}% ${RATE_METHODS[loan.input.method].toLowerCase()})` : "Loan terms incomplete on Case details"}
          />
        </div>
        <h3 className="mb-2 mt-5 text-sm font-semibold text-slate-600">Missing information, inconsistencies and potential red flags</h3>
        <FlagList flags={result.flags} />
        <p className="mt-3 text-xs text-slate-500">
          Thresholds are common lender rules of thumb (current ratio ≥ {THRESHOLDS.current_ratio_min}×, gearing ≤ {THRESHOLDS.gearing_max}×, interest cover ≥ {THRESHOLDS.interest_cover_min}×, DSCR ≥ {THRESHOLDS.dscr_min}×, debtor days ≤ {THRESHOLDS.debtor_days_max}), not any bank&apos;s policy. Indicative analysis only. It does not guarantee approval.
        </p>
        <form action={saveSmeAnalysis.bind(null, id)} className="mt-4 flex flex-wrap items-end gap-2 border-t border-slate-100 pt-4">
          <div className="min-w-64 flex-1"><label className="label">Label for this snapshot (optional)</label><input className="input" name="label" placeholder="e.g. FY2025 audited" /></div>
          <SubmitButton pendingText="Saving…">Save SME analysis to history</SubmitButton>
        </form>
      </section>

      {/* ---------- Ratios ---------- */}
      <section className="card">
        <h2 className="mb-3 font-semibold">Financial ratios by period</h2>
        <RatioTable periods={result.periods} />
      </section>

      {/* ---------- Statements ---------- */}
      <section className="card">
        <h2 className="mb-3 font-semibold">Financial statements entered</h2>
        {periods.length > 0 && (
          <div className="mb-4 overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200">
                  <th className="th">Item (RM)</th>
                  {result.periods.map((p, i) => (
                    <th key={p.period_end} className="th text-right">
                      FY {p.period_end}
                      <div className="font-normal normal-case"><Link className="text-brand-700 hover:underline" href={`/cases/${id}/sme/${periods.find((x) => x.period_end === p.period_end)?.id ?? periods[i].id}`}>Edit</Link></div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {(["pl", "bs", "cf"] as const).map((sec) => (
                  <Section key={sec} sec={sec} periods={result.periods} />
                ))}
              </tbody>
            </table>
            <p className="mt-1 text-xs text-slate-500">“—” = not provided. Italic values were derived from their parts (for example total assets = current + non-current) because the total was blank.</p>
          </div>
        )}
        <form action={addPeriod.bind(null, id)} className="grid items-end gap-3 rounded-md bg-slate-50 p-3 md:grid-cols-4">
          <div><label className="label">Financial year / period end</label><input className="input" type="date" name="period_end" required /></div>
          <div><label className="label">Period length (months)</label><input className="input" type="number" name="period_months" min={1} max={24} defaultValue={12} required /></div>
          <label className="flex items-center gap-2 pb-2 text-sm"><input type="checkbox" name="audited" defaultChecked /> Audited</label>
          <SubmitButton>+ Add financial period</SubmitButton>
        </form>
      </section>

      {/* ---------- Facilities ---------- */}
      <section className="card">
        <h2 className="mb-1 font-semibold">Company&apos;s existing financing facilities</h2>
        <p className="mb-3 text-xs text-slate-500">Used for DSCR. The director&apos;s personal commitments go on the Director DSR tab.</p>
        <table className="min-w-full text-sm">
          <thead><tr className="border-b border-slate-200"><th className="th">Facility</th><th className="th">Lender</th><th className="th text-right">Instalment / month</th><th className="th text-right">Outstanding</th><th className="th text-right">Limit</th><th className="th"></th></tr></thead>
          <tbody className="divide-y divide-slate-100">
            {facilities.map((f) => (
              <tr key={f.id}>
                <td className="td">{COMMITMENT_LABEL[f.commitment_type as CommitmentType]}</td>
                <td className="td">{f.lender ?? "—"}</td>
                <td className="td text-right">{f.monthly_instalment === null ? <span className="text-rose-700">Missing</span> : formatMYR(f.monthly_instalment)}</td>
                <td className="td text-right">{formatMYR(f.outstanding_balance)}</td>
                <td className="td text-right">{formatMYR(f.credit_limit)}</td>
                <td className="td text-right">
                  <form action={deleteFacility.bind(null, id, f.id)}>
                    <SubmitButton className="text-xs text-rose-700 hover:underline" pendingText="…" confirmMessage="Remove this facility?">Remove</SubmitButton>
                  </form>
                </td>
              </tr>
            ))}
            {facilities.length === 0 && <tr><td colSpan={6} className="td text-slate-500">No existing facilities entered. If the company has none, DSCR covers only the new financing.</td></tr>}
            {facilities.length > 0 && (
              <tr className="font-medium"><td className="td" colSpan={2}>Total</td><td className="td text-right">{existingMonthly === null ? "Incomplete" : formatMYR(existingMonthly)}</td><td colSpan={3} /></tr>
            )}
          </tbody>
        </table>
        <form action={addFacility.bind(null, id)} className="mt-4 grid items-end gap-3 rounded-md bg-slate-50 p-3 md:grid-cols-6">
          <div>
            <label className="label">Type</label>
            <select className="input" name="commitment_type" defaultValue="business">
              {Object.entries(COMMITMENT_LABEL).filter(([k]) => k !== "ptptn").map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </div>
          <div><label className="label">Lender / facility</label><input className="input" name="lender" placeholder="e.g. Bank M term loan" /></div>
          <div><label className="label">Instalment / month (RM)</label><input className="input" name="monthly_instalment" inputMode="decimal" /></div>
          <div><label className="label">Outstanding (RM)</label><input className="input" name="outstanding_balance" inputMode="decimal" /></div>
          <div><label className="label">Limit (RM)</label><input className="input" name="credit_limit" inputMode="decimal" /></div>
          <SubmitButton>Add facility</SubmitButton>
        </form>
      </section>
    </div>
  );
}

function Section({ sec, periods }: { sec: "pl" | "bs" | "cf"; periods: ReturnType<typeof loadSme> extends infer T ? (T extends { result: { periods: infer P } } ? P : never) : never }) {
  const title = { pl: "Profit & loss", bs: "Balance sheet", cf: "Cash flow" }[sec];
  return (
    <>
      <tr className="bg-slate-50"><td colSpan={periods.length + 1} className="px-3 py-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">{title}</td></tr>
      {SME_FIELDS.filter((f) => f.section === sec).map((f) => (
        <tr key={f.key} className="border-b border-slate-100">
          <td className="td">{f.label}</td>
          {periods.map((p) => {
            const v = p.values[f.key];
            const derived = p.derived.includes(f.key);
            return (
              <td key={p.period_end} className={`td text-right ${derived ? "italic text-slate-500" : ""} ${v === undefined || v === null ? "text-slate-400" : ""}`}>
                {v === undefined || v === null ? "—" : v.toLocaleString("en-MY", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}
              </td>
            );
          })}
        </tr>
      ))}
    </>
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
