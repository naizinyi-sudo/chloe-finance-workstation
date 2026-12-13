"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { all, get, newId, run, tx, NOW } from "@/lib/db";
import { audit } from "@/lib/audit";
import { num, str } from "@/lib/format";
import { deleteDocumentFile, processDocument, refreshReviewStatus, storeUpload, type DocumentRow, type FieldRow } from "@/lib/documents";
import { DOC_CATEGORY_LABEL, FS_CATEGORIES, type DocCategory } from "@/engine/extract-fields";
import { INCOME_LABEL } from "@/engine/dsr";
import { SME_FIELDS, type FieldKey, type Statement } from "@/engine/sme";
import { round2 } from "@/engine/money";
import { assertNotDemo } from "@/lib/demo";

const enc = encodeURIComponent;
const docUrl = (caseId: string, docId: string, q: string) => `/cases/${caseId}/documents/${docId}?${q}`;

function loadDoc(caseId: string, docId: string): DocumentRow {
  const d = get<DocumentRow>("SELECT * FROM documents WHERE id = ? AND case_id = ?", docId, caseId);
  if (!d) throw new Error("Document not found for this case");
  return d;
}

export async function uploadDocument(caseId: string, form: FormData) {
  await requireUser();
  let id: string | null = null;
  let err: string | null = null;
  try {
    assertNotDemo("Uploading documents");
    const c = get<{ customer_id: string }>("SELECT customer_id FROM cases WHERE id = ?", caseId);
    if (!c) throw new Error("Case not found");
    const category = str(form, "doc_category") as DocCategory | null;
    if (!category || !(category in DOC_CATEGORY_LABEL)) throw new Error("Choose what kind of document this is");
    const file = form.get("file");
    if (!(file instanceof File)) throw new Error("Choose a file to upload");
    id = await storeUpload({ customerId: c.customer_id, caseId, file, category });
    await processDocument(id);
    run(`UPDATE cases SET updated_at = ${NOW} WHERE id = ?`, caseId);
  } catch (e) {
    err = (e as Error).message;
  }
  revalidatePath(`/cases/${caseId}/documents`);
  if (err || !id) redirect(`/cases/${caseId}/documents?error=${enc(err ?? "Upload failed")}`);
  redirect(docUrl(caseId, id, `ok=${enc("Uploaded and read. Please check each value below against the document.")}`));
}

export async function reprocessDocument(caseId: string, docId: string) {
  await requireUser();
  loadDoc(caseId, docId);
  await processDocument(docId);
  refreshReviewStatus(docId);
  redirect(docUrl(caseId, docId, `ok=${enc("Document read again. Values you already confirmed or rejected were kept.")}`));
}

export async function changeCategory(caseId: string, docId: string, form: FormData) {
  await requireUser();
  const category = str(form, "doc_category") as DocCategory | null;
  if (!category || !(category in DOC_CATEGORY_LABEL)) redirect(docUrl(caseId, docId, `error=${enc("Choose a document type")}`));
  loadDoc(caseId, docId);
  run(`UPDATE documents SET doc_category = ?, updated_at = ${NOW} WHERE id = ?`, category, docId);
  audit("document", docId, "recategorise", { category });
  await processDocument(docId);
  refreshReviewStatus(docId);
  redirect(docUrl(caseId, docId, `ok=${enc(`Type changed to ${DOC_CATEGORY_LABEL[category!]} and read again`)}`));
}

function cleanValue(f: FieldRow, input: string | null): string {
  if (input === null) throw new Error(`${f.field_label}: enter a value or reject it`);
  if (f.value_kind === "text") return input.slice(0, 200);
  const fd = new FormData();
  fd.set("v", input);
  const n = num(fd, "v", f.field_label ?? f.field_key);
  return String(round2(n!));
}

