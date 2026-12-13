import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { get } from "@/lib/db";
import { toPeriod, type StatementRow } from "@/lib/sme-data";
import { SME_FIELDS } from "@/engine/sme";
import { Flash } from "@/components/Badges";
import { SubmitButton } from "@/components/SubmitButton";
import { deletePeriod, savePeriod } from "../actions";

const SECTIONS = [
  { key: "pl", title: "Profit & loss (for the period)" },
  { key: "bs", title: "Balance sheet (at period end)" },
  { key: "cf", title: "Cash flow statement (for the period)" },
] as const;

export default async function EditPeriodPage({ params, searchParams }: { params: Promise<{ id: string; pid: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { id, pid } = await params;
  const { ok, error } = await searchParams;
  await requireUser();
  const row = get<StatementRow>("SELECT * FROM financial_statements WHERE id = ? AND case_id = ?", pid, id);
  if (!row) notFound();
  const c = get<{ reference_code: string; is_synthetic: number }>("SELECT reference_code, is_synthetic FROM cases WHERE id = ?", id)!;
  const p = toPeriod(row);

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div>
        <Link href={`/cases/${id}/sme`} className="text-sm text-slate-500 hover:underline">← {c.reference_code}: SME financials</Link>
        <h1 className="mt-1 text-2xl font-semibold">Financial statements: FY ending {p.period_end}</h1>
        <p className="text-sm text-slate-500">
          Enter full RM amounts as shown in the accounts (not RM&apos;000). Leave a box <strong>blank if the figure is not available</strong>. Blank is never treated as zero.
          Use a minus sign for losses and cash outflows. Totals left blank are derived from their parts where possible.
        </p>
      </div>
      <Flash ok={ok} error={error} />

      <form action={savePeriod.bind(null, id, pid)} className="space-y-5">
        <section className="card grid gap-4 md:grid-cols-3">
          <div><label className="label">Period end</label><input className="input" type="date" name="period_end" defaultValue={p.period_end} required /></div>
          <div><label className="label">Period length (months)</label><input className="input" type="number" name="period_months" min={1} max={24} defaultValue={p.period_months} required /></div>
          <label className="flex items-center gap-2 pt-6 text-sm"><input type="checkbox" name="audited" defaultChecked={p.audited} /> Audited accounts</label>
        </section>

        {SECTIONS.map((s) => (
          <section key={s.key} className="card">
            <h2 className="mb-3 font-semibold">{s.title}</h2>
            <div className="grid gap-x-6 gap-y-3 md:grid-cols-2">
              {SME_FIELDS.filter((f) => f.section === s.key).map((f) => {
                const v = p.data[f.key];
                return (
                  <div key={f.key}>
                    <label className="label" htmlFor={f.key}>{f.label}{f.signed ? " (±)" : ""}</label>
                    <input className="input text-right" id={f.key} name={f.key} inputMode="decimal" defaultValue={v === null || v === undefined ? "" : String(v)} />
                  </div>
                );
              })}
            </div>
          </section>
        ))}

        <div className="flex flex-wrap items-center gap-3">
          <SubmitButton pendingText="Saving…">Save figures and recalculate</SubmitButton>
          <Link href={`/cases/${id}/sme`} className="btn-secondary">Cancel</Link>
        </div>
      </form>

      <form action={deletePeriod.bind(null, id, pid)} className="border-t border-slate-200 pt-4">
        <SubmitButton className="text-sm text-rose-700 hover:underline" pendingText="Deleting…" confirmMessage={`Delete the financial period ending ${p.period_end} and all its figures? Saved history snapshots are kept.`}>
          Delete this period
        </SubmitButton>
      </form>
    </div>
  );
}
