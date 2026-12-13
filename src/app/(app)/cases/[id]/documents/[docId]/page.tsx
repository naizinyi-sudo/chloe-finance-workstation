import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { all, get } from "@/lib/db";
import type { Case } from "@/lib/types";
import { DOC_STATUS } from "@/lib/constants";
import { formatMYR } from "@/lib/format";
import type { DocumentRow, FieldRow } from "@/lib/documents";
import { DOC_CATEGORY_LABEL, FS_CATEGORIES, type DocCategory } from "@/engine/extract-fields";
import { INCOME_LABEL } from "@/engine/dsr";
import { Flash } from "@/components/Badges";
import { SubmitButton } from "@/components/SubmitButton";
import {
  applyFinancials, applyPayslip, changeCategory, confirmAllHigh, confirmField, deleteDocument, rejectField, reopenField, reprocessDocument,
} from "../actions";

export default async function ReviewPage({ params, searchParams }: { params: Promise<{ id: string; docId: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { id, docId } = await params;
  const { ok, error } = await searchParams;
  await requireUser();
  const d = get<DocumentRow>("SELECT * FROM documents WHERE id = ? AND case_id = ?", docId, id);
  if (!d) notFound();
  const c = get<Case>("SELECT * FROM cases WHERE id = ?", id)!;
  const fields = all<FieldRow>("SELECT * FROM extracted_fields WHERE document_id = ? ORDER BY created_at, rowid", docId);
  const notes = JSON.parse(d.notes || "[]") as string[];
  const pending = fields.filter((f) => f.status === "pending");
  const highPending = pending.filter((f) => (f.confidence ?? 0) >= 0.8).length;
  const confirmed = fields.filter((f) => f.status === "confirmed");
  const periods = all<{ id: string; period_end: string }>("SELECT id, period_end FROM financial_statements WHERE case_id = ? ORDER BY period_end DESC", id);
  const isImage = d.mime_type?.startsWith("image/");
  const fileUrl = `/documents/${d.id}/file`;
  const isFs = FS_CATEGORIES.includes(d.doc_category);

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <div>
        <Link href={`/cases/${id}/documents`} className="text-sm text-slate-500 hover:underline">← {c.reference_code}: Documents</Link>
        <h1 className="mt-1 flex flex-wrap items-center gap-2 text-2xl font-semibold">
          <span className="max-w-xl truncate">{d.file_name}</span>
          <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${DOC_STATUS[d.processing_status]?.cls}`}>{DOC_STATUS[d.processing_status]?.label}</span>
        </h1>
        <p className="text-sm text-slate-500">
          {DOC_CATEGORY_LABEL[d.doc_category]} · {d.extraction_method === "ocr" ? `read with OCR, confidence ${Math.round(d.ocr_confidence ?? 0)}%` : d.extraction_method === "pdf_text" ? `PDF text, ${d.page_count} page(s)` : "not read"}
          {" · "}<a className="text-brand-700 hover:underline" href={fileUrl} target="_blank" rel="noopener">Open original</a>
          {" · "}<a className="text-brand-700 hover:underline" href={`${fileUrl}?download`}>Download</a>
        </p>
      </div>
      <Flash ok={ok} error={error} />

      {notes.length > 0 && (
        <ul className="space-y-1">
          {notes.map((n, i) => (
            <li key={i} className={`rounded-md px-3 py-2 text-sm ${n.startsWith("Cross-check passed") ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-900"}`}>{n}</li>
          ))}
        </ul>
      )}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
        {/* ---- Left: the document itself ---- */}
        <section className="card space-y-3">
          <h2 className="font-semibold">Document</h2>
          {isImage ? (
            // eslint-disable-next-line @next/next/no-img-element
            <a href={fileUrl} target="_blank" rel="noopener"><img src={fileUrl} alt={d.file_name} className="max-h-[70vh] w-full rounded border border-slate-200 object-contain" /></a>
          ) : (
            <p className="text-sm text-slate-600">PDF: <a className="text-brand-700 hover:underline" href={fileUrl} target="_blank" rel="noopener">open it in a new tab</a> to compare side by side.</p>
          )}
          <details open={!isImage}>
            <summary className="cursor-pointer text-sm font-medium text-slate-600">Text read from the document</summary>
            <pre className="mt-2 max-h-[60vh] overflow-auto whitespace-pre-wrap rounded bg-slate-50 p-3 text-xs text-slate-700">{d.extracted_text || "(no text)"}</pre>
          </details>
        </section>

        {/* ---- Right: values to review ---- */}
        <section className="card space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold">Values found: check each one against the document</h2>
            {highPending > 0 && (
              <form action={confirmAllHigh.bind(null, id, docId)}>
                <SubmitButton className="btn-secondary px-3 py-1 text-xs" pendingText="…" confirmMessage={`Confirm the ${highPending} high-confidence value(s) exactly as shown? Only do this after checking them against the document.`}>
                  Confirm {highPending} high-confidence
                </SubmitButton>
              </form>
            )}
          </div>
          <p className="text-xs text-slate-500">Nothing here is used in calculations until you confirm it. You can correct a value before confirming. Rejected values are ignored.</p>

          {fields.length === 0 && <p className="text-sm text-slate-500">No values were detected automatically. Enter the figures manually on the case tabs.</p>}
          <div className="divide-y divide-slate-100">
            {fields.map((f) => {
              const low = (f.confidence ?? 0) < 0.8;
              return (
                <div key={f.id} id={`f-${f.id}`} className={`py-3 ${f.status === "rejected" ? "opacity-50" : ""}`}>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-medium">{f.field_label}</div>
                      <div className="truncate text-xs text-slate-500" title={f.raw_text ?? ""}>Read from: “{f.raw_text}”</div>
                      {f.note && <div className="text-xs text-slate-500">{f.note}</div>}
                    </div>
                    <div className="text-right text-xs">
                      {f.status === "pending" && (low ? <span className="rounded bg-amber-100 px-1.5 py-0.5 text-amber-900">Check carefully</span> : <span className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-600">High confidence</span>)}
                      {f.status === "confirmed" && <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-emerald-800">Confirmed{f.confirmed_value !== f.proposed_value ? " (edited)" : ""}</span>}
                      {f.status === "rejected" && <span className="rounded bg-slate-200 px-1.5 py-0.5 text-slate-700">Rejected</span>}
                    </div>
                  </div>
                  {f.status === "pending" ? (
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <form action={confirmField.bind(null, id, docId, f.id)} className="flex items-center gap-2">
                        <input className="input w-44 text-right" name="value" defaultValue={f.proposed_value ?? ""} inputMode={f.value_kind === "money" ? "decimal" : "text"} aria-label={`${f.field_label} value`} />
                        <SubmitButton className="btn-primary px-3 py-1.5 text-xs" pendingText="…">Confirm</SubmitButton>
                      </form>
                      <form action={rejectField.bind(null, id, docId, f.id)}>
                        <SubmitButton className="btn-secondary px-3 py-1.5 text-xs" pendingText="…">Reject</SubmitButton>
                      </form>
                    </div>
                  ) : (
                    <div className="mt-1 flex items-center gap-3 text-sm">
                      {f.status === "confirmed" && <strong>{f.value_kind === "money" ? formatMYR(f.confirmed_value) : f.confirmed_value}</strong>}
                      {f.status === "confirmed" && f.confirmed_value !== f.proposed_value && <span className="text-xs text-slate-500">(read as {f.proposed_value})</span>}
                      <form action={reopenField.bind(null, id, docId, f.id)}>
                        <SubmitButton className="text-xs text-brand-700 hover:underline" pendingText="…">Undo</SubmitButton>
                      </form>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* ---- Apply ---- */}
          {d.doc_category === "payslip" && (
            <div className="rounded-md bg-slate-50 p-3">
              <h3 className="text-sm font-semibold">Use confirmed values as income</h3>
              {pending.length > 0 ? (
                <p className="mt-1 text-xs text-slate-600">Confirm or reject the {pending.length} remaining value(s) first.</p>
              ) : !confirmed.some((f) => f.field_key === "gross_pay" || f.field_key === "net_pay") ? (
                <p className="mt-1 text-xs text-slate-600">No confirmed gross or net pay to use. Enter the income manually on the Income, commitments &amp; DSR tab.</p>
              ) : (
                <form action={applyPayslip.bind(null, id, docId)} className="mt-2 flex flex-wrap items-end gap-2">
                  <div>
                    <label className="label">Add as income type</label>
                    <select className="input" name="income_type" defaultValue="basic_salary">
                      {Object.entries(INCOME_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                    </select>
                  </div>
                  <SubmitButton
                    pendingText="Adding…"
                    confirmMessage={`${d.applied_at ? "This payslip was ALREADY applied once. Add it again? " : ""}Add one income line with gross ${formatMYR(confirmed.find((f) => f.field_key === "gross_pay")?.confirmed_value ?? null)} and net ${formatMYR(confirmed.find((f) => f.field_key === "net_pay")?.confirmed_value ?? null)} to this case?`}
                  >
                    Add to Income & DSR
                  </SubmitButton>
                  <p className="w-full text-xs text-slate-500">
                    One line is added with the confirmed gross and net pay. If the pay includes commission or overtime that the bank counts at a lower %, split it on the DSR tab.
                    For variable income, banks usually want an average of 3–6 payslips.
                  </p>
                </form>
              )}
            </div>
          )}

          {isFs && c.case_type === "sme_financing" && (
            <div className="rounded-md bg-slate-50 p-3">
              <h3 className="text-sm font-semibold">Use confirmed values in SME financials</h3>
              {pending.length > 0 ? (
                <p className="mt-1 text-xs text-slate-600">Confirm or reject the {pending.length} remaining value(s) first.</p>
              ) : !confirmed.some((f) => f.value_kind === "money") ? (
                <p className="mt-1 text-xs text-slate-600">No confirmed figures to apply. Enter them manually on the SME financials tab.</p>
              ) : (
                <form action={applyFinancials.bind(null, id, docId)} className="mt-2 grid items-end gap-2 md:grid-cols-2">
                  <div className="md:col-span-2">
                    <label className="label">Put the figures into</label>
                    <select className="input" name="period_id" defaultValue={periods[0]?.id ?? "new"}>
                      {periods.map((p) => <option key={p.id} value={p.id}>Existing period ending {p.period_end} (confirmed values replace existing ones)</option>)}
                      <option value="new">A new period (enter details below)</option>
                    </select>
                  </div>
                  <div><label className="label">New period end (only for a new period)</label><input className="input" type="date" name="period_end" /></div>
                  <div className="flex items-end gap-3">
                    <div><label className="label">Months</label><input className="input w-20" type="number" name="period_months" min={1} max={24} defaultValue={12} /></div>
                    <label className="flex items-center gap-2 pb-2 text-sm"><input type="checkbox" name="audited" defaultChecked /> Audited</label>
                  </div>
                  <div className="md:col-span-2">
                    <SubmitButton pendingText="Applying…" confirmMessage={`Apply ${confirmed.length} confirmed value(s) to SME financials? Matching figures already in that period will be replaced.`}>
                      Apply to SME financials
                    </SubmitButton>
                  </div>
                </form>
              )}
            </div>
          )}
          {isFs && c.case_type !== "sme_financing" && <p className="text-xs text-slate-500">Financial statements can be applied only on SME financing cases.</p>}
        </section>
      </div>

      <section className="card flex flex-wrap items-end gap-4">
        <form action={changeCategory.bind(null, id, docId)} className="flex items-end gap-2">
          <div>
            <label className="label">Wrong document type?</label>
            <select className="input" name="doc_category" defaultValue={d.doc_category}>
              {(Object.keys(DOC_CATEGORY_LABEL) as DocCategory[]).map((k) => <option key={k} value={k}>{DOC_CATEGORY_LABEL[k]}</option>)}
            </select>
          </div>
          <SubmitButton className="btn-secondary" pendingText="Reading…">Change type and read again</SubmitButton>
        </form>
        <form action={reprocessDocument.bind(null, id, docId)}>
          <SubmitButton className="btn-secondary" pendingText="Reading…">Read again</SubmitButton>
        </form>
        <form action={deleteDocument.bind(null, id, docId)} className="ml-auto">
          <SubmitButton className="btn-danger" pendingText="Deleting…" confirmMessage={`Permanently delete "${d.file_name}" and its extracted values from this PC? This cannot be undone. Figures already applied to the case are kept.`}>
            Delete document
          </SubmitButton>
        </form>
      </section>
    </div>
  );
}
