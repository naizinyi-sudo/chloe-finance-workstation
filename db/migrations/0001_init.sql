-- Chloe Finance Workstation: initial schema (SQLite, local file on this PC)
-- Applied automatically on first start. Money is MYR stored as REAL, rounded to 2 decimals on input.
-- Booleans are INTEGER 0/1. Dates are ISO text (YYYY-MM-DD), timestamps ISO text (UTC).

-- ---------- login (single user) ----------
CREATE TABLE users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,          -- scrypt$N$r$p$salt$hash
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,          -- sha256 of the cookie token (raw token never stored)
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE login_attempts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  success INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- ---------- customers ----------
CREATE TABLE customers (
  id TEXT PRIMARY KEY,
  full_name TEXT NOT NULL,
  ic_number TEXT,
  phone TEXT,
  email TEXT,
  address TEXT,
  preferred_language TEXT NOT NULL DEFAULT 'en' CHECK (preferred_language IN ('en','zh')),
  employer_name TEXT,
  job_title TEXT,
  employment_type TEXT CHECK (employment_type IN ('salaried','self_employed','business_owner','commission','contract','retired','other')),
  employment_start TEXT,
  notes TEXT,
  is_synthetic INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE companies (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  company_name TEXT NOT NULL,
  ssm_reg_no TEXT,
  entity_type TEXT CHECK (entity_type IN ('sole_prop','partnership','sdn_bhd','berhad','llp','other')),
  industry TEXT,
  date_incorporated TEXT,
  address TEXT,
  paid_up_capital REAL,
  customer_role TEXT,
  notes TEXT,
  is_synthetic INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- ---------- DSR rule sets (configurable per bank) ----------
CREATE TABLE dsr_rule_sets (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  bank_name TEXT,
  income_basis TEXT NOT NULL DEFAULT 'net' CHECK (income_basis IN ('net','gross')),
  thresholds TEXT NOT NULL DEFAULT '[]',              -- JSON [{ "max_income": 3000, "limit_pct": 60 }, ...]
  credit_card_pct_of_balance REAL,
  variable_income_recognition_pct REAL NOT NULL DEFAULT 100,
  rules TEXT NOT NULL DEFAULT '{}',                    -- JSON extra switches
  is_default INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- ---------- financing cases ----------
CREATE TABLE cases (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  company_id TEXT REFERENCES companies(id) ON DELETE SET NULL,
  case_type TEXT NOT NULL CHECK (case_type IN ('personal_loan','sme_financing')),
  status TEXT NOT NULL DEFAULT 'lead' CHECK (status IN
    ('lead','collecting_docs','under_analysis','ready_to_submit','submitted','approved','rejected','disbursed','closed')),
  reference_code TEXT NOT NULL UNIQUE,
  requested_amount REAL CHECK (requested_amount IS NULL OR requested_amount >= 0),
  tenure_months INTEGER CHECK (tenure_months IS NULL OR tenure_months BETWEEN 1 AND 480),
  rate_percent REAL CHECK (rate_percent IS NULL OR rate_percent BETWEEN 0 AND 100),
  rate_method TEXT CHECK (rate_method IN ('flat','reducing')),
  purpose TEXT,
  bank_name TEXT,
  dsr_rule_set_id TEXT REFERENCES dsr_rule_sets(id) ON DELETE SET NULL,
  next_follow_up TEXT,
  notes TEXT,
  is_synthetic INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE case_status_history (
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
  from_status TEXT,
  to_status TEXT NOT NULL,
  note TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- ---------- documents (files saved in the private local documents folder) ----------
CREATE TABLE documents (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  case_id TEXT REFERENCES cases(id) ON DELETE SET NULL,
  file_name TEXT NOT NULL,
  storage_path TEXT NOT NULL,           -- relative to DATA_DIR/documents
  mime_type TEXT,
  size_bytes INTEGER,
  sha256 TEXT,
  doc_category TEXT CHECK (doc_category IN
    ('payslip','ea_form','bank_statement','ctos','ccris','ssm','company_profile','pl','balance_sheet','cash_flow','ic','other')),
  processing_status TEXT NOT NULL DEFAULT 'uploaded' CHECK (processing_status IN ('uploaded','extracting','extracted','reviewed','failed')),
  extracted_text TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- Values found in documents. NOTHING here is used in calculations until status = 'confirmed'.
CREATE TABLE extracted_fields (
  id TEXT PRIMARY KEY,
  document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  case_id TEXT REFERENCES cases(id) ON DELETE CASCADE,
  field_key TEXT NOT NULL,
  field_label TEXT,
  raw_text TEXT,
  proposed_value TEXT,
  confirmed_value TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','confirmed','rejected')),
  method TEXT CHECK (method IN ('pattern','ocr','ai','manual')),
  confidence REAL,
  confirmed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- ---------- personal finances ----------
CREATE TABLE incomes (
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
  income_type TEXT NOT NULL CHECK (income_type IN ('basic_salary','fixed_allowance','variable','overtime','commission','rental','business','other')),
  description TEXT,
  gross_monthly REAL CHECK (gross_monthly IS NULL OR gross_monthly >= 0),
  net_monthly REAL CHECK (net_monthly IS NULL OR net_monthly >= 0),
  source TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('manual','document')),
  extracted_field_id TEXT REFERENCES extracted_fields(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE commitments (
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
  commitment_type TEXT NOT NULL CHECK (commitment_type IN ('housing','car','personal','credit_card','ptptn','overdraft','business','other')),
  lender TEXT,
  monthly_instalment REAL CHECK (monthly_instalment IS NULL OR monthly_instalment >= 0),
  outstanding_balance REAL,
  credit_limit REAL,
  to_be_settled INTEGER NOT NULL DEFAULT 0,
  source TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('manual','document','credit_report')),
  extracted_field_id TEXT REFERENCES extracted_fields(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- ---------- SME financial statements (data = JSON, keys in docs/SCHEMA.md) ----------
CREATE TABLE financial_statements (
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
  company_id TEXT REFERENCES companies(id) ON DELETE SET NULL,
  period_end TEXT NOT NULL,
  period_months INTEGER NOT NULL DEFAULT 12 CHECK (period_months BETWEEN 1 AND 24),
  audited INTEGER NOT NULL DEFAULT 0,
  data TEXT NOT NULL DEFAULT '{}',
  source TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('manual','document')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- ---------- credit reports ----------
CREATE TABLE credit_reports (
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
  document_id TEXT REFERENCES documents(id) ON DELETE SET NULL,
  bureau TEXT NOT NULL CHECK (bureau IN ('ctos','ccris')),
  subject TEXT NOT NULL DEFAULT 'individual' CHECK (subject IN ('individual','company')),
  report_date TEXT,
  score INTEGER,
  observations TEXT NOT NULL DEFAULT '[]',
  summary TEXT NOT NULL DEFAULT '{}',
  confirmed INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE credit_facilities (
  id TEXT PRIMARY KEY,
  credit_report_id TEXT NOT NULL REFERENCES credit_reports(id) ON DELETE CASCADE,
  lender TEXT,
  facility_type TEXT,
  limit_amount REAL,
  outstanding REAL,
  instalment REAL,
  conduct_12m TEXT,
  max_arrears_months INTEGER,
  special_attention INTEGER NOT NULL DEFAULT 0,
  legal_action INTEGER NOT NULL DEFAULT 0,
  restructured INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- ---------- analysis history, reports, messages ----------
CREATE TABLE analyses (
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
  analysis_type TEXT NOT NULL CHECK (analysis_type IN ('dsr','loan_simulation','sme_ratios','credit','narrative')),
  engine_version TEXT NOT NULL,
  inputs TEXT NOT NULL,          -- JSON snapshot of exact inputs used
  assumptions TEXT NOT NULL,     -- JSON rule set, rate method, recognition %, etc.
  results TEXT NOT NULL,
  flags TEXT NOT NULL DEFAULT '[]',
  label TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE report_versions (
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
  version INTEGER NOT NULL,
  language TEXT NOT NULL CHECK (language IN ('en','zh','bilingual')),
  content TEXT NOT NULL,
  analysis_ids TEXT NOT NULL DEFAULT '[]',
  pdf_path TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (case_id, version, language)
);

CREATE TABLE message_drafts (
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
  language TEXT NOT NULL CHECK (language IN ('en','zh')),
  purpose TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  entity TEXT NOT NULL,
  entity_id TEXT,
  action TEXT NOT NULL,
  details TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- audit log is append-only
CREATE TRIGGER audit_log_no_update BEFORE UPDATE ON audit_log BEGIN SELECT RAISE(ABORT, 'audit_log is append-only'); END;
CREATE TRIGGER audit_log_no_delete BEFORE DELETE ON audit_log BEGIN SELECT RAISE(ABORT, 'audit_log is append-only'); END;

-- ---------- indexes ----------
CREATE INDEX idx_customers_name ON customers(full_name);
CREATE INDEX idx_companies_customer ON companies(customer_id);
CREATE INDEX idx_cases_customer ON cases(customer_id);
CREATE INDEX idx_cases_status ON cases(status);
CREATE INDEX idx_case_hist_case ON case_status_history(case_id);
CREATE INDEX idx_documents_customer ON documents(customer_id);
CREATE INDEX idx_documents_case ON documents(case_id);
CREATE INDEX idx_extracted_doc ON extracted_fields(document_id);
CREATE INDEX idx_incomes_case ON incomes(case_id);
CREATE INDEX idx_commitments_case ON commitments(case_id);
CREATE INDEX idx_fs_case ON financial_statements(case_id);
CREATE INDEX idx_cr_case ON credit_reports(case_id);
CREATE INDEX idx_cf_report ON credit_facilities(credit_report_id);
CREATE INDEX idx_analyses_case ON analyses(case_id, created_at);
CREATE INDEX idx_reports_case ON report_versions(case_id);
CREATE INDEX idx_messages_case ON message_drafts(case_id);
CREATE INDEX idx_sessions_expiry ON sessions(expires_at);
