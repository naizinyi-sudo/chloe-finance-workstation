import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream as NodeWebStream } from "node:stream/web";
import { currentUser } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { BACKUP_EXT, backupsDir } from "@/lib/backup";
import { MAGIC } from "@/lib/backup-core";
import { isDemo } from "@/lib/demo";

const MAX = 8 * 1024 ** 3; // 8 GB

/** Receives a .cfwbak file (raw body, streamed to disk) so a backup on a USB drive can be restored. Signed-in, same-origin only. */
export async function PUT(req: Request) {
  if (!(await currentUser())) return Response.json({ error: "Not signed in" }, { status: 401 });
  if (isDemo()) return Response.json({ error: "Switched off in this public demo." }, { status: 403 });
  const origin = req.headers.get("origin");
  // Behind Tailscale Serve the browser's address arrives as X-Forwarded-Host (same rule as Next's server-action check).
  // Safe to trust: the server listens on 127.0.0.1 only, so only a proxy on this PC can set it.
  const host = req.headers.get("x-forwarded-host")?.split(",")[0].trim() || req.headers.get("host");
  let originHost = "";
  try { originHost = origin ? new URL(origin).host : ""; } catch { /* malformed Origin → refused below */ }
  if (!originHost || !host || originHost !== host) return Response.json({ error: "Refused" }, { status: 403 });
  const len = Number(req.headers.get("content-length") ?? "0");
  if (len > MAX) return Response.json({ error: "File too large" }, { status: 413 });
  const raw = decodeURIComponent(req.headers.get("x-file-name") ?? "backup");
  const base = path.basename(raw).replace(/\.cfwbak$/i, "").replace(/[^A-Za-z0-9._-]/g, "_").slice(0, 80) || "backup";
  if (!req.body) return Response.json({ error: "No file" }, { status: 400 });
  fs.mkdirSync(backupsDir(), { recursive: true });
  let name = `uploaded-${base}${BACKUP_EXT}`;
  if (fs.existsSync(path.join(backupsDir(), name))) name = `uploaded-${base}-${Date.now()}${BACKUP_EXT}`;
  const dest = path.join(backupsDir(), name);
  const part = `${dest}.part`;
  let n = 0;
  try {
    await pipeline(
      Readable.fromWeb(req.body as unknown as NodeWebStream),
      async function* (src: AsyncIterable<Buffer>) {
        for await (const c of src) {
          n += c.length;
          if (n > MAX) throw new Error("File too large");
          yield c;
        }
      },
      fs.createWriteStream(part, { flags: "wx" }),
    );
    const fd = fs.openSync(part, "r");
    const head = Buffer.alloc(8);
    fs.readSync(fd, head, 0, 8, 0);
    fs.closeSync(fd);
    if (!head.equals(MAGIC)) throw new Error("This is not a Chloe Finance Workstation backup file (.cfwbak).");
    fs.renameSync(part, dest);
  } catch (e) {
    fs.rmSync(part, { force: true });
    return Response.json({ error: (e as Error).message }, { status: 400 });
  }
  audit("backup", name, "upload", { bytes: n });
  return Response.json({ name });
}
