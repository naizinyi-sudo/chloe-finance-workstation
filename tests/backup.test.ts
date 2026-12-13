import { afterAll, beforeAll, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { BackupError, extractArchive, passwordMatches, safeArchivePath, writeArchive } from "@/lib/backup-core";

const PW = "Backup-Test-Pass-2026";
let dir: string;
let src: string;

beforeAll(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "cfw-backup-test-"));
  src = path.join(dir, "src");
  fs.mkdirSync(path.join(src, "documents", "2026-12"), { recursive: true });
  fs.mkdirSync(path.join(src, "reports", "case1"), { recursive: true });
  // a real SQLite DB (synthetic) so we test the database survives the round trip
  const d = new DatabaseSync(path.join(src, "chloe-finance.db"));
  d.exec("CREATE TABLE customers (id TEXT, full_name TEXT); INSERT INTO customers VALUES ('1', '[SAMPLE] 陈美玲');");
  d.close();
  fs.writeFileSync(path.join(src, "documents", "2026-12", "a.pdf"), crypto.randomBytes(300_000)); // incompressible
  fs.writeFileSync(path.join(src, "documents", "2026-12", "empty.png"), Buffer.alloc(0));
  fs.writeFileSync(path.join(src, "reports", "case1", "r.pdf"), Buffer.from("%PDF-1.7 synthetic".repeat(5000)));
});
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

const entries = () => [
  { path: "manifest.json", data: Buffer.from(JSON.stringify({ app: "cfw", synthetic: true })) },
  { path: "chloe-finance.db", file: path.join(src, "chloe-finance.db") },
  { path: "documents/2026-12/a.pdf", file: path.join(src, "documents", "2026-12", "a.pdf") },
  { path: "documents/2026-12/empty.png", file: path.join(src, "documents", "2026-12", "empty.png") },
  { path: "reports/case1/r.pdf", file: path.join(src, "reports", "case1", "r.pdf") },
];
const sha = (f: string) => crypto.createHash("sha256").update(fs.readFileSync(f)).digest("hex");

describe("encrypted backup", () => {
  it("round trip restores every file byte-for-byte, and the database opens", async () => {
    const out = path.join(dir, "b1.cfwbak");
    const r = await writeArchive(out, PW, entries());
    expect(r.files).toBe(5);
    expect(fs.existsSync(`${out}.part`)).toBe(false);
    const raw = fs.readFileSync(out);
    expect(raw.includes(Buffer.from("SAMPLE"))).toBe(false); // nothing readable without the password
    expect(raw.includes(Buffer.from("%PDF"))).toBe(false);
    expect(passwordMatches(out, PW)).toBe(true);
    expect(passwordMatches(out, "wrong-password-123A")).toBe(false);
    const dest = path.join(dir, "x1");
    const files = await extractArchive(out, PW, dest);
    expect(files.map((f) => f.path)).toEqual(entries().map((e) => e.path));
    for (const e of entries().slice(1)) expect(sha(path.join(dest, ...e.path.split("/")))).toBe(sha((e as { file: string }).file));
    const d = new DatabaseSync(path.join(dest, "chloe-finance.db"));
    expect((d.prepare("SELECT full_name FROM customers").get() as { full_name: string }).full_name).toBe("[SAMPLE] 陈美玲");
    d.close();
  }, 30000);

  it("wrong password is refused before anything is written", async () => {
    const out = path.join(dir, "b2.cfwbak");
    await writeArchive(out, PW, entries());
    const dest = path.join(dir, "x2");
    await expect(extractArchive(out, "Not-The-Password-1", dest)).rejects.toMatchObject({ code: "wrong_password" });
    expect(fs.existsSync(dest)).toBe(false);
  }, 30000);

  it("a single changed byte anywhere is detected (never restored)", async () => {
    const out = path.join(dir, "b3.cfwbak");
    await writeArchive(out, PW, entries());
    const size = fs.statSync(out).size;
    for (const pos of [60, Math.floor(size / 2), size - 20, size - 3]) {
      const bad = path.join(dir, `bad-${pos}.cfwbak`);
      const b = fs.readFileSync(out);
      b[pos] ^= 0x01;
      fs.writeFileSync(bad, b);
      await expect(extractArchive(bad, PW, path.join(dir, `xb-${pos}`)), `byte ${pos}`).rejects.toBeInstanceOf(BackupError);
    }
    const header = fs.readFileSync(out);
    header[20] ^= 0x01; // salt → key differs → wrong password
    fs.writeFileSync(path.join(dir, "badhdr.cfwbak"), header);
    await expect(extractArchive(path.join(dir, "badhdr.cfwbak"), PW, path.join(dir, "xh"))).rejects.toBeInstanceOf(BackupError);
  }, 60000);

  it("truncated file and non-backup file are refused", async () => {
    const out = path.join(dir, "b4.cfwbak");
    await writeArchive(out, PW, entries());
    const t = path.join(dir, "trunc.cfwbak");
    fs.writeFileSync(t, fs.readFileSync(out).subarray(0, 5000));
    await expect(extractArchive(t, PW, path.join(dir, "xt"))).rejects.toBeInstanceOf(BackupError);
    const n = path.join(dir, "notbackup.cfwbak");
    fs.writeFileSync(n, Buffer.from("%PDF-1.7 this is not a backup".repeat(10)));
    await expect(extractArchive(n, PW, path.join(dir, "xn"))).rejects.toMatchObject({ code: "not_a_backup" });
  }, 30000);

  it("an archive containing a path outside the data folders is refused", async () => {
    const out = path.join(dir, "evil.cfwbak");
    await writeArchive(out, PW, [{ path: "documents/../../evil.txt", data: Buffer.from("x") }]);
    await expect(extractArchive(out, PW, path.join(dir, "xe"))).rejects.toMatchObject({ code: "unexpected_file" });
    expect(fs.existsSync(path.join(dir, "evil.txt"))).toBe(false);
    for (const p of ["../x", "documents/..", "C:/Windows/x", "/etc/passwd", "documents\\..\\x", "other/file", ""]) expect(safeArchivePath(p), p).toBe(false);
    for (const p of ["chloe-finance.db", "documents/2026-12/a.pdf", "reports/abc/R_v1_en_1.pdf"]) expect(safeArchivePath(p), p).toBe(true);
  }, 30000);
});
