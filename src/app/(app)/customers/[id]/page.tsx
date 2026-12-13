import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { all, get } from "@/lib/db";
import type { Case, Company, Customer } from "@/lib/types";
import { Flash, StatusBadge, SyntheticBadge, TypeBadge } from "@/components/Badges";
import { SubmitButton } from "@/components/SubmitButton";
import { CaseForm } from "@/components/CaseForm";
import { EMPLOYMENT_TYPES, ENTITY_TYPES } from "@/lib/constants";
import { formatDate, formatMYR } from "@/lib/format";
import { createCompany, deleteCompany, deleteCustomer } from "../actions";
import { createCase } from "../../cases/actions";

function Field({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-slate-500">{label}</dt>
      <dd className="text-sm">{value || <span className="text-amber-700">Not provided</span>}</dd>
    </div>
  );
}

export default async function CustomerPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const { id } = await params;
  const { ok, error } = await searchParams;
  await requireUser();
  const c = get<Customer>("SELECT * FROM customers WHERE id = ?", id);
  if (!c) notFound();
  const companies = all<Company>("SELECT * FROM companies WHERE customer_id = ? ORDER BY created_at", id);
  const cases = all<Case & { company_name: string | null }>(
    `SELECT k.*, co.company_name FROM cases k LEFT JOIN companies co ON co.id = k.company_id
     WHERE k.customer_id = ? ORDER BY k.created_at DESC`,
    id,
  );

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <Link href="/customers" className="text-sm text-slate-500 hover:underline">← Customers</Link>
        <div className="mt-1 flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-semibold">
            {c.full_name} <SyntheticBadge show={!!c.is_synthetic} />
          </h1>
          <div className="flex gap-2">
            <Link href={`/customers/${id}/edit`} className="btn-secondary">Edit</Link>
            <form action={deleteCustomer.bind(null, id)}>
              <SubmitButton
                className="btn-danger"
                pendingText="Deleting…"
                confirmMessage={`Permanently delete ${c.full_name} and ALL their companies, cases and analysis history? This cannot be undone.`}
              >
                Delete
              </SubmitButton>
            </form>
          </div>
        </div>
      </div>
      <Flash ok={ok} error={error} />

      <section className="card">
        <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="IC / Passport" value={c.ic_number} />
          <Field label="Phone" value={c.phone} />
          <Field label="Email" value={c.email} />
          <Field label="Preferred language" value={c.preferred_language === "zh" ? "中文" : "English"} />
          <Field label="Employer" value={c.employer_name} />
          <Field label="Job title" value={c.job_title} />
          <Field label="Employment type" value={c.employment_type ? EMPLOYMENT_TYPES[c.employment_type as keyof typeof EMPLOYMENT_TYPES] : null} />
          <Field label="Employed since" value={c.employment_start ? formatDate(c.employment_start) : null} />
          <div className="sm:col-span-2 lg:col-span-4"><Field label="Address" value={c.address} /></div>
          {c.notes && <div className="sm:col-span-2 lg:col-span-4"><Field label="Notes" value={<span className="whitespace-pre-wrap">{c.notes}</span>} /></div>}
        </dl>
      </section>

      <section className="card">
        <h2 className="mb-3 font-semibold">Financing cases</h2>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200">
            <thead><tr><th className="th">Reference</th><th className="th">Type</th><th className="th">Company</th><th className="th">Amount</th><th className="th">Tenure</th><th className="th">Status</th><th className="th">Updated</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {(cases ?? []).map((k) => (
                <tr key={k.id}>
                  <td className="td"><Link className="font-medium text-brand-700 hover:underline" href={`/cases/${k.id}`}>{k.reference_code}</Link></td>
                  <td className="td"><TypeBadge type={k.case_type} /></td>
                  <td className="td">{k.company_name ?? "—"}</td>
                  <td className="td">{formatMYR(k.requested_amount)}</td>
                  <td className="td">{k.tenure_months ? `${k.tenure_months} months` : "—"}</td>
                  <td className="td"><StatusBadge status={k.status} /></td>
                  <td className="td">{formatDate(k.updated_at)}</td>
                </tr>
              ))}
              {cases?.length === 0 && <tr><td colSpan={7} className="td py-4 text-slate-500">No cases yet. Create one below.</td></tr>}
            </tbody>
          </table>
        </div>
        <details className="mt-4 rounded-md border border-slate-200 p-4">
          <summary className="cursor-pointer text-sm font-medium text-brand-700">+ New financing case</summary>
          <div className="mt-4">
            <CaseForm action={createCase.bind(null, id)} companies={companies ?? []} submitLabel="Create case" allowTypeChange />
          </div>
        </details>
      </section>

      <section className="card">
        <h2 className="mb-3 font-semibold">Companies (for SME financing)</h2>
        <div className="space-y-2">
          {(companies ?? []).map((co) => (
            <div key={co.id} className="flex flex-wrap items-start justify-between gap-2 rounded-md border border-slate-200 p-3 text-sm">
              <div>
                <div className="font-medium">{co.company_name} <SyntheticBadge show={!!co.is_synthetic} /></div>
                <div className="text-slate-500">
                  SSM: {co.ssm_reg_no ?? "not provided"} · {co.entity_type ? ENTITY_TYPES[co.entity_type as keyof typeof ENTITY_TYPES] : "entity type not provided"} ·{" "}
                  {co.industry ?? "industry not provided"} · Incorporated {co.date_incorporated ? formatDate(co.date_incorporated) : "—"} · Paid-up {formatMYR(co.paid_up_capital)}
                  {co.customer_role ? ` · Role: ${co.customer_role}` : ""}
                </div>
              </div>
              <form action={deleteCompany.bind(null, id, co.id)}>
                <SubmitButton className="btn-danger" pendingText="Removing…" confirmMessage={`Remove company ${co.company_name}? Cases linked to it will keep existing but lose the company link.`}>Remove</SubmitButton>
              </form>
            </div>
          ))}
          {companies?.length === 0 && <p className="text-sm text-slate-500">No companies linked.</p>}
        </div>
        <details className="mt-4 rounded-md border border-slate-200 p-4">
          <summary className="cursor-pointer text-sm font-medium text-brand-700">+ Add company</summary>
          <form action={createCompany.bind(null, id)} className="mt-4 grid gap-4 md:grid-cols-3">
            <div className="md:col-span-2"><label className="label">Company name *</label><input className="input" name="company_name" required /></div>
            <div><label className="label">SSM registration no.</label><input className="input" name="ssm_reg_no" placeholder="e.g. 202001012345 (1234567-A)" /></div>
            <div>
              <label className="label">Entity type</label>
              <select className="input" name="entity_type" defaultValue="">
                <option value="">— not provided —</option>
                {Object.entries(ENTITY_TYPES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
            </div>
            <div><label className="label">Industry</label><input className="input" name="industry" /></div>
            <div><label className="label">Date incorporated</label><input className="input" type="date" name="date_incorporated" /></div>
            <div><label className="label">Paid-up capital (RM)</label><input className="input" name="paid_up_capital" inputMode="decimal" /></div>
            <div><label className="label">Customer&apos;s role</label><input className="input" name="customer_role" placeholder="e.g. Director, 60% shareholder" /></div>
            <div><label className="label">Address</label><input className="input" name="address" /></div>
            <div className="md:col-span-3"><SubmitButton>Add company</SubmitButton></div>
          </form>
        </details>
      </section>
    </div>
  );
}
