import "server-only";
import { run } from "./db";

export function audit(entity: string, entityId: string | null, action: string, details: Record<string, unknown> = {}) {
  run("INSERT INTO audit_log (entity, entity_id, action, details) VALUES (?, ?, ?, ?)", entity, entityId, action, JSON.stringify(details));
}
