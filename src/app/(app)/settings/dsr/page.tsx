import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { describeTiers, getRuleSet, listRuleSets, type RuleSet } from "@/lib/rules";
import { Flash } from "@/components/Badges";
import { SubmitButton } from "@/components/SubmitButton";
import { deleteRuleSet, saveRuleSet } from "./actions";

export default async function DsrRulesPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; error?: string; edit?: string; new?: string }>;
}) {
  const sp = await searchParams;
  await requireUser();
  const sets = listRuleSets();
  const editing = sp.edit ? getRuleSet(sp.edit) : null;
  const showForm = !!editing || sp.new === "1";

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">DSR rules</h1>
          <p className="text-sm text-slate-500">Each bank can have its own method. Each case chooses which rule set to use. Saved analyses keep a copy of the rules used at the time.</p>
        </div>
        {!showForm && <Link className="btn-primary" href="/settings/dsr?new=1">+ New rule set</Link>}
      </div>
      <Flash ok={sp.ok} error={sp.error} />

      {showForm && <RuleForm rs={editing} />}

      <div className="space-y-3">
        {sets.map((r) => (
          <div key={r.id} className="card flex flex-wrap items-start justify-between gap-3">
            <div className="text-sm">
              <div className="mb-1 flex items-center gap-2 text-base font-semibold">
                {r.name}
                {r.is_default && <span className="rounded bg-brand-100 px-2 py-0.5 text-xs text-brand-700">Default</span>}
              </div>
              {r.bank_name && <div className="text-slate-500">Bank: {r.bank_name}</div>}
              <ul className="mt-2 grid gap-x-6 gap-y-1 text-slate-700 sm:grid-cols-2">
                <li><strong>Income basis:</strong> {r.income_basis === "net" ? "Net income" : "Gross income"}</li>
                <li><strong>Limits:</strong> {describeTiers(r.thresholds)}</li>
                <li><strong>Credit cards:</strong> {r.credit_card_pct_of_balance === null ? "Monthly payment as entered" : `${r.credit_card_pct_of_balance}% of outstanding balance`}</li>
                <li><strong>Variable income (commission / OT):</strong> {r.variable_income_recognition_pct}% recognised</li>
                <li><strong>Rental income:</strong> {r.rental_income_recognition_pct}% · <strong>Business income:</strong> {r.business_income_recognition_pct}%</li>
                <li><strong>New instalment in DSR:</strong> {r.include_new_instalment ? "Yes" : "No"}{r.min_disposable_income !== null ? ` · Min disposable RM${r.min_disposable_income}` : ""}</li>
              </ul>
            </div>
            <div className="flex gap-2">
              <Link className="btn-secondary" href={`/settings/dsr?edit=${r.id}`}>Edit</Link>
              <form action={deleteRuleSet.bind(null, r.id)}>
                <SubmitButton className="btn-danger" pendingText="Deleting…" confirmMessage={`Delete rule set "${r.name}"? Cases using it will switch to the default. Saved analyses are not affected.`}>
                  Delete
                </SubmitButton>
              </form>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function RuleForm({ rs }: { rs: RuleSet | null }) {
  const bounded = (rs?.thresholds ?? []).filter((t) => t.max_income !== null).sort((a, b) => a.max_income! - b.max_income!);
  const top = (rs?.thresholds ?? []).find((t) => t.max_income === null);
  const v = (x: number | null | undefined) => (x === null || x === undefined ? "" : String(x));
  return (
    <form action={saveRuleSet.bind(null, rs?.id ?? null)} className="card space-y-5">
      <h2 className="font-semibold">{rs ? `Edit "${rs.name}"` : "New rule set"}</h2>
      <div className="grid gap-4 md:grid-cols-3">
        <div className="md:col-span-2"><label className="label">Name *</label><input className="input" name="name" defaultValue={rs?.name ?? ""} required placeholder="e.g. Bank A: Personal Financing-i" /></div>
        <div><label className="label">Bank</label><input className="input" name="bank_name" defaultValue={rs?.bank_name ?? ""} /></div>
        <div>
          <label className="label">Income basis *</label>
          <select className="input" name="income_basis" defaultValue={rs?.income_basis ?? "net"}>
            <option value="net">Net income</option>
            <option value="gross">Gross income</option>
          </select>
        </div>
      </div>

      <fieldset className="rounded-md border border-slate-200 p-4">
        <legend className="px-1 text-sm font-medium">DSR limits by income (on the basis above, after recognition %)</legend>
        <div className="grid items-end gap-3 md:grid-cols-4">
          {[0, 1].map((i) => (
            <div key={i} className="contents">
              <div><label className="label">Tier {i + 1}: income below (RM)</label><input className="input" name={`tier${i + 1}_max`} inputMode="decimal" defaultValue={v(bounded[i]?.max_income)} placeholder={i === 0 ? "e.g. 3000" : "optional"} /></div>
              <div><label className="label">Tier {i + 1}: limit (%)</label><input className="input" name={`tier${i + 1}_limit`} inputMode="decimal" defaultValue={v(bounded[i]?.limit_pct)} placeholder={i === 0 ? "e.g. 60" : "optional"} /></div>
            </div>
          ))}
          <div className="md:col-span-2 text-xs text-slate-500">Leave tier rows blank if the bank uses one limit for everyone.</div>
          <div><label className="label">Above all tiers: limit (%) *</label><input className="input" name="final_limit" inputMode="decimal" defaultValue={v(top?.limit_pct ?? 70)} required /></div>
        </div>
      </fieldset>

      <div className="grid gap-4 md:grid-cols-3">
        <div><label className="label">Credit card: % of outstanding (blank = use monthly payment)</label><input className="input" name="card_pct" inputMode="decimal" defaultValue={rs ? v(rs.credit_card_pct_of_balance) : "5"} /></div>
        <div><label className="label">Variable income recognised (%) *</label><input className="input" name="variable_pct" inputMode="decimal" defaultValue={v(rs?.variable_income_recognition_pct ?? 100)} required /></div>
        <div><label className="label">Rental income recognised (%) *</label><input className="input" name="rental_pct" inputMode="decimal" defaultValue={v(rs?.rental_income_recognition_pct ?? 100)} required /></div>
        <div><label className="label">Business income recognised (%) *</label><input className="input" name="business_pct" inputMode="decimal" defaultValue={v(rs?.business_income_recognition_pct ?? 100)} required /></div>
        <div><label className="label">Warn if disposable income below (RM)</label><input className="input" name="min_disposable_income" inputMode="decimal" defaultValue={v(rs?.min_disposable_income)} placeholder="optional" /></div>
      </div>
      <div className="flex flex-wrap gap-6 text-sm">
        <label className="flex items-center gap-2"><input type="checkbox" name="include_new_instalment" defaultChecked={rs ? rs.include_new_instalment : true} /> Include the new instalment in DSR</label>
        <label className="flex items-center gap-2"><input type="checkbox" name="is_default" defaultChecked={rs?.is_default ?? false} /> Use as default for new cases</label>
      </div>
      <div className="flex gap-2">
        <SubmitButton>{rs ? "Save rule set" : "Create rule set"}</SubmitButton>
        <Link className="btn-secondary" href="/settings/dsr">Cancel</Link>
      </div>
    </form>
  );
}
