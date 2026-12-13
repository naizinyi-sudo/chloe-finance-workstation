import { EMPLOYMENT_TYPES } from "@/lib/constants";
import { SubmitButton } from "./SubmitButton";

type Customer = Partial<{
  full_name: string;
  ic_number: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  preferred_language: string;
  employer_name: string | null;
  job_title: string | null;
  employment_type: string | null;
  employment_start: string | null;
  notes: string | null;
}>;

export function CustomerForm({
  action,
  initial = {},
  submitLabel,
}: {
  action: (form: FormData) => Promise<void>;
  initial?: Customer;
  submitLabel: string;
}) {
  const v = (k: keyof Customer) => (initial[k] as string | null | undefined) ?? "";
  return (
    <form action={action} className="space-y-6">
      <section className="card">
        <h2 className="mb-4 font-semibold">Personal details</h2>
        <div className="grid gap-4 md:grid-cols-2">
          <div className="md:col-span-2">
            <label className="label">Full name (as per IC) *</label>
            <input className="input" name="full_name" defaultValue={v("full_name")} required />
          </div>
          <div>
            <label className="label">IC / Passport no.</label>
            <input className="input" name="ic_number" defaultValue={v("ic_number")} placeholder="e.g. 900101-14-5678" />
          </div>
          <div>
            <label className="label">Phone (WhatsApp)</label>
            <input className="input" name="phone" defaultValue={v("phone")} placeholder="e.g. +60 12-345 6789" />
          </div>
          <div>
            <label className="label">Email</label>
            <input className="input" name="email" type="email" defaultValue={v("email")} />
          </div>
          <div>
            <label className="label">Preferred language</label>
            <select className="input" name="preferred_language" defaultValue={v("preferred_language") || "en"}>
              <option value="en">English</option>
              <option value="zh">中文 (Chinese)</option>
            </select>
          </div>
          <div className="md:col-span-2">
            <label className="label">Address</label>
            <textarea className="input" name="address" rows={2} defaultValue={v("address")} />
          </div>
        </div>
      </section>
      <section className="card">
        <h2 className="mb-4 font-semibold">Employment</h2>
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <label className="label">Employer / business name</label>
            <input className="input" name="employer_name" defaultValue={v("employer_name")} />
          </div>
          <div>
            <label className="label">Job title</label>
            <input className="input" name="job_title" defaultValue={v("job_title")} />
          </div>
          <div>
            <label className="label">Employment type</label>
            <select className="input" name="employment_type" defaultValue={v("employment_type")}>
              <option value="">— not provided —</option>
              {Object.entries(EMPLOYMENT_TYPES).map(([k, l]) => (
                <option key={k} value={k}>{l}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">Employment start date</label>
            <input className="input" name="employment_start" type="date" defaultValue={v("employment_start")} />
          </div>
          <div className="md:col-span-2">
            <label className="label">Notes</label>
            <textarea className="input" name="notes" rows={3} defaultValue={v("notes")} />
          </div>
        </div>
      </section>
      <div className="flex gap-2">
        <SubmitButton>{submitLabel}</SubmitButton>
      </div>
    </form>
  );
}
