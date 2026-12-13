import "server-only";
import { get, run, NOW } from "./db";

export function getSetting(key: string): string | null {
  return get<{ value: string | null }>("SELECT value FROM app_settings WHERE key = ?", key)?.value ?? null;
}

export function setSetting(key: string, value: string | null) {
  run(
    `INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = ${NOW}`,
    key, value,
  );
}
