import fs from "node:fs";
import path from "node:path";

/**
 * Local text extraction. Nothing leaves this PC:
 *  - PDFs with a text layer: read with unpdf (pdf.js), no OCR needed.
 *  - Images (JPG/PNG): OCR with tesseract.js using the English + Malay language files
 *    bundled in node_modules (no download at runtime).
 */

export type Kind = "pdf" | "png" | "jpg";

export interface TextResult {
  text: string;
  method: "pdf_text" | "ocr";
  /** OCR mean confidence 0–100 (null for PDF text). */
  confidence: number | null;
  pages: number;
  warning?: string;
}

const MAX_TEXT = 400_000;

export function detectKind(buf: Uint8Array): Kind | null {
  if (buf.length >= 5 && buf[0] === 0x25 && buf[1] === 0x50 && buf[2] === 0x44 && buf[3] === 0x46 && buf[4] === 0x2d) return "pdf"; // %PDF-
  if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return "png";
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "jpg";
  return null;
}

export const MIME: Record<Kind, string> = { pdf: "application/pdf", png: "image/png", jpg: "image/jpeg" };

async function pdfText(buf: Uint8Array): Promise<TextResult> {
  const { extractText, getDocumentProxy } = await import("unpdf");
  const doc = await getDocumentProxy(new Uint8Array(buf));
  const { totalPages, text } = await extractText(doc, { mergePages: false });
  const pages = (text as string[]).map((t, i) => `--- Page ${i + 1} ---\n${t}`);
  const joined = pages.join("\n").slice(0, MAX_TEXT);
  const meaningful = (text as string[]).join("").replace(/\s/g, "").length;
  return {
    text: joined,
    method: "pdf_text",
    confidence: null,
    pages: totalPages,
    warning:
      meaningful < 20
        ? "This PDF has no readable text layer (it is probably a scan). Upload the pages as JPG or PNG photos/screenshots so they can be read with OCR, or type the figures in manually."
        : undefined,
  };
}

/** Copies the bundled language files into one folder (tesseract.js reads all languages from a single langPath). */
function langDir(dataDir: string): string {
  const dir = path.join(dataDir, "ocr-lang");
  fs.mkdirSync(dir, { recursive: true });
  for (const code of ["eng", "msa"]) {
    const target = path.join(dir, `${code}.traineddata.gz`);
    if (fs.existsSync(target)) continue;
    const pkgDir = path.join(process.cwd(), "node_modules", "@tesseract.js-data", code);
    fs.copyFileSync(path.join(pkgDir, "4.0.0_best_int", `${code}.traineddata.gz`), target);
  }
  return dir;
}

async function ocr(buf: Uint8Array, dataDir: string): Promise<TextResult> {
  const { createWorker } = await import("tesseract.js");
  const worker = await createWorker(["eng", "msa"], 1, {
    langPath: langDir(dataDir),
    cachePath: path.join(dataDir, "ocr-cache"),
    cacheMethod: "none",
    gzip: true,
  });
  try {
    const { data } = await worker.recognize(Buffer.from(buf));
    const conf = Math.round(data.confidence ?? 0);
    return {
      text: (data.text ?? "").slice(0, MAX_TEXT),
      method: "ocr",
      confidence: conf,
      pages: 1,
      warning:
        conf < 60
          ? `Text recognition confidence is low (${conf}%). The photo may be blurred, skewed or low resolution, so check every value carefully or upload a clearer image.`
          : undefined,
    };
  } finally {
    await worker.terminate();
  }
}

export async function extractText(buf: Uint8Array, kind: Kind, dataDir: string): Promise<TextResult> {
  return kind === "pdf" ? pdfText(buf) : ocr(buf, dataDir);
}
