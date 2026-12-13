"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { get, newId, run, NOW } from "@/lib/db";
import { audit } from "@/lib/audit";
import { str } from "@/lib/format";
import { setSetting, getSetting } from "@/lib/settings";
import { loadCaseFinance } from "@/lib/case-finance";
import { buildMessage, DOC_ITEMS, forbiddenHits, PURPOSES, type MsgLang, type Purpose } from "@/engine/messages";
import type { Customer } from "@/lib/types";

const enc = encodeURIComponent;
const back = (caseId: string, q: string, anchor = ""): never => redirect(`/cases/${caseId}/messages?${q}${anchor}`);

export async function saveSenderName(caseId: string, form: FormData) {
  await requireUser();
  const name = str(form, "sender_name")?.slice(0, 80) ?? null;
  setSetting("sender_name", name);
  audit("settings", "sender_name", "update", {});
  revalidatePath(`/cases/${caseId}/messages`);
  back(caseId, `ok=${enc("Saved. New drafts will be signed with this name.")}`);
}

export async function createDraft(caseId: string, form: FormData) {
  await requireUser();
  let err: string | null = null;
  let id = "";
  try {
    const purpose = str(form, "purpose") as Purpose | null;
    if (!purpose || !(purpose in PURPOSES)) throw new Error("Choose what the message is for");
    const lang = str(form, "language") as MsgLang | null;
    if (lang !== "en" && lang !== "zh") throw new Error("Choose English or 中文");
    const fin = loadCaseFinance(caseId);
    if (!fin) throw new Error("Case not found");
    const cu = get<Customer>("SELECT * FROM customers WHERE id = ?", fin.c.customer_id)!;
    const date = str(form, "appt_date");
    if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("Appointment date is not valid");
    const draft = buildMessage(purpose, lang, {
      customerName: cu.full_name,
      senderName: getSetting("sender_name"),
      caseRef: fin.c.reference_code,
      caseType: fin.c.case_type,
      status: fin.c.status,
      bank: fin.c.bank_name,
      amount: fin.c.requested_amount,
      tenureMonths: fin.c.tenure_months,
      ratePct: fin.c.rate_percent,
      method: fin.c.rate_method,
      instalment: fin.loan ? fin.loan.instalment : null,
      docs: form.getAll("docs").map(String).filter((k) => k in DOC_ITEMS),
      appointment: { date, time: str(form, "appt_time"), place: str(form, "appt_place") },
    });
    if (draft.blocked) throw new Error(draft.blocked);
    id = newId();
    run("INSERT INTO message_drafts (id, case_id, language, purpose, body) VALUES (?,?,?,?,?)", id, caseId, lang, purpose, draft.body);
    audit("message_draft", id, "create", { case_id: caseId, purpose, lang });
  } catch (e) {
    err = (e as Error).message;
  }
  revalidatePath(`/cases/${caseId}/messages`);
  back(caseId, err ? `error=${enc(err)}` : `ok=${enc("Draft created. Check and edit it, then copy it into WhatsApp yourself.")}`, id ? `#m-${id}` : "");
}

export async function updateDraft(caseId: string, draftId: string, form: FormData) {
  await requireUser();
  let err: string | null = null;
  try {
    const body = (form.get("body") as string | null)?.replace(/\r\n/g, "\n").trim() ?? "";
    if (!body) throw new Error("The message is empty");
    if (body.length > 4000) throw new Error("The message is too long (max 4,000 characters)");
    const hits = forbiddenHits(body);
    if (hits.length) throw new Error("The message appears to promise approval. Please reword it: the bank decides, and approval cannot be guaranteed.");
    const res = run(`UPDATE message_drafts SET body = ?, updated_at = ${NOW} WHERE id = ? AND case_id = ? AND status = 'draft'`, body, draftId, caseId);
    if (res.changes === 0) throw new Error("Draft not found, or already marked as sent");
    audit("message_draft", draftId, "update", { case_id: caseId });
  } catch (e) {
    err = (e as Error).message;
  }
  revalidatePath(`/cases/${caseId}/messages`);
  back(caseId, err ? `error=${enc(err)}` : `ok=${enc("Draft saved")}`, `#m-${draftId}`);
}

export async function markSent(caseId: string, draftId: string) {
  await requireUser();
  const d = get<{ body: string }>("SELECT body FROM message_drafts WHERE id = ? AND case_id = ? AND status = 'draft'", draftId, caseId);
  if (!d) back(caseId, `error=${enc("Draft not found")}`);
  if (/\[[^\]]*\]/.test(d!.body.replace(/\[SAMPLE\]/g, "")))
    back(caseId, `error=${enc("This draft still contains [placeholders]. Fill them in and save before marking it as sent.")}`, `#m-${draftId}`);
  run(`UPDATE message_drafts SET status = 'sent', sent_at = ${NOW}, updated_at = ${NOW} WHERE id = ?`, draftId);
  audit("message_draft", draftId, "marked_sent", { case_id: caseId });
  revalidatePath(`/cases/${caseId}/messages`);
  back(caseId, `ok=${enc("Recorded as sent by you. (The app does not send messages.)")}`, `#m-${draftId}`);
}

export async function deleteDraft(caseId: string, draftId: string) {
  await requireUser();
  run("DELETE FROM message_drafts WHERE id = ? AND case_id = ?", draftId, caseId);
  audit("message_draft", draftId, "delete", { case_id: caseId });
  revalidatePath(`/cases/${caseId}/messages`);
  back(caseId, `ok=${enc("Draft deleted")}`);
}
