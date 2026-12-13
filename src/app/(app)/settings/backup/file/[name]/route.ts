import fs from "node:fs";
import { Readable } from "node:stream";
import { currentUser } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { backupPath } from "@/lib/backup";
import { isDemo } from "@/lib/demo";

/** Download a backup file (signed-in only). The file is encrypted; it is useless without its password. */
export async function GET(_req: Request, { params }: { params: Promise<{ name: string }> }) {
  if (!(await currentUser())) return new Response("Not signed in", { status: 401 });
  if (isDemo()) return new Response("Switched off in this public demo.", { status: 403 });
  const { name } = await params;
  let p: string;
  try {
    p = backupPath(decodeURIComponent(name));
  } catch {
    return new Response("Not found", { status: 404 });
  }
  if (!fs.existsSync(p)) return new Response("Not found", { status: 404 });
  const size = fs.statSync(p).size;
  audit("backup", name, "download", {});
  return new Response(Readable.toWeb(fs.createReadStream(p)) as ReadableStream, {
    headers: {
      "Content-Type": "application/octet-stream",
      "Content-Length": String(size),
      "Content-Disposition": `attachment; filename="${decodeURIComponent(name)}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
