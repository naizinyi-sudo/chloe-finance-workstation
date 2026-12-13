import { STATUS_COLOR, STATUS_LABEL, CASE_TYPE_LABEL, type CaseStatus, type CaseType } from "@/lib/constants";

export function StatusBadge({ status }: { status: string }) {
  const s = status as CaseStatus;
  return (
    <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_COLOR[s] ?? "bg-slate-100"}`}>
      {STATUS_LABEL[s] ?? status}
    </span>
  );
}

export function TypeBadge({ type }: { type: string }) {
  const cls = type === "sme_financing" ? "bg-sky-50 text-sky-800 ring-sky-200" : "bg-brand-50 text-brand-700 ring-brand-100";
  return (
    <span className={`inline-block rounded px-2 py-0.5 text-xs font-medium ring-1 ${cls}`}>
      {CASE_TYPE_LABEL[type as CaseType] ?? type}
    </span>
  );
}

export function SyntheticBadge({ show }: { show: boolean }) {
  if (!show) return null;
  return (
    <span className="inline-block rounded bg-fuchsia-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-fuchsia-800">
      Synthetic test data
    </span>
  );
}

export function Flash({ error, ok }: { error?: string; ok?: string }) {
  if (error) return <p className="mb-4 rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>;
  if (ok) return <p className="mb-4 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{ok}</p>;
  return null;
}
