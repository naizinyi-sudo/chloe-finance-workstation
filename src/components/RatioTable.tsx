import type { PeriodResult, RatioResult, Unit } from "@/engine/sme";
import { formatMYR } from "@/lib/format";

export function fmtRatio(v: number | null, unit: Unit): string {
  if (v === null) return "—";
  switch (unit) {
    case "pct":
      return `${v.toFixed(2)}%`;
    case "x":
      return `${v.toFixed(2)}×`;
    case "days":
      return `${Math.round(v)} days`;
    case "rm":
      return formatMYR(v);
  }
}

const DOT = { good: "bg-emerald-500", watch: "bg-amber-400", concern: "bg-rose-500" } as const;

export function RatioTable({ periods }: { periods: PeriodResult[] }) {
  if (!periods.length) return <p className="text-sm text-slate-500">No periods entered yet.</p>;
  const latest = periods.at(-1)!;
  const groups = [...new Set(latest.ratios.map((r) => r.group))];
  return (
    <div className="overflow-x-auto">
      <table className="min-w-full text-sm">
        <thead>
          <tr className="border-b border-slate-200">
            <th className="th">Ratio</th>
            {periods.map((p) => (
              <th key={p.period_end} className="th text-right">
                FY {p.period_end}
                {p.period_months !== 12 ? ` (${p.period_months}m)` : ""}
                {!p.audited ? " · unaudited" : ""}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {groups.map((g) => (
            <GroupRows key={g} group={g} periods={periods} rows={latest.ratios.filter((r) => r.group === g)} />
          ))}
        </tbody>
      </table>
      <p className="mt-2 flex flex-wrap gap-4 text-xs text-slate-500">
        <span><span className={`mr-1 inline-block h-2 w-2 rounded-full ${DOT.good}`} />Healthy</span>
        <span><span className={`mr-1 inline-block h-2 w-2 rounded-full ${DOT.watch}`} />Watch</span>
        <span><span className={`mr-1 inline-block h-2 w-2 rounded-full ${DOT.concern}`} />Concern</span>
        <span>— = not available (hover to see which items are needed)</span>
      </p>
    </div>
  );
}

function GroupRows({ group, periods, rows }: { group: string; periods: PeriodResult[]; rows: RatioResult[] }) {
  return (
    <>
      <tr className="bg-slate-50">
        <td colSpan={periods.length + 1} className="px-3 py-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">{group}</td>
      </tr>
      {rows.map((r) => (
        <tr key={r.key} className="border-b border-slate-100">
          <td className="td">{r.label}</td>
          {periods.map((p) => {
            const x = p.ratios.find((y) => y.key === r.key);
            return (
              <td key={p.period_end} className="td whitespace-nowrap text-right" title={x?.note ?? ""}>
                {x?.status && <span className={`mr-1.5 inline-block h-2 w-2 rounded-full ${DOT[x.status]}`} />}
                <span className={x?.value === null ? "text-slate-400" : ""}>{x ? fmtRatio(x.value, x.unit) : "—"}</span>
              </td>
            );
          })}
        </tr>
      ))}
    </>
  );
}