export async function confirmField(caseId: string, docId: string, fieldId: string, form: FormData) {
  await requireUser();
  let err: string | null = null;
  try {
    loadDoc(caseId, docId);
    const f = get<FieldRow>("SELECT * FROM extracted_fields WHERE id = ? AND document_id = ?", fieldId, docId);
    if (!f) throw new Error("Field not found");
    const v = cleanValue(f, str(form, "value"));
    run(`UPDATE extracted_fields SET confirmed_value = ?, status = 'confirmed', method = CASE WHEN ? THEN 'manual' ELSE method END, confirmed_at = ${NOW}, updated_at = ${NOW} WHERE id = ?`,
      v, v !== f.proposed_value, fieldId);
    audit("extracted_field", fieldId, v === f.proposed_value ? "confirm" : "confirm_edited", { key: f.field_key, proposed: f.proposed_value, confirmed: v });
    refreshReviewStatus(docId);
  } catch (e) {
    err = (e as Error).message;
  }
  revalidatePath(`/cases/${caseId}/documents/${docId}`);
  redirect(docUrl(caseId, docId, err ? `error=${enc(err)}` : "") + `#f-${fieldId}`);
}

export async function rejectField(caseId: string, docId: string, fieldId: string) {
  await requireUser();
  loadDoc(caseId, docId);
  run(`UPDATE extracted_fields SET status = 'rejected', confirmed_value = NULL, confirmed_at = NULL, updated_at = ${NOW} WHERE id = ? AND document_id = ?`, fieldId, docId);
  audit("extracted_field", fieldId, "reject", {});
  refreshReviewStatus(docId);
  redirect(docUrl(caseId, docId, "") + `#f-${fieldId}`);
}

export async function reopenField(caseId: string, docId: string, fieldId: string) {
  await requireUser();
  loadDoc(caseId, docId);
  run(`UPDATE extracted_fields SET status = 'pending', confirmed_value = NULL, confirmed_at = NULL, updated_at = ${NOW} WHERE id = ? AND document_id = ?`, fieldId, docId);
  audit("extracted_field", fieldId, "reopen", {});
  refreshReviewStatus(docId);
  redirect(docUrl(caseId, docId, "") + `#f-${fieldId}`);
}

/** Confirms only the HIGH-confidence pending values, exactly as shown. Low-confidence ones must be checked one by one. */
export async function confirmAllHigh(caseId: string, docId: string) {
  await requireUser();
  loadDoc(caseId, docId);
  const rows = all<FieldRow>("SELECT * FROM extracted_fields WHERE document_id = ? AND status = 'pending' AND confidence >= 0.8", docId);
  tx(() => {
    for (const f of rows) run(`UPDATE extracted_fields SET confirmed_value = proposed_value, status = 'confirmed', confirmed_at = ${NOW}, updated_at = ${NOW} WHERE id = ?`, f.id);
  });
  audit("document", docId, "confirm_high_confidence", { count: rows.length });
  refreshReviewStatus(docId);
  redirect(docUrl(caseId, docId, `ok=${enc(`${rows.length} high-confidence value(s) confirmed. Check the remaining ones individually.`)}`));
}

const confirmedMap = (docId: string) =>
  new Map(all<FieldRow>("SELECT * FROM extracted_fields WHERE document_id = ? AND status = 'confirmed'", docId).map((f) => [f.field_key, f]));

export async function applyPayslip(caseId: string, docId: string, form: FormData) {
  await requireUser();
  let err: string | null = null;
  try {
    const d = loadDoc(caseId, docId);
    if (d.doc_category !== "payslip") throw new Error("Only payslips can be applied as income");
    const pending = get<{ n: number }>("SELECT COUNT(*) AS n FROM extracted_fields WHERE document_id = ? AND status = 'pending'", docId)!.n;
    if (pending) throw new Error(`Review all values first (${pending} still waiting for confirm or reject)`);
    const m = confirmedMap(docId);
    const gross = m.get("gross_pay")?.confirmed_value ?? null;
    const net = m.get("net_pay")?.confirmed_value ?? null;
    if (gross === null && net === null) throw new Error("Confirm at least the gross pay or the net pay before applying");
    const type = str(form, "income_type");
    if (!type || !(type in INCOME_LABEL)) throw new Error("Choose the income type");
    const period = m.get("pay_period")?.confirmed_value;
    const id = newId();
    run("INSERT INTO incomes (id, case_id, income_type, description, gross_monthly, net_monthly) VALUES (?,?,?,?,?,?)",
      id, caseId, type, `From payslip${period ? ` ${period}` : ""} (${d.file_name})`.slice(0, 200), gross === null ? null : Number(gross), net === null ? null : Number(net));
    run(`UPDATE documents SET applied_at = ${NOW} WHERE id = ?`, docId);
    run(`UPDATE cases SET updated_at = ${NOW} WHERE id = ?`, caseId);
    audit("income", id, "create_from_document", { document_id: docId, gross, net, type });
  } catch (e) {
    err = (e as Error).message;
  }
  if (err) redirect(docUrl(caseId, docId, `error=${enc(err)}`));
  redirect(`/cases/${caseId}/dsr?ok=${enc("Income line added from the confirmed payslip values. Check the DSR result.")}`);
}

