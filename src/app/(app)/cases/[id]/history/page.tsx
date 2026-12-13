import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { all, get } from "@/lib/db";
import type { Case } from "@/lib/types";
import { CaseTabs } from "@/components/CaseTabs";
import { Flash, StatusBadge, SyntheticBadge, TypeBadge } from "@/components/Badges";
import { TYPE_LABEL, headline } from "@/lib/analysis-labels";

type Row = { id: string; analysis_type: string; label: string | null; results: string; flags: string; created_at: string; engine_version: string };

export default async function HistoryPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { id } = await params;
  const { ok, error } = await searchParams;
  await requireUser();
  const c = get<Case>("SELECT * FROM cases WHERE id = ?", id);
  if (!c) notFound();
  const customer = get<{ id: string; full_name: string }>("SELECT id, full_name FROM customers WHERE id = ?", c.customer_id)!;
  const rows = all<Row>("SELECT id, analysis_type, label, results, flags, created_at, engine_version FROM analyses WHERE case_id = ? ORDER BY created_at DESC", id);

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div>
        <Link href={`/customers/${customer.id}`} className="text-sm text-slate-500 hover:underline">← {customer.full_name}</Link>
        <h1 className="mt-1 flex flex-wrap items-center gap-2 text-2xl font-semibold">
          {c.reference_code} <TypeBadge type={c.case_type} /> <StatusBadge status={c.status} /> <SyntheticBadge show={!!c.is_synthetic} />
        </h1>
      </div>
      <CaseTabs caseId={id} active="history" caseType={c.case_type} />
      <Flash ok={ok} error={error} />
      <div className="card overflow-x-auto p-0">
        <table className="min-w-full divide-y divide-slate-200">
          <thead className="bg-slate-50"><tr><th className="th">Saved</th><th className="th">Type</th><th className="th">Label</th><th className="th">Key result</th><th className="th">Flags</th><th className="th"></th></tr></thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((r) => {
              const flags = (JSON.parse(r.flags) as { level: string }[]) ?? [];
              const errs = flags.filter((f) => f.level === "error").length;
              const warns = flags.filter((f) => f.level === "warning").length;
              return (
                <tr key={r.id} className="hover:bg-slate-50">
                  <td className="td whitespace-nowrap">{new Date(r.created_at).toLocaleString("en-MY", { dateStyle: "medium", timeStyle: "short" })}</td>
                  <td className="td">{TYPE_LABEL[r.analysis_type] ?? r.analysis_type}</td>
                  <td className="td">{r.label ?? "—"}</td>
                  <td className="td">{headline(r.analysis_type, r.results)}</td>
                  <td className="td text-xs">{errs > 0 && <span className="mr-2 text-rose-700">{errs} missing</span>}{warns > 0 && <span className="text-amber-700">{warns} concerns</span>}{!errs && !warns && <span className="text-emerald-700">None</span>}</td>
                  <td className="td"><Link className="text-brand-700 hover:underline" href={`/cases/${id}/history/${r.id}`}>Open</Link></td>
                </tr>
              );
            })}
            {rows.length === 0 && <tr><td colSpan={6} className="td py-8 text-center text-slate-500">No saved analyses yet. Use “Save to analysis history” on the DSR or simulator tab.</td></tr>}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-slate-500">Each snapshot keeps the exact inputs, the rule set and the engine version used, so later edits to the case or the rules never change past results.</p>
    </div>
  );
}
