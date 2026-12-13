"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { get, newId, run } from "@/lib/db";
import { audit } from "@/lib/audit";
import { str } from "@/lib/format";
import { buildModel, buildReportDoc, deleteReportFile, nextVersion, type Lang, type ReportVersionRow, writeReportPdf } from "@/lib/reports";
import { renderPdf } from "@/lib/pdf-render";

const enc = encodeURIComponent;

export async function generateReport(caseId: string, form: FormData) {
  await requireUser();
  let err: string | null = null;
  let version = 0;
  try {
    const langs = (["en", "zh", "bilingual"] as Lang[]).filter((l) => form.get(`lang_${l}`) === "on");
    if (!langs.length) throw new Error("Choose at least one language");
    const sections = {
      loan: form.get("s_loan") === "on",
      dsr: form.get("s_dsr") === "on",
      sme: form.get("s_sme") === "on",
      credit: form.get("s_credit") === "on",
      flags: form.get("s_flags") === "on",
    };
    const showFullIc = form.get("full_ic") === "on";
    const notesEn = str(form, "notes_en")?.slice(0, 3000) ?? null;
    const notesZh = str(form, "notes_zh")?.slice(0, 3000) ?? null;
    version = nextVersion(caseId);
    const model = buildModel(caseId, { showFullIc, notesEn, notesZh, version });
    if (!model) throw new Error("Case not found");
    const ref = model.case.ref.replace(/[^A-Za-z0-9-]/g, "");
    for (const lang of langs) {
      const options = { lang, sections, showFullIc };
      const doc = buildReportDoc(model, { lang, sections });
      const buf = await renderPdf(doc);
      const rel = `${caseId}/${ref}_v${version}_${lang}_${newId().slice(0, 8)}.pdf`;
      const { sha256 } = writeReportPdf(rel, buf);
      const id = newId();
      run(
        `INSERT INTO report_versions (id, case_id, version, language, content, options, analysis_ids, pdf_path, sha256, size_bytes) VALUES (?,?,?,?,?,?,?,?,?,?)`,
        id, caseId, version, lang, JSON.stringify({ model, doc }), JSON.stringify(options), "[]", rel, sha256, buf.length,
      );
      audit("report", id, "create", { case_id: caseId, version, lang, full_ic: showFullIc, synthetic: model.synthetic });
    }
  } catch (e) {
    err = (e as Error).message;
  }
  revalidatePath(`/cases/${caseId}/reports`);
  redirect(`/cases/${caseId}/reports?${err ? `error=${enc(err)}` : `ok=${enc(`Report version ${version} created. Open it to check before sharing.`)}`}`);
}

export async function deleteReportVersion(caseId: string, reportId: string) {
  await requireUser();
  const r = get<ReportVersionRow>("SELECT * FROM report_versions WHERE id = ? AND case_id = ?", reportId, caseId);
  if (r) {
    deleteReportFile(r.pdf_path);
    run("DELETE FROM report_versions WHERE id = ?", reportId);
    audit("report", reportId, "delete", { case_id: caseId, version: r.version, lang: r.language });
  }
  revalidatePath(`/cases/${caseId}/reports`);
  redirect(`/cases/${caseId}/reports?ok=${enc("Report deleted")}`);
}
