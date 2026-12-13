import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { all } from "@/lib/db";
import type { CaseRow } from "@/lib/types";
import { Flash, StatusBadge, SyntheticBadge, TypeBadge } from "@/components/Badges";
import { CASE_STATUSES, CASE_TYPES, CASE_TYPE_LABEL, STATUS_LABEL } from "@/lib/constants";
import { formatDate, formatMYR } from "@/lib/format";

export default async function CasesPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; type?: string; error?: string }>;
}) {
  const { status, type, error } = await searchParams;
  await requireUser();
  const where: string[] = [];
  const params: string[] = [];
  if (status && (CASE_STATUSES as readonly string[]).includes(status)) { where.push("k.status = ?"); params.push(status); }
  if (type && (CASE_TYPES as readonly string[]).includes(type)) { where.push("k.case_type = ?"); params.push(type); }
  const cases = all<CaseRow>(
    `SELECT k.*, c.full_name AS customer_name, co.company_name AS company_name FROM cases k
     JOIN customers c ON c.id = k.customer_id LEFT JOIN companies co ON co.id = k.company_id
     ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY k.updated_at DESC LIMIT 500`,
    ...params,
  );
  const today = new Date().toISOString().slice(0, 10);

  return (
    <div className="mx-auto max-w-6xl">
      <h1 className="mb-4 text-2xl font-semibold">Financing cases</h1>
      <Flash error={error} />
      <form className="mb-4 flex flex-wrap gap-2">
        <select className="input max-w-xs" name="status" defaultValue={status ?? ""}>
          <option value="">All statuses</option>
          {CASE_STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
        </select>
        <select className="input max-w-xs" name="type" defaultValue={type ?? ""}>
          <option value="">All types</option>
          {CASE_TYPES.map((t) => <option key={t} value={t}>{CASE_TYPE_LABEL[t]}</option>)}
        </select>
        <button className="btn-secondary" type="submit">Filter</button>
        {(status || type) && <Link className="btn-secondary" href="/cases">Clear</Link>}
      </form>
      <div className="card overflow-x-auto p-0">
        <table className="min-w-full divide-y divide-slate-200">
          <thead className="bg-slate-50">
            <tr><th className="th">Reference</th><th className="th">Customer</th><th className="th">Type</th><th className="th">Amount</th><th className="th">Bank</th><th className="th">Status</th><th className="th">Follow-up</th><th className="th">Updated</th></tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {cases.map((c) => {
              const overdue = !!c.next_follow_up && c.next_follow_up < today;
              return (
                <tr key={c.id} className="hover:bg-slate-50">
                  <td className="td"><Link className="font-medium text-brand-700 hover:underline" href={`/cases/${c.id}`}>{c.reference_code}</Link> <SyntheticBadge show={!!c.is_synthetic} /></td>
                  <td className="td"><Link className="hover:underline" href={`/customers/${c.customer_id}`}>{c.customer_name}</Link></td>
                  <td className="td"><TypeBadge type={c.case_type} /></td>
                  <td className="td">{formatMYR(c.requested_amount)}</td>
                  <td className="td">{c.bank_name ?? "—"}</td>
                  <td className="td"><StatusBadge status={c.status} /></td>
                  <td className={`td ${overdue ? "font-semibold text-rose-700" : ""}`}>{formatDate(c.next_follow_up)}</td>
                  <td className="td">{formatDate(c.updated_at)}</td>
                </tr>
              );
            })}
            {cases.length === 0 && <tr><td colSpan={8} className="td py-8 text-center text-slate-500">No cases match.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
