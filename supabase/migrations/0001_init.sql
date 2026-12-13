-- Chloe Finance Workstation - initial schema
-- Run in Supabase > SQL Editor (or `supabase db push`). Safe to read top-to-bottom.
-- Every table carries owner_id and is protected by Row-Level Security (RLS):
-- a logged-in user can only ever see/modify rows where owner_id = their own user id.

create extension if not exists pgcrypto;

-- ---------- helper: updated_at trigger ----------
create or replace function public.set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

-- ---------- customers ----------
create table public.customers (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  full_name text not null,
  ic_number text,                       -- NRIC / passport (stored privately, never sent to AI by default)
  phone text,
  email text,
  address text,
  preferred_language text not null default 'en' check (preferred_language in ('en','zh')),
  employer_name text,
  job_title text,
  employment_type text check (employment_type in ('salaried','self_employed','business_owner','commission','contract','retired','other')),
  employment_start date,
  notes text,
  is_synthetic boolean not null default false,   -- TRUE = clearly-labelled test data, never real
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------- companies (SME) ----------
create table public.companies (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  customer_id uuid not null references public.customers(id) on delete cascade,
  company_name text not null,
  ssm_reg_no text,
  entity_type text check (entity_type in ('sole_prop','partnership','sdn_bhd','berhad','llp','other')),
  industry text,
  date_incorporated date,
  address text,
  paid_up_capital numeric(16,2),
  customer_role text,                    -- e.g. Director, Shareholder 60%
  notes text,
  is_synthetic boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------- DSR rule sets (configurable per bank) ----------
create table public.dsr_rule_sets (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  bank_name text,
  income_basis text not null default 'net' check (income_basis in ('net','gross')),
  -- tiers: [{ "max_income": 3000, "limit_pct": 60 }, { "max_income": null, "limit_pct": 70 }]
  thresholds jsonb not null default '[]'::jsonb,
  credit_card_pct_of_balance numeric(6,3),        -- e.g. 5 (= 5% of outstanding)
  variable_income_recognition_pct numeric(6,3) not null default 100,
  rules jsonb not null default '{}'::jsonb,       -- any extra bank-specific switches
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------- financing cases ----------
create table public.cases (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  customer_id uuid not null references public.customers(id) on delete cascade,
  company_id uuid references public.companies(id) on delete set null,
  case_type text not null check (case_type in ('personal_loan','sme_financing')),
  status text not null default 'lead' check (status in
    ('lead','collecting_docs','under_analysis','ready_to_submit','submitted','approved','rejected','disbursed','closed')),
  reference_code text not null,
  requested_amount numeric(16,2) check (requested_amount is null or requested_amount >= 0),
  tenure_months int check (tenure_months is null or tenure_months between 1 and 480),
  rate_percent numeric(7,4) check (rate_percent is null or rate_percent between 0 and 100),
  rate_method text check (rate_method in ('flat','reducing')),
  purpose text,
  bank_name text,
  dsr_rule_set_id uuid references public.dsr_rule_sets(id) on delete set null,
  next_follow_up date,
  notes text,
  is_synthetic boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index cases_owner_ref_idx on public.cases(owner_id, reference_code);

create table public.case_status_history (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  case_id uuid not null references public.cases(id) on delete cascade,
  from_status text,
  to_status text not null,
  note text,
  created_at timestamptz not null default now()
);

-- ---------- documents (files live in private storage bucket 'documents') ----------
create table public.documents (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  customer_id uuid not null references public.customers(id) on delete cascade,
  case_id uuid references public.cases(id) on delete set null,
  file_name text not null,
  storage_path text not null,            -- '<owner_id>/<customer_id>/<uuid>-<file>'
  mime_type text,
  size_bytes bigint,
  sha256 text,
  doc_category text check (doc_category in
    ('payslip','ea_form','bank_statement','ctos','ccris','ssm','company_profile','pl','balance_sheet','cash_flow','ic','other')),
  processing_status text not null default 'uploaded' check (processing_status in ('uploaded','extracting','extracted','reviewed','failed')),
  extracted_text text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Values pulled from a document. NOTHING here is used in calculations until status = 'confirmed'.
create table public.extracted_fields (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  document_id uuid not null references public.documents(id) on delete cascade,
  case_id uuid references public.cases(id) on delete cascade,
  field_key text not null,
  field_label text,
  raw_text text,                          -- exact snippet found in the document
  proposed_value text,
  confirmed_value text,
  status text not null default 'pending' check (status in ('pending','confirmed','rejected')),
  method text check (method in ('pattern','ocr','ai','manual')),
  confidence numeric(5,2),
  confirmed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------- personal finances ----------
create table public.incomes (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  case_id uuid not null references public.cases(id) on delete cascade,
  income_type text not null check (income_type in ('basic_salary','fixed_allowance','variable','overtime','commission','rental','business','other')),
  description text,
  gross_monthly numeric(16,2) check (gross_monthly is null or gross_monthly >= 0),
  net_monthly numeric(16,2) check (net_monthly is null or net_monthly >= 0),
  source text not null default 'manual' check (source in ('manual','document')),
  extracted_field_id uuid references public.extracted_fields(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.commitments (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  case_id uuid not null references public.cases(id) on delete cascade,
  commitment_type text not null check (commitment_type in ('housing','car','personal','credit_card','ptptn','overdraft','business','other')),
  lender text,
  monthly_instalment numeric(16,2) check (monthly_instalment is null or monthly_instalment >= 0),
  outstanding_balance numeric(16,2),
  credit_limit numeric(16,2),
  to_be_settled boolean not null default false,  -- will be settled by the new financing
  source text not null default 'manual' check (source in ('manual','document','credit_report')),
  extracted_field_id uuid references public.extracted_fields(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------- SME financial statements ----------
-- data keys are documented in docs/SCHEMA.md (revenue, cost_of_sales, ... total_equity, operating_cash_flow ...)
create table public.financial_statements (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  case_id uuid not null references public.cases(id) on delete cascade,
  company_id uuid references public.companies(id) on delete set null,
  period_end date not null,
  period_months int not null default 12 check (period_months between 1 and 24),
  audited boolean not null default false,
  data jsonb not null default '{}'::jsonb,
  source text not null default 'manual' check (source in ('manual','document')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------- credit reports ----------
create table public.credit_reports (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  case_id uuid not null references public.cases(id) on delete cascade,
  document_id uuid references public.documents(id) on delete set null,
  bureau text not null check (bureau in ('ctos','ccris')),
  subject text not null default 'individual' check (subject in ('individual','company')),
  report_date date,
  score int,
  observations jsonb not null default '[]'::jsonb,
  summary jsonb not null default '{}'::jsonb,
  confirmed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.credit_facilities (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  credit_report_id uuid not null references public.credit_reports(id) on delete cascade,
  lender text,
  facility_type text,
  limit_amount numeric(16,2),
  outstanding numeric(16,2),
  instalment numeric(16,2),
  conduct_12m text,                  -- e.g. '000000001200' (months in arrears, most recent first)
  max_arrears_months int,
  special_attention boolean not null default false,
  legal_action boolean not null default false,
  restructured boolean not null default false,
  created_at timestamptz not null default now()
);

-- ---------- analysis history, reports, messages ----------
create table public.analyses (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  case_id uuid not null references public.cases(id) on delete cascade,
  analysis_type text not null check (analysis_type in ('dsr','loan_simulation','sme_ratios','credit','narrative')),
  engine_version text not null,
  inputs jsonb not null,             -- frozen snapshot of the exact inputs used
  assumptions jsonb not null,        -- rule set, rate method, recognition %, etc.
  results jsonb not null,
  flags jsonb not null default '[]'::jsonb,
  label text,
  created_at timestamptz not null default now()
);

create table public.report_versions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  case_id uuid not null references public.cases(id) on delete cascade,
  version int not null,
  language text not null check (language in ('en','zh','bilingual')),
  content jsonb not null,            -- editable report sections
  analysis_ids uuid[] not null default '{}',
  pdf_path text,
  created_at timestamptz not null default now(),
  unique (case_id, version, language)
);

create table public.message_drafts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  case_id uuid not null references public.cases(id) on delete cascade,
  language text not null check (language in ('en','zh')),
  purpose text not null,
  body text not null,
  created_at timestamptz not null default now()
);

create table public.audit_log (
  id bigint generated always as identity primary key,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  entity text not null,
  entity_id uuid,
  action text not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- ---------- indexes ----------
create index on public.customers(owner_id, full_name);
create index on public.companies(customer_id);
create index on public.cases(customer_id);
create index on public.cases(owner_id, status);
create index on public.case_status_history(case_id);
create index on public.documents(customer_id);
create index on public.documents(case_id);
create index on public.extracted_fields(document_id);
create index on public.incomes(case_id);
create index on public.commitments(case_id);
create index on public.financial_statements(case_id);
create index on public.credit_reports(case_id);
create index on public.credit_facilities(credit_report_id);
create index on public.analyses(case_id, created_at desc);
create index on public.report_versions(case_id);
create index on public.message_drafts(case_id);
create index on public.audit_log(owner_id, created_at desc);

-- ---------- updated_at triggers ----------
do $$
declare t text;
begin
  foreach t in array array['customers','companies','dsr_rule_sets','cases','documents','extracted_fields',
                           'incomes','commitments','financial_statements','credit_reports']
  loop
    execute format('create trigger %I_updated_at before update on public.%I for each row execute function public.set_updated_at()', t, t);
  end loop;
end $$;

-- ---------- Row-Level Security: owner only ----------
do $$
declare t text;
begin
  foreach t in array array['customers','companies','dsr_rule_sets','cases','case_status_history','documents',
                           'extracted_fields','incomes','commitments','financial_statements','credit_reports',
                           'credit_facilities','analyses','report_versions','message_drafts','audit_log']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format($p$create policy owner_all on public.%I for all to authenticated
                     using (owner_id = auth.uid()) with check (owner_id = auth.uid())$p$, t);
  end loop;
end $$;

-- audit log is append-only from the app
drop policy owner_all on public.audit_log;
create policy audit_select on public.audit_log for select to authenticated using (owner_id = auth.uid());
create policy audit_insert on public.audit_log for insert to authenticated with check (owner_id = auth.uid());

-- ---------- private storage bucket ----------
insert into storage.buckets (id, name, public, file_size_limit)
values ('documents', 'documents', false, 26214400)  -- 25 MB per file
on conflict (id) do nothing;

create policy "documents owner read" on storage.objects for select to authenticated
  using (bucket_id = 'documents' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "documents owner insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'documents' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "documents owner update" on storage.objects for update to authenticated
  using (bucket_id = 'documents' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "documents owner delete" on storage.objects for delete to authenticated
  using (bucket_id = 'documents' and (storage.foldername(name))[1] = auth.uid()::text);
