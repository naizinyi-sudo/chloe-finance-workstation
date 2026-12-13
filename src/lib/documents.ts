import "server-only";
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { all, dataDir, get, newId, run, tx, NOW } from "./db";
import { audit } from "./audit";
import { detectKind, extractText, MIME } from "./extract-text";
import { detectFields, type DocCategory } from "@/engine/extract-fields";

export const MAX_BYTES = 8 * 1024 * 1024;

export type DocumentRow = {
  id: string;
  customer_id: string;
  case_id: string | null;
  file_name: string;
  storage_path: string;
  mime_type: string | null;
  size_bytes: number | null;
  sha256: string | null;
  doc_category: DocCategory;
  processing_status: "uploaded" | "extracting" | "extracted" | "reviewed" | "failed";
  extracted_text: string | null;
  extraction_method: "pdf_text" | "ocr" | null;
  ocr_confidence: number | null;
  page_count: number | null;
  notes: string;
  applied_at: string | null;
  created_at: string;
};

export type FieldRow = {
  id: string;
  document_id: string;
  field_key: string;
  field_label: string | null;
  raw_text: string | null;
  proposed_value: string | null;
  confirmed_value: string | null;
  status: "pending" | "confirmed" | "rejected";
  confidence: number | null;
  value_kind: "money" | "text";
  note: string | null;
  confirmed_at: string | null;
};

const docsRoot = () => path.join(dataDir(), "documents");

/** Absolute path for a stored file; refuses anything that would escape the documents folder. */
export function filePath(storagePath: string): string {
  const root = path.resolve(docsRoot());
  const p = path.resolve(root, storagePath);
  if (!p.startsWith(root + path.sep)) throw new Error("Invalid storage path");
  return p;
}

/** Strip folders and odd characters from the original name (kept only for display). */
export function cleanName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "document";
  return base.replace(/[^\w.\- ()[\]]+/g, "_").slice(0, 120) || "document";
}

export async function storeUpload(opts: { customerId: string; caseId: string | null; file: File; category: DocCategory }): Promise<string> {
  const { file } = opts;
  if (!file || file.size === 0) throw new Error("Choose a file to upload");
  if (file.size > MAX_BYTES) throw new Error(`File is too large (${(file.size / 1048576).toFixed(1)} MB). The limit is 8 MB. Compress or split it.`);
  const buf = new Uint8Array(await file.arrayBuffer());
  const kind = detectKind(buf);
  if (!kind) throw new Error("Only PDF, JPG and PNG files are accepted (the file content was checked, not just its name).");
  const sha = createHash("sha256").update(buf).digest("hex");
  const dup = get<{ file_name: string }>("SELECT file_name FROM documents WHERE customer_id = ? AND sha256 = ?", opts.customerId, sha);
  if (dup) throw new Error(`This exact file was already uploaded for this customer (as "${dup.file_name}").`);

  const id = newId();
  const ym = new Date().toISOString().slice(0, 7);
  const storage = path.join(ym, `${id}.${kind}`); // never uses the customer's file name on disk
  const abs = filePath(storage);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, buf, { flag: "wx" });
  try {
    run(
      `INSERT INTO documents (id, customer_id, case_id, file_name, storage_path, mime_type, size_bytes, sha256, doc_category, processing_status)
       VALUES (?,?,?,?,?,?,?,?,?, 'uploaded')`,
      id, opts.customerId, opts.caseId, cleanName(file.name), storage, MIME[kind], file.size, sha, opts.category,
    );
  } catch (e) {
    fs.rmSync(abs, { force: true });
    throw e;
  }
  audit("document", id, "upload", { case_id: opts.caseId, category: opts.category, size: file.size, kind });
  return id;
}

/** Read text (PDF text layer or local OCR) and propose fields. Replaces earlier PENDING proposals; confirmed/rejected ones are kept. */
export async function processDocument(id: string): Promise<void> {
  const d = get<DocumentRow>("SELECT * FROM documents WHERE id = ?", id);
  if (!d) throw new Error("Document not found");
  run(`UPDATE documents SET processing_status = 'extracting', updated_at = ${NOW} WHERE id = ?`, id);
  try {
    const buf = new Uint8Array(fs.readFileSync(filePath(d.storage_path)));
    const kind = detectKind(buf);
    if (!kind) throw new Error("Unsupported file content");
    const t = await extractText(buf, kind, dataDir());
    const det = detectFields(t.text, d.doc_category, t.confidence);
    const notes = [...(t.warning ? [t.warning] : []), ...det.notes];
    tx(() => {
      const kept = new Set(
        all<{ field_key: string; raw_text: string | null }>("SELECT field_key, raw_text FROM extracted_fields WHERE document_id = ? AND status <> 'pending'", id)
          .map((r) => `${r.field_key}|${r.raw_text}`),
      );
      run("DELETE FROM extracted_fields WHERE document_id = ? AND status = 'pending'", id);
      for (const c of det.candidates) {
        if (kept.has(`${c.key}|${c.raw}`)) continue;
        run(
          `INSERT INTO extracted_fields (id, document_id, case_id, field_key, field_label, raw_text, proposed_value, status, method, confidence, value_kind, note)
           VALUES (?,?,?,?,?,?,?, 'pending', ?, ?, ?, ?)`,
          newId(), id, d.case_id, c.key, c.label, c.raw.slice(0, 500), String(c.value), t.method === "ocr" ? "ocr" : "pattern", c.confidence, c.kind, c.note ?? null,
        );
      }
      run(
        `UPDATE documents SET processing_status = 'extracted', extracted_text = ?, extraction_method = ?, ocr_confidence = ?, page_count = ?, notes = ?, updated_at = ${NOW} WHERE id = ?`,
        t.text, t.method, t.confidence, t.pages, JSON.stringify(notes), id,
      );
    });
    audit("document", id, "extract", { method: t.method, confidence: t.confidence, fields: det.candidates.length });
  } catch (e) {
    run(`UPDATE documents SET processing_status = 'failed', notes = ?, updated_at = ${NOW} WHERE id = ?`,
      JSON.stringify([`Reading failed: ${(e as Error).message}. You can still enter the figures manually.`]), id);
    audit("document", id, "extract_failed", { error: (e as Error).message });
  }
}

/** Marks the document reviewed once nothing is pending. */
export function refreshReviewStatus(id: string) {
  const pending = get<{ n: number }>("SELECT COUNT(*) AS n FROM extracted_fields WHERE document_id = ? AND status = 'pending'", id)?.n ?? 0;
  const st = get<{ processing_status: string }>("SELECT processing_status FROM documents WHERE id = ?", id)?.processing_status;
  if (st === "extracted" && pending === 0) run(`UPDATE documents SET processing_status = 'reviewed', updated_at = ${NOW} WHERE id = ?`, id);
  if (st === "reviewed" && pending > 0) run(`UPDATE documents SET processing_status = 'extracted', updated_at = ${NOW} WHERE id = ?`, id);
}

export function deleteDocumentFile(storagePath: string) {
  try {
    fs.rmSync(filePath(storagePath), { force: true });
  } catch {
    /* already gone */
  }
}
