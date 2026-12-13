import fs from "node:fs";
import { currentUser } from "@/lib/auth";
import { get } from "@/lib/db";
import { filePath, type DocumentRow } from "@/lib/documents";
import { audit } from "@/lib/audit";

/** Serves an uploaded document to the signed-in user only. Never cached; opened inline or downloaded. */
export async function GET(req: Request, { params }: { params: Promise<{ docId: string }> }) {
  const user = await currentUser();
  if (!user) return new Response("Not signed in", { status: 401 });
  const { docId } = await params;
  const d = get<DocumentRow>("SELECT * FROM documents WHERE id = ?", docId);
  if (!d) return new Response("Not found", { status: 404 });
  let buf: Buffer;
  try {
    buf = fs.readFileSync(filePath(d.storage_path));
  } catch {
    return new Response("File missing from storage", { status: 404 });
  }
  const download = new URL(req.url).searchParams.has("download");
  if (download) audit("document", d.id, "download", {});
  const name = encodeURIComponent(d.file_name);
  return new Response(new Uint8Array(buf), {
    headers: {
      "Content-Type": d.mime_type ?? "application/octet-stream",
      "Content-Length": String(buf.length),
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename*=UTF-8''${name}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
    },
  });
}
