import { CASE_TYPES, CASE_TYPE_LABEL, RATE_METHODS } from "@/lib/constants";
import { SubmitButton } from "./SubmitButton";

type CaseValues = Partial<{
  case_type: string;
  company_id: string | null;
  requested_amount: number | null;
  tenure_months: number | null;
  rate_percent: number | null;
  rate_method: string | null;
  purpose: string | null;
  bank_name: string | null;
  next_follow_up: string | null;
  notes: string | null;
}>;

export function CaseForm({
  action,
  companies,
  initial = {},
  submitLabel,
  allowTypeChange = false,
}: {
  action: (form: FormData) => Promise<void>;
  companies: { id: string; company_name: string }[];
  initial?: CaseValues;
  submitLabel: string;
  allowTypeChange?: boolean;
}) {
  const v = (k: keyof CaseValues) => {
    const x = initial[k];
    return x === null || x === undefined ? "" : String(x);
  };
  return (
    <form action={action} className="grid gap-4 md:grid-cols-3">
      <div>
        <label className="label">Case type *</label>
        {allowTypeChange ? (
          <select className="input" name="case_type" defaultValue={v("case_type") || "personal_loan"} required>
            {CASE_TYPES.map((t) => <option key={t} value={t}>{CASE_TYPE_LABEL[t]}</option>)}
          </select>
        ) : (
          <input className="input bg-slate-50" value={CASE_TYPE_LABEL[initial.case_type as keyof typeof CASE_TYPE_LABEL] ?? ""} disabled />
        )}
      </div>
      <div>
        <label className="label">Company (required for SME)</label>
        <select className="input" name="company_id" defaultValue={v("company_id")}>
          <option value="">— none —</option>
          {companies.map((c) => <option key={c.id} value={c.id}>{c.company_name}</option>)}
        </select>
      </div>
      <div><label className="label">Target bank / financier</label><input className="input" name="bank_name" defaultValue={v("bank_name")} /></div>
      <div><label className="label">Requested amount (RM)</label><input className="input" name="requested_amount" inputMode="decimal" defaultValue={v("requested_amount")} placeholder="e.g. 50,000" /></div>
      <div><label className="label">Tenure (months)</label><input className="input" name="tenure_months" type="number" min={1} max={480} defaultValue={v("tenure_months")} /></div>
      <div><label className="label">Interest / profit rate (% p.a.)</label><input className="input" name="rate_percent" inputMode="decimal" defaultValue={v("rate_percent")} placeholder="e.g. 6.5" /></div>
      <div>
        <label className="label">Rate method</label>
        <select className="input" name="rate_method" defaultValue={v("rate_method")}>
          <option value="">— not decided —</option>
          {Object.entries(RATE_METHODS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
      </div>
      <div><label className="label">Purpose</label><input className="input" name="purpose" defaultValue={v("purpose")} /></div>
      <div><label className="label">Next follow-up date</label><input className="input" type="date" name="next_follow_up" defaultValue={v("next_follow_up")} /></div>
      <div className="md:col-span-3"><label className="label">Notes</label><textarea className="input" name="notes" rows={2} defaultValue={v("notes")} /></div>
      <div className="md:col-span-3"><SubmitButton>{submitLabel}</SubmitButton></div>
    </form>
  );
}
