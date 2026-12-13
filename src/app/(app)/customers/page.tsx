import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { all } from "@/lib/db";
import type { Customer } from "@/lib/types";
import { Flash, SyntheticBadge } from "@/components/Badges";
import { EMPLOYMENT_TYPES } from "@/lib/constants";
import { formatDate } from "@/lib/format";

export default async function CustomersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; ok?: string; error?: string }>;
}) {
  const { q, ok, error } = await searchParams;
  await requireUser();
  const term = (q ?? "").trim();
  const like = `%${term.replace(/[\\%_]/g, (m) => "\\" + m)}%`;
  const customers = all<Customer & { case_count: number }>(
    `SELECT c.*, (SELECT COUNT(*) FROM cases k WHERE k.customer_id = c.id) AS case_count FROM customers c
     ${term ? `WHERE c.full_name LIKE ?1 ESCAPE '\\' OR c.phone LIKE ?1 ESCAPE '\\' OR c.email LIKE ?1 ESCAPE '\\' OR c.employer_name LIKE ?1 ESCAPE '\\' OR c.ic_number LIKE ?1 ESCAPE '\\'` : ""}
     ORDER BY c.updated_at DESC LIMIT 500`,
    ...(term ? [like] : []),
  );

  return (
    <div className="mx-auto max-w-6xl">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Customers</h1>
        <Link href="/customers/new" className="btn-primary">+ New customer</Link>
      </div>
      <Flash ok={ok} error={error} />
      <form className="mb-4 flex gap-2">
        <input className="input max-w-sm" name="q" defaultValue={term} placeholder="Search name, IC, phone, email, employer…" />
        <button className="btn-secondary" type="submit">Search</button>
        {term && <Link className="btn-secondary" href="/customers">Clear</Link>}
      </form>
      <div className="card overflow-x-auto p-0">
        <table className="min-w-full divide-y divide-slate-200">
          <thead className="bg-slate-50">
            <tr>
              <th className="th">Name</th><th className="th">Phone</th><th className="th">Employer</th>
              <th className="th">Employment</th><th className="th">Cases</th><th className="th">Updated</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {customers.map((c) => (
              <tr key={c.id} className="hover:bg-slate-50">
                <td className="td">
                  <Link className="font-medium text-brand-700 hover:underline" href={`/customers/${c.id}`}>{c.full_name}</Link>{" "}
                  <SyntheticBadge show={!!c.is_synthetic} />
                </td>
                <td className="td">{c.phone ?? "—"}</td>
                <td className="td">{c.employer_name ?? "—"}</td>
                <td className="td">{c.employment_type ? EMPLOYMENT_TYPES[c.employment_type as keyof typeof EMPLOYMENT_TYPES] : "—"}</td>
                <td className="td">{c.case_count}</td>
                <td className="td">{formatDate(c.updated_at)}</td>
              </tr>
            ))}
            {customers.length === 0 && (
              <tr><td className="td py-8 text-center text-slate-500" colSpan={6}>
                {term ? "No customers match your search." : "No customers yet. Click “New customer” to add one."}
              </td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
