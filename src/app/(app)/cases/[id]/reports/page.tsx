import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { get } from "@/lib/db";
import type { Case, Customer } from "@/lib/types";
import { formatDateTime } from "@/lib/format";
import { listReports } from "@/lib/reports";
import { findFonts } from "@/lib/pdf-render";
import { CaseTabs } from "@/components/CaseTabs";
import { Flash, StatusBadge, SyntheticBadge, TypeBadge } from "@/components/Badges";
import { SubmitButton } from "@/components/SubmitButton";
import { deleteReportVersion, generateReport } from "./actions";

const LANG_LABEL = { en: "English", zh: "中文", bilingual: "English + 中文" } as const;

export default async function ReportsPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { id } = await params;
  const { ok, error } = await searchParams;
  await requireUser();
  const c = get<Case>("SELECT * FROM cases WHERE id = ?", id);
  if (!c) notFound();
  const cu = get<Customer>("SELECT * FROM customers WHERE id = ?", c.customer_id)!;
  const reports = listReports(id);
  const sme = c.case_type === "sme_financing";
  const hasCredit = !!get("SELECT 1 AS x FROM credit_reports WHERE case_id = ?", id);
  const pendingDocs = get<{ n: number }>("SELECT COUNT(*) AS n FROM documents WHERE case_id = ? AND processing_status = 'extracted'", id)!.n;
  const fontOk = !!findFonts();
  const zh = cu.preferred_language === "zh";

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div>
        <Link href={`/customers/${cu.id}`} className="text-sm text-slate-500 hover:underline">← {cu.full_name}</Link>
        <h1 className="mt-1 flex flex-wrap items-center gap-2 text-2xl font-semibold">
          {c.reference_code} <TypeBadge type={c.case_type} /> <StatusBadge status={c.status} /> <SyntheticBadge show={!!c.is_synthetic} />
        </h1>
      </div>
      <CaseTabs caseId={id} active="reports" caseType={c.case_type} />
      <Flash ok={ok} error={error} />

      <section className="card space-y-4">
        <div>
          <h2 className="font-semibold">Create a PDF report</h2>
          <p className="text-xs text-slate-500">
            Uses the data saved in this case right now. Missing figures show as “—” and are listed under “Information still needed”; nothing is estimated.
            Every report says it is indicative only, is not a bank decision and does not guarantee approval. Each report is saved as a new version; earlier versions are kept unchanged.
          </p>
        </div>
        {!fontOk && <div className="rounded-md bg-rose-50 p-3 text-sm text-rose-800">No Chinese font found on this PC, so only English reports can be made. See README section 4e.</div>}
        {pendingDocs > 0 && <div className="rounded-md bg-amber-50 p-3 text-sm text-amber-900">{pendingDocs} document(s) still need review. Values from them are not in the report until you confirm and apply them.</div>}
        {!!c.is_synthetic && <div className="rounded-md bg-rose-50 p-3 text-sm text-rose-800">This is a sample case. The PDF will carry a “SYNTHETIC TEST DATA” banner and watermark on every page.</div>}

        <form action={generateReport.bind(null, id)} className="space-y-4">
          <fieldset>
            <legend className="label">Language(s)</legend>
            <div className="flex flex-wrap gap-4 text-sm">
              <label className="flex items-center gap-2"><input type="checkbox" name="lang_en" defaultChecked={!zh} /> English</label>
              <label className="flex items-center gap-2"><input type="checkbox" name="lang_zh" defaultChecked={zh} disabled={!fontOk} /> 中文</label>
              <label className="flex items-center gap-2"><input type="checkbox" name="lang_bilingual" disabled={!fontOk} /> English + 中文 in one PDF</label>
            </div>
            <p className="mt-1 text-xs text-slate-500">Customer&apos;s preferred language: {zh ? "中文" : "English"}.</p>
          </fieldset>
          <fieldset>
            <legend className="label">Sections</legend>
            <div className="flex flex-wrap gap-4 text-sm">
              <label className="flex items-center gap-2"><input type="checkbox" name="s_loan" defaultChecked /> Financing &amp; repayment</label>
              <label className="flex items-center gap-2"><input type="checkbox" name="s_dsr" defaultChecked /> {sme ? "Director DSR" : "DSR"}</label>
              {sme && <label className="flex items-center gap-2"><input type="checkbox" name="s_sme" defaultChecked /> Company financials &amp; DSCR</label>}
              <label className="flex items-center gap-2"><input type="checkbox" name="s_credit" defaultChecked={hasCredit} /> Credit report review</label>
              <label className="flex items-center gap-2"><input type="checkbox" name="s_flags" defaultChecked /> Points to note &amp; information still needed</label>
            </div>
            <p className="mt-1 text-xs text-slate-500">Case summary and the important notice are always included. Leave out the credit review if the report is going to the customer and you prefer to discuss it in person.</p>
          </fieldset>
          <div className="grid gap-3 md:grid-cols-2">
            <div><label className="label">Consultant&apos;s notes (English)</label><textarea className="input min-h-24" name="notes_en" maxLength={3000} /></div>
            <div><label className="label">顾问备注（中文）</label><textarea className="input min-h-24" name="notes_zh" maxLength={3000} /></div>
          </div>
          <p className="-mt-2 text-xs text-slate-500">Notes are printed exactly as typed: English notes in English/bilingual reports, 中文 notes in 中文/bilingual reports. They are not translated.</p>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="full_ic" /> Show full IC number (default: masked, e.g. 900101-**-**78)
          </label>
          <SubmitButton pendingText="Creating PDF…">Create report</SubmitButton>
        </form>
      </section>

      <section className="card">
        <h2 className="mb-3 font-semibold">Saved reports</h2>
        {reports.length === 0 ? (
          <p className="text-sm text-slate-500">No reports yet.</p>
        ) : (
          <table className="min-w-full text-sm">
            <thead><tr className="border-b border-slate-200"><th className="th">Version</th><th className="th">Language</th><th className="th">Created</th><th className="th">Size</th><th className="th"></th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {reports.map((r) => {
                const o = JSON.parse(r.options || "{}") as { showFullIc?: boolean };
                return (
                  <tr key={r.id}>
                    <td className="td font-medium">v{r.version}</td>
                    <td className="td">{LANG_LABEL[r.language]}{o.showFullIc && <span className="ml-2 rounded bg-amber-100 px-1.5 text-xs text-amber-900">full IC</span>}</td>
                    <td className="td">{formatDateTime(r.created_at)}</td>
                    <td className="td">{r.size_bytes ? `${Math.round(r.size_bytes / 1024)} KB` : "—"}</td>
                    <td className="td">
                      <div className="flex justify-end gap-3">
                        <a className="text-brand-700 hover:underline" href={`/reports/${r.id}/file`} target="_blank" rel="noopener">Open</a>
                        <a className="text-brand-700 hover:underline" href={`/reports/${r.id}/file?download`}>Download</a>
                        <form action={deleteReportVersion.bind(null, id, r.id)}>
                          <SubmitButton className="text-rose-700 hover:underline" pendingText="…" confirmMessage={`Delete report v${r.version} (${LANG_LABEL[r.language]})? The PDF file is removed and cannot be recovered.`}>Delete</SubmitButton>
                        </form>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        <p className="mt-3 text-xs text-slate-500">PDFs are stored only on this PC. Nothing is sent to the customer or a bank automatically; share a report yourself after checking it.</p>
      </section>
    </div>
  );
}
