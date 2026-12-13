import Link from "next/link";

type TabKey = "details" | "sme" | "dsr" | "simulate" | "credit" | "documents" | "reports" | "messages" | "history";

export function CaseTabs({ caseId, active, caseType }: { caseId: string; active: TabKey; caseType: string }) {
  const sme = caseType === "sme_financing";
  const tabs: { key: TabKey; href: string; label: string }[] = [
    { key: "details", href: `/cases/${caseId}`, label: "Case details" },
    ...(sme ? [{ key: "sme" as const, href: `/cases/${caseId}/sme`, label: "SME financials" }] : []),
    { key: "dsr", href: `/cases/${caseId}/dsr`, label: sme ? "Director DSR" : "Income, commitments & DSR" },
    { key: "simulate", href: `/cases/${caseId}/simulate`, label: "Simulator" },
    { key: "credit", href: `/cases/${caseId}/credit`, label: "Credit report" },
    { key: "documents", href: `/cases/${caseId}/documents`, label: "Documents" },
    { key: "reports", href: `/cases/${caseId}/reports`, label: "PDF reports" },
    { key: "messages", href: `/cases/${caseId}/messages`, label: "WhatsApp drafts" },
    { key: "history", href: `/cases/${caseId}/history`, label: "History" },
  ];
  return (
    <nav className="flex flex-wrap gap-1 border-b border-slate-200">
      {tabs.map((t) => (
        <Link
          key={t.key}
          href={t.href}
          className={`-mb-px rounded-t-md border px-3 py-2 text-sm font-medium ${
            t.key === active ? "border-slate-200 border-b-white bg-white text-brand-700" : "border-transparent text-slate-500 hover:text-slate-800"
          }`}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
