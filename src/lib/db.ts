import "server-only";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/**
 * Private data folder. Defaults to %LOCALAPPDATA%\ChloeFinanceWorkstation, which is outside OneDrive,
 * so customer data is never synced to the cloud. Override with DATA_DIR in .env.local.
 */
export function dataDir(): string {
  return process.env.DATA_DIR?.trim() || path.join(process.env.LOCALAPPDATA || os.homedir(), "ChloeFinanceWorkstation");
}
export function dbPath(): string {
  return path.join(dataDir(), "chloe-finance.db");
}

/** SQL expression for "now" as an ISO-8601 UTC timestamp. */
export const NOW = "strftime('%Y-%m-%dT%H:%M:%fZ','now')";

const g = globalThis as unknown as { __cfwDb?: DatabaseSync; __cfwPaused?: boolean };

export function db(): DatabaseSync {
  if (g.__cfwPaused) throw new Error("A backup is being restored. Please wait a moment and reload the page.");
  if (!g.__cfwDb) {
    fs.mkdirSync(path.join(dataDir(), "documents"), { recursive: true });
    const d = new DatabaseSync(dbPath());
    d.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;");
    migrate(d);
    g.__cfwDb = d;
  }
  return g.__cfwDb;
}

/** Closes the database and blocks access until resumeDb() (used only while restoring a backup). */
export function pauseDb() {
  g.__cfwPaused = true;
  if (g.__cfwDb) {
    try {
      g.__cfwDb.exec("PRAGMA wal_checkpoint(TRUNCATE);");
    } catch {
      /* best effort */
    }
    g.__cfwDb.close();
    g.__cfwDb = undefined;
  }
}
export function resumeDb() {
  g.__cfwPaused = false;
}

function migrate(d: DatabaseSync) {
  d.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL DEFAULT (${NOW}))`);
  const dir = path.join(process.cwd(), "db", "migrations");
  const files = fs.readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
  const applied = new Set(
    (d.prepare("SELECT name FROM schema_migrations").all() as { name: string }[]).map((r) => r.name),
  );
  for (const f of files) {
    if (applied.has(f)) continue;
    const sql = fs.readFileSync(path.join(dir, f), "utf8");
    d.exec("BEGIN");
    try {
      d.exec(sql);
      d.prepare("INSERT INTO schema_migrations (name) VALUES (?)").run(f);
      d.exec("COMMIT");
    } catch (e) {
      d.exec("ROLLBACK");
      throw new Error(`Migration ${f} failed: ${(e as Error).message}`);
    }
  }
}

type P = SQLInputValue | boolean | undefined;
const norm = (params: P[]): SQLInputValue[] =>
  params.map((p) => (p === undefined ? null : typeof p === "boolean" ? (p ? 1 : 0) : p));

/** All rows as plain objects (safe to pass to React components). */
export function all<T>(sql: string, ...params: P[]): T[] {
  return (db().prepare(sql).all(...norm(params)) as object[]).map((r) => ({ ...r }) as T);
}
export function get<T>(sql: string, ...params: P[]): T | undefined {
  const r = db().prepare(sql).get(...norm(params)) as object | undefined;
  return r ? ({ ...r } as T) : undefined;
}
export function run(sql: string, ...params: P[]) {
  return db().prepare(sql).run(...norm(params));
}

/** Run fn inside a transaction: everything is saved, or nothing is. */
export function tx<T>(fn: () => T): T {
  const d = db();
  d.exec("BEGIN IMMEDIATE");
  try {
    const out = fn();
    d.exec("COMMIT");
    return out;
  } catch (e) {
    d.exec("ROLLBACK");
    throw e;
  }
}

export const newId = () => randomUUID();
