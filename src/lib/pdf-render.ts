import fs from "node:fs";
import PDFDocument from "pdfkit";
import type { Block, ReportDoc } from "@/engine/report";

/**
 * Renders a ReportDoc to PDF with pdfkit. Chinese text uses a font already installed in Windows
 * (only the characters used are embedded). Override with REPORT_FONT_REGULAR / REPORT_FONT_BOLD (paths to .ttf/.ttc).
 */

type FontSpec = { path: string; family?: string };
const CANDIDATES: [FontSpec, FontSpec][] = [
  [{ path: "C:/Windows/Fonts/Deng.ttf" }, { path: "C:/Windows/Fonts/Dengb.ttf" }],
  [{ path: "C:/Windows/Fonts/msyh.ttc", family: "Microsoft YaHei" }, { path: "C:/Windows/Fonts/msyhbd.ttc", family: "Microsoft YaHei Bold" }],
  [{ path: "C:/Windows/Fonts/simhei.ttf" }, { path: "C:/Windows/Fonts/simhei.ttf" }],
];

export function findFonts(): [FontSpec, FontSpec] | null {
  const r = process.env.REPORT_FONT_REGULAR?.trim();
  const b = process.env.REPORT_FONT_BOLD?.trim();
  if (r && fs.existsSync(r)) return [{ path: r }, { path: b && fs.existsSync(b) ? b : r }];
  return CANDIDATES.find(([a, c]) => fs.existsSync(a.path) && fs.existsSync(c.path)) ?? null;
}

const C = {
  brand: "#0f5c4d",
  text: "#1e293b",
  muted: "#64748b",
  line: "#e2e8f0",
  fill: "#f1f5f9",
  error: "#b91c1c",
  warning: "#b45309",
  info: "#475569",
  banner: "#be123c",
};

/** Replace characters the bundled Windows fonts lack (e.g. U+2212 minus) so nothing prints as a blank gap. */
const GLYPH_FIX: [RegExp, string][] = [[/−/g, "-"], [/ /g, " "]];
const fixText = (s: string) => GLYPH_FIX.reduce((t, [re, r]) => t.replace(re, r), s);
function sanitise(doc: ReportDoc): ReportDoc {
  return JSON.parse(JSON.stringify(doc), (_k, v) => (typeof v === "string" ? fixText(v) : v)) as ReportDoc;
}