export async function applyFinancials(caseId: string, docId: string, form: FormData) {
  await requireUser();
  let err: string | null = null;
  let summary = "";
  try {
    const d = loadDoc(caseId, docId);
    if (!FS_CATEGORIES.includes(d.doc_category)) throw new Error("Only financial statements can be applied to SME figures");
    const c = get<{ company_id: string | null; case_type: string }>("SELECT company_id, case_type FROM cases WHERE id = ?", caseId)!;
    if (c.case_type !== "sme_financing") throw new Error("Financial statements can only be applied to an SME financing case");
    const pending = get<{ n: number }>("SELECT COUNT(*) AS n FROM extracted_fields WHERE document_id = ? AND status = 'pending'", docId)!.n;
    if (pending) throw new Error(`Review all values first (${pending} still waiting for confirm or reject)`);
    const valid = new Set<string>(SME_FIELDS.map((f) => f.key));
    const values = [...confirmedMap(docId).values()].filter((f) => valid.has(f.field_key) && f.confirmed_value !== null);
    if (!values.length) throw new Error("No confirmed financial figures to apply");

    const target = str(form, "period_id");
    let periodId: string;
    let data: Statement = {};
    if (target && target !== "new") {
      const p = get<{ id: string; data: string }>("SELECT id, data FROM financial_statements WHERE id = ? AND case_id = ?", target, caseId);
      if (!p) throw new Error("Financial period not found");
      periodId = p.id;
      data = JSON.parse(p.data) as Statement;
    } else {
      const end = str(form, "period_end");
      if (!end || !/^\d{4}-\d{2}-\d{2}$/.test(end)) throw new Error("Enter the financial period end date for the new period");
      const months = num(form, "period_months", "Period length") ?? 12;
      if (!Number.isInteger(months) || months < 1 || months > 24) throw new Error("Period length must be 1–24 months");
      if (get("SELECT 1 AS x FROM financial_statements WHERE case_id = ? AND period_end = ?", caseId, end))
        throw new Error(`A period ending ${end} already exists. Choose it from the list instead.`);
      periodId = newId();
      run("INSERT INTO financial_statements (id, case_id, company_id, period_end, period_months, audited, data, source) VALUES (?,?,?,?,?,?, '{}', 'document')",
        periodId, caseId, c.company_id, end, months, form.get("audited") === "on");
    }
    let added = 0;
    let replaced = 0;
    for (const f of values) {
      const k = f.field_key as FieldKey;
      const v = Number(f.confirmed_value);
      if (data[k] === undefined || data[k] === null) added++;
      else if (data[k] !== v) replaced++;
      data[k] = v;
    }
    run(`UPDATE financial_statements SET data = ?, source = 'document', updated_at = ${NOW} WHERE id = ?`, JSON.stringify(data), periodId);
    run(`UPDATE documents SET applied_at = ${NOW} WHERE id = ?`, docId);
    run(`UPDATE cases SET updated_at = ${NOW} WHERE id = ?`, caseId);
    audit("financial_statement", periodId, "update_from_document", { document_id: docId, added, replaced });
    summary = `${added} figure(s) added${replaced ? `, ${replaced} replaced` : ""} from the confirmed document values.`;
  } catch (e) {
    err = (e as Error).message;
  }
  if (err) redirect(docUrl(caseId, docId, `error=${enc(err)}`));
  redirect(`/cases/${caseId}/sme?ok=${enc(summary)}`);
}

export async function deleteDocument(caseId: string, docId: string) {
  await requireUser();
  const d = loadDoc(caseId, docId);
  run("DELETE FROM documents WHERE id = ?", docId);
  deleteDocumentFile(d.storage_path);
  audit("document", docId, "delete", { file_name: d.file_name });
  revalidatePath(`/cases/${caseId}/documents`);
  redirect(`/cases/${caseId}/documents?ok=${enc(`"${d.file_name}" deleted. Figures already applied to the case were kept.`)}`);
}
