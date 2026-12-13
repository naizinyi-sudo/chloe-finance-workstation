import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { all, get } from "@/lib/db";
import type { Case } from "@/lib/types";
import { formatDate, formatMYR } from "@/lib/format";
import { loadCredit, type CreditReportRow } from "@/lib/credit-data";
import { BAND_LABEL, FACILITY_TYPES, type Band } from "@/engine/credit";
import { CaseTabs } from "@/components/CaseTabs";
import { Flash, StatusBadge, SyntheticBadge, TypeBadge } from "@/components/Badges";
import { FlagList } from "@/components/Flags";
import { SubmitButton } from "@/components/SubmitButton";
import { addCreditFacility, addReport, deleteCreditFacility, deleteReport, saveCreditAnalysis, updateReport } from "./actions";

const BAND_CLS: Record<Band, string> = {
  clean: "bg-emerald-100 text-emerald-800",
  watch: "bg-amber-100 text-amber-900",
  concern: "bg-orange-100 text-orange-900",
  serious: "bg-rose-100 text-rose-800",
};

function Conduct({ values }: { values: (number | null)[] }) {
  if (!values.length) return <span className="text-xs text-slate-400">Not entered</span>;
  return (
    <span className="inline-flex gap-0.5" title="Months in arrears, most recent first">
      {values.map((v, i) => (
        <span key={i} className={`inline-flex h-5 w-5 items-center justify-center rounded text-[10px] font-semibold ${v === null ? "bg-slate-100 text-slate-400" : v === 0 ? "bg-emerald-100 text-emerald-800" : v === 1 ? "bg-amber-200 text-amber-900" : v === 2 ? "bg-orange-300 text-orange-950" : "bg-rose-500 text-white"}`}>
          {v === null ? "–" : v}
        </span>
      ))}
    </span>
  );
}

function ReportFields({ r, docs, defaultScore }: { r?: CreditReportRow; docs: { id: string; file_name: string; doc_category: string }[]; defaultScore?: string }) {
  const tri = (v: number | null | undefined) => (v === null || v === undefined ? "" : v ? "yes" : "no");
  return (
    <div className="grid gap-3 md:grid-cols-4">
      <div><label className="label">Bureau</label><select className="input" name="bureau" defaultValue={r?.bureau ?? "ccris"}><option value="ccris">CCRIS (Bank Negara)</option><option value="ctos">CTOS</option></select></div>
      <div><label className="label">Report is for</label><select className="input" name="subject" defaultValue={r?.subject ?? "individual"}><option value="individual">Individual / director</option><option value="company">Company</option></select></div>
      <div><label className="label">Report date</label><input className="input" type="date" name="report_date" defaultValue={r?.report_date ?? ""} /></div>
      <div><label className="label">CTOS score (300–850)</label><input className="input" name="score" inputMode="numeric" defaultValue={r?.score ?? defaultScore ?? ""} /></div>
      <div><label className="label">Bankruptcy record</label><select className="input" name="bankruptcy" defaultValue={tri(r?.bankruptcy)}><option value="">Not checked yet</option><option value="no">No</option><option value="yes">Yes</option></select></div>
      <div><label className="label">Legal / litigation cases</label><input className="input" name="legal_cases" inputMode="numeric" placeholder="blank = not checked" defaultValue={r?.legal_cases ?? ""} /></div>
      <div><label className="label">Dishonoured cheques</label><input className="input" name="dishonoured_cheques" inputMode="numeric" placeholder="blank = not checked" defaultValue={r?.dishonoured_cheques ?? ""} /></div>
      <div><label className="label">Credit applications in 12 months</label><input className="input" name="enquiries_12m" inputMode="numeric" defaultValue={r?.enquiries_12m ?? ""} /></div>
      {!r && (
        <div className="md:col-span-2">
          <label className="label">Linked document (optional)</label>
          <select className="input" name="document_id" defaultValue={docs[0]?.id ?? ""}>
            <option value="">None</option>
            {docs.map((d) => <option key={d.id} value={d.id}>{d.file_name} ({d.doc_category.toUpperCase()})</option>)}
          </select>
        </div>
      )}
      <div className={r ? "md:col-span-4" : "md:col-span-2"}><label className="label">Notes (optional)</label><input className="input" name="notes" defaultValue={r?.notes ?? ""} placeholder="e.g. customer explained the 2-month arrears: medical leave" /></div>
    </div>
  );
}

