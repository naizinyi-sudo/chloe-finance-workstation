import type { Flag } from "@/engine/dsr";

const STYLE = {
  error: "border-rose-200 bg-rose-50 text-rose-800",
  warning: "border-amber-200 bg-amber-50 text-amber-900",
  info: "border-sky-200 bg-sky-50 text-sky-900",
};
const LABEL = { error: "Missing / invalid", warning: "Concern", info: "Note" };

export function FlagList({ flags }: { flags: Flag[] }) {
  if (!flags.length) return <p className="text-sm text-emerald-700">No missing data or concerns detected by the rules.</p>;
  const order = { error: 0, warning: 1, info: 2 };
  return (
    <ul className="space-y-2">
      {[...flags].sort((a, b) => order[a.level] - order[b.level]).map((f, i) => (
        <li key={i} className={`rounded-md border px-3 py-2 text-sm ${STYLE[f.level]}`}>
          <strong className="mr-1">{LABEL[f.level]}:</strong>
          {f.message}
        </li>
      ))}
    </ul>
  );
}
