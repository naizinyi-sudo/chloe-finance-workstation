export const CASE_STATUSES = [
  "lead",
  "collecting_docs",
  "under_analysis",
  "ready_to_submit",
  "submitted",
  "approved",
  "rejected",
  "disbursed",
  "closed",
] as const;
export type CaseStatus = (typeof CASE_STATUSES)[number];

export const STATUS_LABEL: Record<CaseStatus, string> = {
  lead: "Lead",
  collecting_docs: "Collecting documents",
  under_analysis: "Under analysis",
  ready_to_submit: "Ready to submit",
  submitted: "Submitted to bank",
  approved: "Approved by bank",
  rejected: "Rejected by bank",
  disbursed: "Disbursed",
  closed: "Closed",
};

export const STATUS_COLOR: Record<CaseStatus, string> = {
  lead: "bg-slate-100 text-slate-700",
  collecting_docs: "bg-amber-100 text-amber-800",
  under_analysis: "bg-blue-100 text-blue-800",
  ready_to_submit: "bg-indigo-100 text-indigo-800",
  submitted: "bg-violet-100 text-violet-800",
  approved: "bg-emerald-100 text-emerald-800",
  rejected: "bg-rose-100 text-rose-800",
  disbursed: "bg-teal-100 text-teal-800",
  closed: "bg-gray-200 text-gray-600",
};

export const CASE_TYPES = ["personal_loan", "sme_financing"] as const;
export type CaseType = (typeof CASE_TYPES)[number];
export const CASE_TYPE_LABEL: Record<CaseType, string> = {
  personal_loan: "Personal Loan",
  sme_financing: "SME Financing",
};

export const EMPLOYMENT_TYPES = {
  salaried: "Salaried",
  self_employed: "Self-employed",
  business_owner: "Business owner",
  commission: "Commission-based",
  contract: "Contract",
  retired: "Retired",
  other: "Other",
} as const;

export const ENTITY_TYPES = {
  sole_prop: "Sole proprietorship",
  partnership: "Partnership",
  sdn_bhd: "Sdn. Bhd.",
  berhad: "Berhad",
  llp: "PLT / LLP",
  other: "Other",
} as const;

export const RATE_METHODS = { reducing: "Reducing balance", flat: "Flat rate" } as const;

export const DOC_STATUS: Record<string, { label: string; cls: string }> = {
  uploaded: { label: "Uploaded", cls: "bg-slate-100 text-slate-700" },
  extracting: { label: "Reading…", cls: "bg-slate-100 text-slate-700" },
  extracted: { label: "Needs review", cls: "bg-amber-100 text-amber-900" },
  reviewed: { label: "Reviewed", cls: "bg-emerald-100 text-emerald-800" },
  failed: { label: "Could not read", cls: "bg-rose-100 text-rose-800" },
};
