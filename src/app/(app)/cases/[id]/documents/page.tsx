import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { all, get } from "@/lib/db";
import type { Case } from "@/lib/types";
import { formatDate } from "@/lib/format";
import { DOC_CATEGORY_LABEL, type DocCategory } from "@/engine/extract-fields";
import { CaseTabs } from "@/components/CaseTabs";
import { Flash, StatusBadge, SyntheticBadge, TypeBadge } from "@/components/Badges";
import { SubmitButton } from "@/components/SubmitButton";
import { uploadDocument } from "./actions";
import { DOC_STATUS } from "@/lib/constants";

type Row = {
  id: string; file_name: string; doc_category: DocCategory; processing_status: string; size_bytes: number; created_at: string;
  extraction_method: string | null; ocr_confidence: number | null; applied_at: string | null; pending: number; confirmed: number; total: number;
};



const CATEGORY_ORDER: DocCategory[] = ["payslip", "ea_form", "bank_statement", "pl", "balance_sheet", "cash_flow", "ctos", "ccris", "ssm", "company_profile", "ic", "other"];

export default async function DocumentsPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { id } = await params;
  const { ok, error } = await searchParams;
  await requireUser();
  const c = get<Case>("SELECT * FROM cases WHERE id = ?", id);
  if (!c) notFound();
  const customer = get<{ id: string; full_name: string }>("SELECT id, full_name FROM customers WHERE id = ?", c.customer_id)!;
  const docs = all<Row>(
    `SELECT d.*, (SELECT COUNT(*) FROM extracted_fields f WHERE f.document_id = d.id AND f.status = 'pending') AS pending,
            (SELECT COUNT(*) FROM extracted_fields f WHERE f.document_id = d.id AND f.status = 'confirmed') AS confirmed,
            (SELECT COUNT(*) FROM extracted_fields f WHERE f.document_id = d.id) AS total
     FROM documents d WHERE d.case_id = ? ORDER BY d.created_at DESC`,
    id,
  );
  const suggested: DocCategory = c.case_type === "sme_financing" ? "pl" : "payslip";

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div>
        <Link href={`/customers/${customer.id}`} className="text-sm text-slate-500 hover:underline">← {customer.full_name}</Link>
        <h1 className="mt-1 flex flex-wrap items-center gap-2 text-2xl font-semibold">
          {c.reference_code} <TypeBadge type={c.case_type} /> <StatusBadge status={c.status} /> <SyntheticBadge show={!!c.is_synthetic} />
        </h1>
      </div>
      <CaseTabs caseId={id} active="documents" caseType={c.case_type} />
      <Flash ok={ok} error={error} />

      <section className="card">
        <h2 className="mb-1 font-semibold">Upload a document</h2>
        <p className="mb-3 text-xs text-slate-500">
          PDF, JPG or PNG, up to 8 MB. Files are stored only on this PC (outside OneDrive) and read locally; nothing is sent to the internet.
          Values found are <strong>suggestions only</strong>: none are used in any calculation until you confirm them.
          Only upload documents the customer has authorised you to use.
        </p>
        <form action={uploadDocument.bind(null, id)} className="grid items-end gap-3 md:grid-cols-[1fr_1.4fr_auto]">
          <div>
            <label className="label">Document type</label>
            <select className="input" name="doc_category" defaultValue={suggested} required>
              {CATEGORY_ORDER.map((k) => <option key={k} value={k}>{DOC_CATEGORY_LABEL[k]}</option>)}
            </select>
          </div>
          <div>
            <label className="label">File</label>
            <input className="input" type="file" name="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" required />
          </div>
          <SubmitButton pendingText="Uploading and reading… (images can take ~10 s)">Upload and read</SubmitButton>
        </form>
        <p className="mt-2 text-xs text-slate-500">
          Automatic field detection: payslips, EA forms, bank statements (totals) and financial statements. Other types are stored with their text for reference.
          CTOS / CCRIS analysis arrives in Phase 5.
        </p>
      </section>

      <section className="card">
        <h2 className="mb-3 font-semibold">Documents for this case</h2>
        <table className="min-w-full text-sm">
          <thead>
            <tr className="border-b border-slate-200">
              <th className="th">File</th><th className="th">Type</th><th className="th">Read by</th><th className="th">Review</th><th className="th">Uploaded</th><th className="th"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {docs.map((d) => (
              <tr key={d.id}>
                <td className="td max-w-72 truncate" title={d.file_name}>{d.file_name}<div className="text-xs text-slate-400">{(d.size_bytes / 1024).toFixed(0)} KB</div></td>
                <td className="td">{DOC_CATEGORY_LABEL[d.doc_category]}</td>
                <td className="td text-xs">{d.extraction_method === "ocr" ? `OCR (${Math.round(d.ocr_confidence ?? 0)}%)` : d.extraction_method === "pdf_text" ? "PDF text" : "—"}</td>
                <td className="td">
                  <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${DOC_STATUS[d.processing_status]?.cls}`}>{DOC_STATUS[d.processing_status]?.label}</span>
                  {d.total > 0 && <div className="mt-1 text-xs text-slate-500">{d.confirmed} confirmed · {d.pending} pending</div>}
                  {d.applied_at && <div className="text-xs text-emerald-700">Applied to case</div>}
                </td>
                <td className="td text-xs">{formatDate(d.created_at)}</td>
                <td className="td text-right"><Link className="btn-secondary px-3 py-1 text-xs" href={`/cases/${id}/documents/${d.id}`}>{d.pending ? "Review" : "Open"}</Link></td>
              </tr>
            ))}
            {docs.length === 0 && <tr><td colSpan={6} className="td text-slate-500">No documents uploaded for this case yet.</td></tr>}
          </tbody>
        </table>
      </section>
    </div>
  );
}
