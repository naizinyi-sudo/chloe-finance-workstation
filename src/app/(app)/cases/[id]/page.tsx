import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { all, get } from "@/lib/db";
import type { Case, StatusHistory } from "@/lib/types";
import { Flash, StatusBadge, SyntheticBadge, TypeBadge } from "@/components/Badges";
import { SubmitButton } from "@/components/SubmitButton";
import { CaseForm } from "@/components/CaseForm";
import { CaseTabs } from "@/components/CaseTabs";
import { CASE_STATUSES, STATUS_LABEL } from "@/lib/constants";
import { formatDate } from "@/lib/format";
import { changeStatus, deleteCase, updateCase } from "../actions";

export default async function CasePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const { id } = await params;
  const { ok, error } = await searchParams;
  await requireUser();
  const c = get<Case>("SELECT * FROM cases WHERE id = ?", id);
  if (!c) notFound();
  const customer = get<{ id: string; full_name: string }>("SELECT id, full_name FROM customers WHERE id = ?", c.customer_id)!;
  const companies = all<{ id: string; company_name: string }>(
    "SELECT id, company_name FROM companies WHERE customer_id = ? ORDER BY company_name",
    customer.id,
  );
  const history = all<StatusHistory>("SELECT * FROM case_status_history WHERE case_id = ? ORDER BY created_at DESC", id);

  const missing: string[] = [];
  if (c.requested_amount === null) missing.push("Requested amount");
  if (c.tenure_months === null) missing.push("Tenure");
  if (c.rate_percent === null) missing.push("Interest / profit rate");
  if (c.rate_method === null) missing.push("Rate method (flat / reducing)");
  if (c.case_type === "sme_financing" && !c.company_id) missing.push("Company");

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <Link href={`/customers/${customer.id}`} className="text-sm text-slate-500 hover:underline">← {customer.full_name}</Link>
        <div className="mt-1 flex flex-wrap items-center justify-between gap-3">
          <h1 className="flex flex-wrap items-center gap-2 text-2xl font-semibold">
            {c.reference_code} <TypeBadge type={c.case_type} /> <StatusBadge status={c.status} /> <SyntheticBadge show={!!c.is_synthetic} />
          </h1>
          <form action={deleteCase.bind(null, id)}>
            <SubmitButton className="btn-danger" pendingText="Deleting…" confirmMessage={`Permanently delete case ${c.reference_code} and its analysis history? This cannot be undone.`}>
              Delete case
            </SubmitButton>
          </form>
        </div>
      </div>
      <CaseTabs caseId={id} active="details" caseType={c.case_type} />
      <Flash ok={ok} error={error} />

      {missing.length > 0 && (
        <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          <strong>Missing information:</strong> {missing.join(", ")}. These are needed before loan calculations can run.
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <section className="card lg:col-span-2">
          <h2 className="mb-4 font-semibold">Financing details</h2>
          <CaseForm action={updateCase.bind(null, id)} companies={companies ?? []} initial={c} submitLabel="Save details" />
        </section>

        <section className="card">
          <h2 className="mb-4 font-semibold">Case status</h2>
          <form action={changeStatus.bind(null, id)} className="space-y-3">
            <select className="input" name="status" defaultValue={c.status}>
              {CASE_STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
            </select>
            <input className="input" name="note" placeholder="Note (optional), e.g. bank requested 3 more months' payslips" />
            <SubmitButton pendingText="Updating…">Update status</SubmitButton>
          </form>
          <h3 className="mb-2 mt-6 text-sm font-semibold text-slate-600">History</h3>
          <ol className="space-y-2 text-sm">
            {(history ?? []).map((h) => (
              <li key={h.id} className="border-l-2 border-brand-100 pl-3">
                <div>{h.from_status ? `${STATUS_LABEL[h.from_status as keyof typeof STATUS_LABEL]} → ` : ""}<strong>{STATUS_LABEL[h.to_status as keyof typeof STATUS_LABEL]}</strong></div>
                <div className="text-xs text-slate-500">{formatDate(h.created_at)}{h.note ? ` · ${h.note}` : ""}</div>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </div>
  );
}
