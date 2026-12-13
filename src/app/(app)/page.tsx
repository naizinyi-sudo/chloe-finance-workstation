import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { all, get } from "@/lib/db";
import type { CaseRow } from "@/lib/types";
import { Flash, StatusBadge, SyntheticBadge, TypeBadge } from "@/components/Badges";
import { SubmitButton } from "@/components/SubmitButton";
import { CASE_STATUSES, STATUS_LABEL, STATUS_COLOR } from "@/lib/constants";
import { formatDate, formatMYR } from "@/lib/format";
import { loadSampleData, removeSampleData } from "./sample-actions";
import { lastBackupAt } from "@/lib/backup";

const ACTIVE = ["lead", "collecting_docs", "under_analysis", "ready_to_submit", "submitted"];

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { ok, error } = await searchParams;
  await requireUser();
  const today = new Date().toISOString().slice(0, 10);
  const cases = all<CaseRow>(
    `SELECT k.*, c.full_name AS customer_name, co.company_name AS company_name FROM cases k
     JOIN customers c ON c.id = k.customer_id LEFT JOIN companies co ON co.id = k.company_id
     ORDER BY k.updated_at DESC`,
  );
  const customerCount = get<{ n: number }>("SELECT COUNT(*) AS n FROM customers")?.n ?? 0;
  const sampleCount = get<{ n: number }>("SELECT COUNT(*) AS n FROM customers WHERE is_synthetic = 1")?.n ?? 0;
  const lastBackup = lastBackupAt();

  const byStatus = Object.fromEntries(CASE_STATUSES.map((s) => [s, cases.filter((c) => c.status === s).length]));
  const active = cases.filter((c) => ACTIVE.includes(c.status));
  const pipeline = active.reduce((sum, c) => sum + (c.requested_amount ?? 0), 0);
  const followUps = active
    .filter((c) => c.next_follow_up && c.next_follow_up <= today)
    .sort((a, b) => (a.next_follow_up! < b.next_follow_up! ? -1 : 1));

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Dashboard</h1>
        <Link href="/customers/new" className="btn-primary">+ New customer</Link>
      </div>
      <Flash ok={ok} error={error} />

      {customerCount > sampleCount && (!lastBackup || Date.now() - new Date(lastBackup).getTime() > 7 * 86400000) && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-amber-50 p-3 text-sm text-amber-900">
          <span>{lastBackup ? `Last backup was ${Math.floor((Date.now() - new Date(lastBackup).getTime()) / 86400000)} days ago.` : "You have not made a backup yet."} Customer data exists only on this PC.</span>
          <Link href="/settings/backup" className="font-medium underline">Back up now</Link>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Customers" value={String(customerCount)} />
        <Stat label="Active cases" value={String(active.length)} />
        <Stat label="Active pipeline (requested)" value={formatMYR(pipeline)} />
        <Stat label="Follow-ups due / overdue" value={String(followUps.length)} warn={followUps.length > 0} />
      </div>

      <section className="card">
        <h2 className="mb-3 font-semibold">Cases by status</h2>
        <div className="flex flex-wrap gap-2">
          {CASE_STATUSES.map((s) => (
            <Link key={s} href={`/cases?status=${s}`} className={`rounded-md px-3 py-2 text-sm ${STATUS_COLOR[s]} hover:opacity-80`}>
              {STATUS_LABEL[s]} <strong className="ml-1">{byStatus[s]}</strong>
            </Link>
          ))}
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card">
          <h2 className="mb-3 font-semibold">Follow-ups due</h2>
          {followUps.length === 0 ? <p className="text-sm text-slate-500">Nothing due.</p> : (
            <ul className="divide-y divide-slate-100">
              {followUps.map((c) => (
                <li key={c.id} className="flex items-center justify-between py-2 text-sm">
                  <span><Link className="font-medium text-brand-700 hover:underline" href={`/cases/${c.id}`}>{c.reference_code}</Link> · {c.customer_name}</span>
                  <span className={c.next_follow_up! < today ? "font-semibold text-rose-700" : "text-amber-700"}>
                    {c.next_follow_up! < today ? "Overdue · " : "Today · "}{formatDate(c.next_follow_up)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="card">
          <h2 className="mb-3 font-semibold">Recently updated cases</h2>
          {cases.length === 0 ? <p className="text-sm text-slate-500">No cases yet.</p> : (
            <ul className="divide-y divide-slate-100">
              {cases.slice(0, 8).map((c) => (
                <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                  <span className="flex flex-wrap items-center gap-2">
                    <Link className="font-medium text-brand-700 hover:underline" href={`/cases/${c.id}`}>{c.reference_code}</Link>
                    <span className="text-slate-500">{c.customer_name}</span>
                    <TypeBadge type={c.case_type} />
                    <SyntheticBadge show={!!c.is_synthetic} />
                  </span>
                  <StatusBadge status={c.status} />
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section className="card border-dashed">
        <h2 className="mb-1 font-semibold">Synthetic test data</h2>
        <p className="mb-3 text-sm text-slate-500">
          Loads one Personal Loan and one SME Financing test case, clearly labelled <strong>[SAMPLE]</strong>, so you can try the app. They are not real customers.
          Removing them deletes only records marked as synthetic.
        </p>
        {sampleCount === 0 ? (
          <form action={loadSampleData}><SubmitButton pendingText="Loading…" className="btn-secondary">Load sample data</SubmitButton></form>
        ) : (
          <form action={removeSampleData}>
            <SubmitButton className="btn-danger" pendingText="Removing…" confirmMessage="Delete ALL synthetic [SAMPLE] customers, companies and cases? Your real records are not affected.">
              Remove sample data ({sampleCount} customers)
            </SubmitButton>
          </form>
        )}
      </section>
    </div>
  );
}

function Stat({ label, value, warn }: { label: string; value: string; warn?: boolean }) {
  return (
    <div className="card">
      <div className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</div>
      <div className={`mt-1 text-2xl font-semibold ${warn ? "text-rose-700" : "text-brand-900"}`}>{value}</div>
    </div>
  );
}
