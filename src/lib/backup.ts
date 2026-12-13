import "server-only";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { dataDir, db, dbPath, get, newId, pauseDb, resumeDb } from "./db";
import { audit } from "./audit";
import { getSetting, setSetting } from "./settings";
import { extractArchive, passwordMatches, writeArchive, type Entry } from "./backup-core";

export const BACKUP_EXT = ".cfwbak";
export const backupsDir = () => path.join(dataDir(), "backups");
const NAME_RE = /^[A-Za-z0-9._-]{1,120}\.cfwbak$/;

export type BackupFile = { name: string; size: number; modified: string };

export function backupPath(name: string): string {
  if (!NAME_RE.test(name)) throw new Error("Invalid backup file name");
  const p = path.join(backupsDir(), name);
  if (path.dirname(p) !== path.resolve(backupsDir())) throw new Error("Invalid backup file name");
  return p;
}

export function listBackups(): BackupFile[] {
  const dir = backupsDir();
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((n) => NAME_RE.test(n))
    .map((n) => {
      const st = fs.statSync(path.join(dir, n));
      return { name: n, size: st.size, modified: st.mtime.toISOString() };
    })
    .sort((a, b) => (a.modified < b.modified ? 1 : -1));
}

function walk(root: string, prefix: string): Entry[] {
  if (!fs.existsSync(root)) return [];
  const out: Entry[] = [];
  for (const d of fs.readdirSync(root, { withFileTypes: true })) {
    if (d.name.endsWith(".part")) continue;
    const full = path.join(root, d.name);
    if (d.isDirectory()) out.push(...walk(full, `${prefix}/${d.name}`));
    else if (d.isFile()) out.push({ path: `${prefix}/${d.name}`, file: full });
  }
  return out;
}

function migrationNames(): string[] {
  return fs.readdirSync(path.join(process.cwd(), "db", "migrations")).filter((f) => f.endsWith(".sql")).sort();
}