export async function renderPdf(input: ReportDoc): Promise<Buffer> {
  const doc = sanitise(input);
  const fonts = findFonts();
  const needsCjk = doc.lang !== "en";
  if (!fonts && needsCjk) throw new Error("No Chinese font found on this PC (looked for DengXian, Microsoft YaHei, SimHei). Set REPORT_FONT_REGULAR in .env.local.");

  const pdf = new PDFDocument({
    size: "A4",
    margins: { top: 56, bottom: 64, left: 50, right: 50 },
    bufferPages: true,
    info: { Title: doc.title, Author: "Chloe Finance Workstation", Subject: doc.subtitle },
  });
  const chunks: Buffer[] = [];
  pdf.on("data", (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((res, rej) => {
    pdf.on("end", () => res(Buffer.concat(chunks)));
    pdf.on("error", rej);
  });

  if (fonts) {
    fonts[0].family ? pdf.registerFont("R", fonts[0].path, fonts[0].family) : pdf.registerFont("R", fonts[0].path);
    fonts[1].family ? pdf.registerFont("B", fonts[1].path, fonts[1].family) : pdf.registerFont("B", fonts[1].path);
  } else {
    pdf.registerFont("R", "Helvetica");
    pdf.registerFont("B", "Helvetica-Bold");
  }

  const left = pdf.page.margins.left;
  const width = pdf.page.width - pdf.page.margins.left - pdf.page.margins.right;
  const bottom = () => pdf.page.height - pdf.page.margins.bottom;
  const ensure = (h: number) => {
    if (pdf.y + h > bottom()) pdf.addPage();
  };

  // ---- header ----
  pdf.font("B").fontSize(18).fillColor(C.brand).text(doc.title, left, pdf.y, { width });
  pdf.moveDown(0.2);
  pdf.font("R").fontSize(9).fillColor(C.muted).text(doc.subtitle, { width });
  pdf.moveDown(0.6);
  if (doc.banner) {
    const h = 22;
    pdf.rect(left, pdf.y, width, h).fill(C.banner);
    pdf.font("B").fontSize(10).fillColor("#ffffff").text(doc.banner, left, pdf.y + 6, { width, align: "center" });
    pdf.y += 10;
  }

  const sectionTitle = (t: string) => {
    ensure(40);
    pdf.moveDown(0.8);
    pdf.font("B").fontSize(12).fillColor(C.brand).text(t, left, pdf.y, { width });
    const y = pdf.y + 2;
    pdf.moveTo(left, y).lineTo(left + width, y).lineWidth(0.6).strokeColor(C.line).stroke();
    pdf.y = y + 6;
  };

  const kv = (rows: [string, string][]) => {
    const lw = width * 0.5;
    const vw = width - lw - 8;
    for (const [k, v] of rows) {
      pdf.fontSize(9.5);
      const hk = pdf.font("R").heightOfString(k, { width: lw });
      const hv = pdf.font("B").heightOfString(v, { width: vw }); // values are drawn bold: measure them bold
      pdf.font("R");
      const h = Math.max(hk, hv) + 4;
      ensure(h);
      const y = pdf.y;
      pdf.fillColor(C.muted).text(k, left, y, { width: lw });
      pdf.font("B").fillColor(C.text).text(v, left + lw + 8, y, { width: vw, align: "right" });
      pdf.y = y + h;
      pdf.moveTo(left, pdf.y - 2).lineTo(left + width, pdf.y - 2).lineWidth(0.3).strokeColor(C.line).stroke();
    }
    pdf.moveDown(0.4);
  };

  const table = (b: Extract<Block, { type: "table" }>) => {
    const n = b.head.length;
    const first = n <= 2 ? width * 0.6 : width * (n >= 4 ? 0.4 : 0.5);
    const rest = (width - first) / Math.max(1, n - 1);
    const widths = [first, ...Array(n - 1).fill(rest)];
    const pad = 4;
    const drawRow = (cells: string[], header: boolean) => {
      pdf.font(header ? "B" : "R").fontSize(header ? 8.5 : 9);
      const h = Math.max(...cells.map((c, i) => pdf.heightOfString(c, { width: widths[i] - pad * 2 }))) + pad * 2;
      if (pdf.y + h > bottom()) {
        pdf.addPage();
        if (!header) drawRow(b.head, true);
      }
      const y = pdf.y;
      if (header) pdf.rect(left, y, width, h).fill(C.fill);
      let x = left;
      cells.forEach((c, i) => {
        pdf.fillColor(header ? C.muted : C.text).font(header ? "B" : "R").fontSize(header ? 8.5 : 9)
          .text(c, x + pad, y + pad, { width: widths[i] - pad * 2, align: (b.align?.[i] ?? "l") === "r" ? "right" : "left" });
        x += widths[i];
      });
      pdf.y = y + h;
      pdf.moveTo(left, pdf.y).lineTo(left + width, pdf.y).lineWidth(0.3).strokeColor(C.line).stroke();
    };
    pdf.moveDown(0.3);
    drawRow(b.head, true);
    for (const r of b.rows) drawRow(r, false);
    pdf.moveDown(0.6);
  };

  const flags = (b: Extract<Block, { type: "flags" }>) => {
    for (const it of b.items) {
      const color = it.level === "error" ? C.error : it.level === "warning" ? C.warning : C.info;
      pdf.font("R").fontSize(9.5);
      const h = pdf.heightOfString(it.text, { width: width - 14 }) + (it.sub ? pdf.heightOfString(it.sub, { width: width - 14 }) : 0) + 6;
      ensure(h);
      const y = pdf.y;
      pdf.circle(left + 4, y + 5.5, 2.6).fill(color);
      pdf.fillColor(C.text).text(it.text, left + 14, y, { width: width - 14 });
      if (it.sub) pdf.fillColor(C.muted).fontSize(9).text(it.sub, left + 14, pdf.y + 1, { width: width - 14 });
      pdf.y += 4;
    }
  };

  const para = (b: Extract<Block, { type: "para" }>) => {
    pdf.font(b.tone === "strong" ? "B" : "R").fontSize(b.tone === "muted" ? 8.8 : 9.5);
    ensure(pdf.heightOfString(b.text, { width }) + 6);
    pdf.fillColor(b.tone === "muted" ? C.muted : C.text).text(b.text, left, pdf.y, { width });
    if (b.sub) pdf.fillColor(C.muted).text(b.sub, left, pdf.y + 1, { width });
    pdf.moveDown(0.5);
  };

  for (const s of doc.sections) {
    sectionTitle(s.title);
    for (const b of s.blocks) {
      if (b.type === "kv") kv(b.rows);
      else if (b.type === "table") table(b);
      else if (b.type === "flags") flags(b);
      else para(b);
    }
  }

  // ---- footer, page numbers, sample watermark ----
  const range = pdf.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i++) {
    pdf.switchToPage(i);
    const savedBottom = pdf.page.margins.bottom;
    pdf.page.margins.bottom = 0; // writing in the footer area must not trigger a new page
    const y = pdf.page.height - 40;
    const conf = doc.lang === "en" ? "Confidential" : doc.lang === "zh" ? "机密" : "Confidential / 机密";
    pdf.font("R").fontSize(7.5).fillColor(C.muted);
    pdf.text(`${conf} · ${doc.subtitle}`, left, y, { width: width - 60, lineBreak: false, height: 10, ellipsis: true });
    pdf.text(`${i + 1} / ${range.count}`, left + width - 60, y, { width: 60, align: "right", lineBreak: false });
    if (doc.banner) {
      pdf.save();
      pdf.rotate(-35, { origin: [pdf.page.width / 2, pdf.page.height / 2] });
      pdf.font("B").fontSize(64).fillColor(C.banner).fillOpacity(0.07)
        .text(doc.lang === "zh" ? "样本 SAMPLE" : "SAMPLE", 0, pdf.page.height / 2 - 40, { width: pdf.page.width, align: "center", lineBreak: false });
      pdf.restore();
      pdf.fillOpacity(1);
    }
    pdf.page.margins.bottom = savedBottom;
  }
  pdf.end();
  return done;
}