export default async function CreditPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { id } = await params;
  const { ok, error } = await searchParams;
  await requireUser();
  const c = get<Case>("SELECT * FROM cases WHERE id = ?", id);
  if (!c) notFound();
  const customer = get<{ id: string; full_name: string }>("SELECT id, full_name FROM customers WHERE id = ?", c.customer_id)!;
  const reports = loadCredit(id);
  const docs = all<{ id: string; file_name: string; doc_category: string }>(
    "SELECT id, file_name, doc_category FROM documents WHERE case_id = ? AND doc_category IN ('ctos','ccris') ORDER BY created_at DESC", id);
  const confirmedScore = get<{ v: string }>(
    `SELECT f.confirmed_value AS v FROM extracted_fields f JOIN documents d ON d.id = f.document_id
     WHERE d.case_id = ? AND f.field_key = 'ctos_score' AND f.status = 'confirmed' ORDER BY f.confirmed_at DESC LIMIT 1`, id)?.v;

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div>
        <Link href={`/customers/${customer.id}`} className="text-sm text-slate-500 hover:underline">← {customer.full_name}</Link>
        <h1 className="mt-1 flex flex-wrap items-center gap-2 text-2xl font-semibold">
          {c.reference_code} <TypeBadge type={c.case_type} /> <StatusBadge status={c.status} /> <SyntheticBadge show={!!c.is_synthetic} />
        </h1>
      </div>
      <CaseTabs caseId={id} active="credit" caseType={c.case_type} />
      <Flash ok={ok} error={error} />

      {reports.map(({ row, facilities, result }) => (
        <section key={row.id} id={`r-${row.id}`} className="card space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-semibold">
              {row.bureau.toUpperCase()} · {row.subject === "company" ? "Company" : "Individual / director"}
              <span className="ml-2 text-sm font-normal text-slate-500">report date {formatDate(row.report_date)}{row.score !== null ? ` · score ${row.score}` : ""}</span>
            </h2>
            <span className={`rounded-full px-3 py-1 text-sm font-medium ${BAND_CLS[result.band]}`}>
              {result.flags.some((f) => f.level === "error") ? "Provisional · " : ""}{BAND_LABEL[result.band].en}
            </span>
          </div>
          <div className="grid gap-3 text-sm sm:grid-cols-3 lg:grid-cols-6">
            <M label="Facilities" v={String(result.totals.count)} />
            <M label="Total limits" v={formatMYR(result.totals.limit)} />
            <M label="Outstanding" v={formatMYR(result.totals.outstanding)} />
            <M label="Instalments / month" v={formatMYR(result.totals.instalment)} />
            <M label="Worst arrears (12m)" v={result.worstArrears === null ? "—" : `${result.worstArrears} month(s)`} warn={(result.worstArrears ?? 0) >= 2} />
            <M label="Card / OD usage" v={result.revolvingUtilisationPct === null ? "—" : `${result.revolvingUtilisationPct}%`} warn={(result.revolvingUtilisationPct ?? 0) >= 90} />
          </div>
          <FlagList flags={result.flags} />

          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead><tr className="border-b border-slate-200"><th className="th">Facility</th><th className="th text-right">Limit</th><th className="th text-right">Outstanding</th><th className="th text-right">Instalment</th><th className="th">12-month conduct (latest first)</th><th className="th">Status</th><th className="th"></th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {result.facilities.map((f, i) => (
                  <tr key={facilities[i].id}>
                    <td className="td">{FACILITY_TYPES[f.facility_type].en}<div className="text-xs text-slate-500">{f.lender ?? ""}</div></td>
                    <td className="td text-right">{formatMYR(f.limit_amount)}</td>
                    <td className="td text-right">{formatMYR(f.outstanding)}{f.utilisation_pct !== null && <div className="text-xs text-slate-500">{f.utilisation_pct}% used</div>}</td>
                    <td className="td text-right">{formatMYR(f.instalment)}</td>
                    <td className="td"><Conduct values={f.conduct} /></td>
                    <td className="td text-xs">
                      {[f.special_attention && "Special attention", f.legal_action && "Legal action", f.restructured && "Restructured"].filter(Boolean).join(", ") || "—"}
                    </td>
                    <td className="td text-right">
                      <form action={deleteCreditFacility.bind(null, id, row.id, facilities[i].id)}>
                        <SubmitButton className="text-xs text-rose-700 hover:underline" pendingText="…" confirmMessage="Remove this facility?">Remove</SubmitButton>
                      </form>
                    </td>
                  </tr>
                ))}
                {facilities.length === 0 && <tr><td colSpan={7} className="td text-slate-500">No facilities entered yet. If the report shows none, leave this empty.</td></tr>}
              </tbody>
            </table>
          </div>

          <form action={addCreditFacility.bind(null, id, row.id)} className="grid items-end gap-3 rounded-md bg-slate-50 p-3 md:grid-cols-6">
            <div><label className="label">Type</label><select className="input" name="facility_type" defaultValue="housing">{Object.entries(FACILITY_TYPES).map(([k, v]) => <option key={k} value={k}>{v.en}</option>)}</select></div>
            <div><label className="label">Lender</label><input className="input" name="lender" /></div>
            <div><label className="label">Limit (RM)</label><input className="input" name="limit_amount" inputMode="decimal" /></div>
            <div><label className="label">Outstanding (RM)</label><input className="input" name="outstanding" inputMode="decimal" /></div>
            <div><label className="label">Instalment / month</label><input className="input" name="instalment" inputMode="decimal" /></div>
            <div><label className="label">12-month conduct</label><input className="input font-mono" name="conduct_12m" placeholder="000100000000" /></div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="special_attention" /> Special attention</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="legal_action" /> Legal action</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="restructured" /> Restructured / AKPK</label>
            <div className="md:col-span-2 text-xs text-slate-500">Conduct: number of instalments in arrears each month, most recent first, as shown in CCRIS. Use “-” for no data.</div>
            <SubmitButton>Add facility</SubmitButton>
          </form>

          <details className="rounded-md border border-slate-200 p-3">
            <summary className="cursor-pointer text-sm font-medium text-slate-600">Edit report details{row.notes ? ` · Note: ${row.notes}` : ""}</summary>
            <form action={updateReport.bind(null, id, row.id)} className="mt-3 space-y-3">
              <ReportFields r={row} docs={docs} />
              <SubmitButton pendingText="Saving…">Save details</SubmitButton>
            </form>
            <form action={deleteReport.bind(null, id, row.id)} className="mt-3 border-t border-slate-100 pt-3">
              <SubmitButton className="btn-danger" pendingText="Deleting…" confirmMessage="Delete this credit report and all its facilities? This cannot be undone.">Delete this credit report</SubmitButton>
            </form>
          </details>
        </section>
      ))}

      <section className="card">
        <h2 className="mb-1 font-semibold">{reports.length ? "Add another credit report" : "Add a credit report"}</h2>
        <p className="mb-3 text-xs text-slate-500">
          Type the details from the CTOS or CCRIS report (upload it on the Documents tab to keep a copy and view its text). Leave items blank if you have not checked them yet. Blank is shown as “not checked”, never as clean.
          {confirmedScore && ` The score ${confirmedScore} confirmed from an uploaded document is pre-filled.`}
        </p>
        <form action={addReport.bind(null, id)} className="space-y-3">
          <ReportFields docs={docs} defaultScore={confirmedScore} />
          <SubmitButton>Add credit report</SubmitButton>
        </form>
      </section>

      {reports.length > 0 && (
        <section className="card">
          <form action={saveCreditAnalysis.bind(null, id)} className="flex flex-wrap items-end gap-2">
            <div className="min-w-64 flex-1"><label className="label">Label for this snapshot (optional)</label><input className="input" name="label" placeholder="e.g. CCRIS Dec 2026" /></div>
            <SubmitButton pendingText="Saving…">Save credit analysis to history</SubmitButton>
          </form>
          <p className="mt-2 text-xs text-slate-500">Bands are a rule-of-thumb summary for your own assessment, not a bank&apos;s credit decision, and do not guarantee approval or rejection.</p>
        </section>
      )}
    </div>
  );
}

function M({ label, v, warn }: { label: string; v: string; warn?: boolean }) {
  return (
    <div className="rounded-md border border-slate-200 p-2.5">
      <div className="text-xs text-slate-500">{label}</div>
      <div className={`font-semibold ${warn ? "text-rose-700" : "text-brand-900"}`}>{v}</div>
    </div>
  );
}