function stamp(d = new Date()) {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

/** Creates an encrypted backup of the database, documents and reports. Returns the file name. */
export async function createBackup(password: string, prefix = "CFW-backup"): Promise<{ name: string; bytes: number; files: number }> {
  fs.mkdirSync(backupsDir(), { recursive: true });
  const tmpDir = path.join(dataDir(), "tmp");
  fs.mkdirSync(tmpDir, { recursive: true });
  const snap = path.join(tmpDir, `snapshot-${newId()}.db`);
  try {
    // Consistent copy of the live database, including anything still in the WAL.
    db().exec(`VACUUM INTO '${snap.replace(/'/g, "''")}'`);
    const counts = {
      customers: get<{ n: number }>("SELECT COUNT(*) AS n FROM customers")!.n,
      cases: get<{ n: number }>("SELECT COUNT(*) AS n FROM cases")!.n,
      documents: get<{ n: number }>("SELECT COUNT(*) AS n FROM documents")!.n,
      reports: get<{ n: number }>("SELECT COUNT(*) AS n FROM report_versions")!.n,
    };
    const entries: Entry[] = [
      { path: "manifest.json", data: Buffer.from(JSON.stringify({ app: "Chloe Finance Workstation", format: 1, created_at: new Date().toISOString(), migrations: migrationNames(), counts })) },
      { path: "chloe-finance.db", file: snap },
      ...walk(path.join(dataDir(), "documents"), "documents"),
      ...walk(path.join(dataDir(), "reports"), "reports"),
    ];
    let name = `${prefix}-${stamp()}${BACKUP_EXT}`;
    if (fs.existsSync(path.join(backupsDir(), name))) name = `${prefix}-${stamp()}-${newId().slice(0, 4)}${BACKUP_EXT}`;
    const r = await writeArchive(path.join(backupsDir(), name), password, entries);
    setSetting("last_backup_at", new Date().toISOString());
    audit("backup", name, "create", { bytes: r.bytes, files: r.files, ...counts });
    return { name, ...r };
  } finally {
    fs.rmSync(snap, { force: true });
  }
}

export function lastBackupAt(): string | null {
  return getSetting("last_backup_at");
}

export { passwordMatches };

/**
 * Restores a backup, replacing ALL current data.
 * 1. decrypt + verify everything into a staging folder; 2. check the database; 3. automatic safety backup of the current data
 * (same password); 4. swap folders; if anything fails, the current data is put back.
 */
export async function restoreBackup(name: string, password: string): Promise<{ safetyBackup: string; files: number }> {
  const file = backupPath(name);
  if (!fs.existsSync(file)) throw new Error("Backup file not found");
  const id = newId().slice(0, 8);
  const staging = path.join(dataDir(), `.restore-${id}`);
  const replaced = path.join(dataDir(), `.replaced-${id}`);
  try {
    const files = await extractArchive(file, password, staging);
    const stagedDb = path.join(staging, "chloe-finance.db");
    if (!fs.existsSync(stagedDb)) throw new Error("The backup does not contain a database.");
    // check the database before touching anything
    const d = new DatabaseSync(stagedDb);
    try {
      const ok = (d.prepare("PRAGMA integrity_check").get() as Record<string, string>)["integrity_check"];
      if (ok !== "ok") throw new Error("The database inside the backup failed its integrity check.");
      const known = new Set(migrationNames());
      const theirs = (d.prepare("SELECT name FROM schema_migrations").all() as { name: string }[]).map((r) => r.name);
      const newer = theirs.filter((m) => !known.has(m));
      if (newer.length) throw new Error("This backup was made by a newer version of the app. Update the app first, then restore.");
      if (((d.prepare("SELECT COUNT(*) AS n FROM users").get() as { n: number }).n ?? 0) < 1) throw new Error("The backup has no login account.");
      d.exec("DELETE FROM sessions; DELETE FROM login_attempts;"); // everyone signs in again after a restore
    } finally {
      d.close();
    }
    fs.rmSync(path.join(staging, "manifest.json"), { force: true });

    const safety = await createBackup(password, "before-restore");

    pauseDb();
    const moved: [string, string][] = [];
    const move = (from: string, to: string) => {
      if (fs.existsSync(from)) {
        fs.mkdirSync(path.dirname(to), { recursive: true });
        fs.renameSync(from, to);
        moved.push([from, to]);
      }
    };
    try {
      fs.mkdirSync(replaced, { recursive: true });
      for (const suffix of ["", "-wal", "-shm"]) move(dbPath() + suffix, path.join(replaced, path.basename(dbPath()) + suffix));
      move(path.join(dataDir(), "documents"), path.join(replaced, "documents"));
      move(path.join(dataDir(), "reports"), path.join(replaced, "reports"));
      fs.renameSync(stagedDb, dbPath());
      for (const sub of ["documents", "reports"]) {
        const s = path.join(staging, sub);
        if (fs.existsSync(s)) fs.renameSync(s, path.join(dataDir(), sub));
        else fs.mkdirSync(path.join(dataDir(), sub), { recursive: true });
      }
      resumeDb();
      db(); // opens and applies any newer migrations to the restored database
      audit("backup", name, "restore", { files: files.length, safety_backup: safety.name });
    } catch (e) {
      // put the previous data back exactly as it was
      pauseDb();
      for (const sub of ["documents", "reports"]) fs.rmSync(path.join(dataDir(), sub), { recursive: true, force: true });
      for (const suffix of ["", "-wal", "-shm"]) fs.rmSync(dbPath() + suffix, { force: true });
      for (const [from, to] of moved.reverse()) fs.renameSync(to, from);
      resumeDb();
      throw new Error(`Restore failed and your previous data was put back: ${(e as Error).message}`);
    }
    fs.rmSync(replaced, { recursive: true, force: true });
    return { safetyBackup: safety.name, files: files.length };
  } finally {
    resumeDb();
    fs.rmSync(staging, { recursive: true, force: true });
  }
}
