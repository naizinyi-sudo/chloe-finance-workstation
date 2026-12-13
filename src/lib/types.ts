export type Customer = {
  id: string;
  full_name: string;
  ic_number: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  preferred_language: "en" | "zh";
  employer_name: string | null;
  job_title: string | null;
  employment_type: string | null;
  employment_start: string | null;
  notes: string | null;
  is_synthetic: number;
  created_at: string;
  updated_at: string;
};

export type Company = {
  id: string;
  customer_id: string;
  company_name: string;
  ssm_reg_no: string | null;
  entity_type: string | null;
  industry: string | null;
  date_incorporated: string | null;
  address: string | null;
  paid_up_capital: number | null;
  customer_role: string | null;
  notes: string | null;
  is_synthetic: number;
};

export type Case = {
  id: string;
  customer_id: string;
  company_id: string | null;
  case_type: "personal_loan" | "sme_financing";
  status: string;
  reference_code: string;
  requested_amount: number | null;
  tenure_months: number | null;
  rate_percent: number | null;
  rate_method: "flat" | "reducing" | null;
  purpose: string | null;
  bank_name: string | null;
  dsr_rule_set_id: string | null;
  next_follow_up: string | null;
  notes: string | null;
  is_synthetic: number;
  created_at: string;
  updated_at: string;
};

export type CaseRow = Case & { customer_name: string; company_name: string | null };

export type StatusHistory = {
  id: string;
  case_id: string;
  from_status: string | null;
  to_status: string;
  note: string | null;
  created_at: string;
};
