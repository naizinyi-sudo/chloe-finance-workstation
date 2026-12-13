import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { all, get } from "@/lib/db";
import type { Case, Customer } from "@/lib/types";
import { formatDateTime } from "@/lib/format";
import { getSetting } from "@/lib/settings";
import { DOC_ITEMS, PURPOSES, waNumber } from "@/engine/messages";
import { CaseTabs } from "@/components/CaseTabs";
import { Flash, StatusBadge, SyntheticBadge, TypeBadge } from "@/components/Badges";
import { SubmitButton } from "@/components/SubmitButton";
import { CopyButton } from "@/components/CopyButton";
import { createDraft, deleteDraft, markSent, saveSenderName, updateDraft } from "./actions";

type DraftRow = { id: string; language: "en" | "zh"; purpose: keyof typeof PURPOSES; body: string; status: "draft" | "sent"; sent_at: string | null; created_at: string; updated_at: string | null };

const hasPlaceholder = (s: string) => /\[[^\]]*\]/.test(s.replace(/\[SAMPLE\]/g, ""));

export default async function MessagesPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { id } = await params;
  const { ok, error } = await searchParams;
  await requireUser();
  const c = get<Case>("SELECT * FROM cases WHERE id = ?", id);
  if (!c) notFound();
  const cu = get<Customer>("SELECT * FROM customers WHERE id = ?", c.customer_id)!;
  const drafts = all<DraftRow>("SELECT * FROM message_drafts WHERE case_id = ? ORDER BY created_at DESC", id);
  const sender = getSetting("sender_name");
  const sme = c.case_type === "sme_financing";
  const wa = cu.is_synthetic ? null : waNumber(cu.phone);

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div>
        <Link href={`/customers/${cu.id}`} className="text-sm text-slate-500 hover:underline">← {cu.full_name}</Link>
        <h1 className="mt-1 flex flex-wrap items-center gap-2 text-2xl font-semibold">
          {c.reference_code} <TypeBadge type={c.case_type} /> <StatusBadge status={c.status} /> <SyntheticBadge show={!!c.is_synthetic} />
        </h1>
      </div>
      <CaseTabs caseId={id} active="messages" caseType={c.case_type} />
      <Flash ok={ok} error={error} />

      <div className="rounded-md bg-sky-50 p-3 text-sm text-sky-900">
        The app <strong>never sends messages</strong>. It writes a draft from the case data. You check and edit it, copy it, and send it from your own WhatsApp.
        Missing details appear as <code>[placeholders]</code> and are never made up.
      </div>

      <section className="card space-y-4">
        <h2 className="font-semibold">New draft</h2>
        <form action={saveSenderName.bind(null, id)} className="flex flex-wrap items-end gap-2">
          <div className="min-w-64"><label className="label">Sign messages as</label><input className="input" name="sender_name" defaultValue={sender ?? ""} placeholder="Your name" maxLength={80} /></div>
          <SubmitButton className="btn-secondary">Save name</SubmitButton>
          {!sender && <span className="text-xs text-amber-700">Not set: drafts will show [your name].</span>}
        </form>

        <form action={createDraft.bind(null, id)} className="space-y-3 border-t border-slate-100 pt-3">
          <div className="grid gap-3 md:grid-cols-3">
            <div className="md:col-span-2">
              <label className="label">Message for</label>
              <select className="input" name="purpose" defaultValue="follow_up">
                {Object.entries(PURPOSES).map(([k, p]) => <option key={k} value={k}>{p.en} / {p.zh}: {p.hint}</option>)}
              </select>
            </div>
            <div>
              <label className="label">Language</label>
              <select className="input" name="language" defaultValue={cu.preferred_language}>
                <option value="en">English</option><option value="zh">中文</option>
              </select>
            </div>
          </div>
          <fieldset className="rounded-md bg-slate-50 p-3">
            <legend className="label">Documents to request (for “Request documents”)</legend>
            <div className="grid gap-1 text-sm md:grid-cols-2">
              {Object.entries(DOC_ITEMS).filter(([, d]) => sme || !d.sme).map(([k, d]) => (
                <label key={k} className="flex items-start gap-2"><input type="checkbox" name="docs" value={k} className="mt-1" /> {d.en}</label>
              ))}
            </div>
          </fieldset>
          <fieldset className="grid gap-3 rounded-md bg-slate-50 p-3 md:grid-cols-3">
            <legend className="label">Appointment (for “Appointment reminder”)</legend>
            <div><label className="label">Date</label><input className="input" type="date" name="appt_date" /></div>
            <div><label className="label">Time</label><input className="input" name="appt_time" placeholder="e.g. 3:00 pm" /></div>
            <div><label className="label">Place (blank = phone / online)</label><input className="input" name="appt_place" /></div>
          </fieldset>
          <SubmitButton pendingText="Writing…">Create draft</SubmitButton>
        </form>
      </section>

      <section className="space-y-3">
        <h2 className="font-semibold">Drafts ({drafts.length})</h2>
        {drafts.length === 0 && <p className="text-sm text-slate-500">No drafts yet.</p>}
        {drafts.map((d) => {
          const ph = hasPlaceholder(d.body);
          return (
            <div key={d.id} id={`m-${d.id}`} className="card space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <strong>{PURPOSES[d.purpose]?.en ?? d.purpose}</strong>
                  <span className="rounded bg-slate-100 px-1.5 text-xs">{d.language === "zh" ? "中文" : "English"}</span>
                  {d.status === "sent"
                    ? <span className="rounded bg-emerald-100 px-1.5 text-xs text-emerald-800">Sent by you · {formatDateTime(d.sent_at)}</span>
                    : <span className="rounded bg-slate-100 px-1.5 text-xs text-slate-600">Draft · {formatDateTime(d.updated_at ?? d.created_at)}</span>}
                  {ph && d.status === "draft" && <span className="rounded bg-amber-100 px-1.5 text-xs text-amber-900">Fill in the [placeholders]</span>}
                </div>
              </div>
              {d.status === "draft" ? (
                <form action={updateDraft.bind(null, id, d.id)} className="space-y-2">
                  <textarea id={`body-${d.id}`} name="body" defaultValue={d.body} className="input min-h-48 font-sans" maxLength={4000} />
                  <div className="flex flex-wrap items-center gap-2">
                    <SubmitButton className="btn-secondary">Save edits</SubmitButton>
                    <CopyButton text={d.body} sourceId={`body-${d.id}`} />
                    {wa ? (
                      <a className="btn-secondary" href={`https://wa.me/${wa}`} target="_blank" rel="noopener noreferrer">Open WhatsApp chat ↗</a>
                    ) : (
                      <span className="text-xs text-slate-500">{cu.is_synthetic ? "WhatsApp link off for sample customers." : "No valid phone number on the customer."}</span>
                    )}
                  </div>
                </form>
              ) : (
                <pre className="whitespace-pre-wrap rounded-md bg-slate-50 p-3 font-sans text-sm">{d.body}</pre>
              )}
              <div className="flex flex-wrap gap-3 border-t border-slate-100 pt-2 text-sm">
                {d.status === "draft" && (
                  <form action={markSent.bind(null, id, d.id)}>
                    <SubmitButton className="text-brand-700 hover:underline" pendingText="…" confirmMessage="Record that you have sent this message yourself? The app does not send it.">I have sent this</SubmitButton>
                  </form>
                )}
                <form action={deleteDraft.bind(null, id, d.id)}>
                  <SubmitButton className="text-rose-700 hover:underline" pendingText="…" confirmMessage="Delete this draft?">Delete</SubmitButton>
                </form>
              </div>
            </div>
          );
        })}
        <p className="text-xs text-slate-500">
          “Open WhatsApp chat” only opens the chat with this customer’s number. The message text is not put in the link: paste it yourself after copying.
          Edits that promise approval (e.g. “guaranteed approval”, “保证批”) are refused.
        </p>
      </section>
    </div>
  );
}
