# Database schema — Chloe Finance Workstation

Source of truth: `db/migrations/*.sql` (SQLite, applied automatically at start-up and tracked in `schema_migrations`). Money is MYR stored as REAL, rounded to 2 decimals on input. Booleans are 0/1. JSON columns are stored as text.

**Security model:** single local user. The database file and documents live in `%LOCALAPPDATA%\ChloeFinanceWorkstation` (outside OneDrive). Login uses a scrypt password hash, server-side sessions (`sessions` table stores only a SHA-256 of the token) and a lockout after 5 failed attempts (`login_attempts`). `audit_log` is append-only (enforced by triggers).

| Table | Purpose | Key columns |
|---|---|---|
| `users` / `sessions` / `login_attempts` | Single login account, active sessions, sign-in attempts | email, password_hash; token_hash, expires_at; success |
| `customers` | Customer profile | full_name, ic_number, phone, email, employer_name, employment_type, preferred_language, is_synthetic |
| `companies` | SME company linked to a customer | company_name, ssm_reg_no, entity_type, industry, date_incorporated, paid_up_capital |
| `cases` | A financing case (Personal Loan or SME) | case_type, status, reference_code, requested_amount, tenure_months, rate_percent, rate_method (flat/reducing), dsr_rule_set_id |
| `case_status_history` | Every status change with note | from_status, to_status, note |
| `dsr_rule_sets` | Configurable bank DSR methods | income_basis (net/gross), thresholds (tiers), credit_card_pct_of_balance, variable_income_recognition_pct |
| `incomes` | Monthly income lines per case | income_type, gross_monthly, net_monthly, source |
| `commitments` | Existing monthly commitments | commitment_type, lender, monthly_instalment, outstanding_balance, to_be_settled |
| `financial_statements` | SME P&L / BS / CF for one period | period_end, period_months, audited, data (jsonb, keys below) |
| `documents` | Uploaded file metadata | storage_path, mime_type, sha256, doc_category, processing_status |
| `extracted_fields` | Values found in documents — **pending until you confirm** | field_key, raw_text, proposed_value, confirmed_value, status |
| `credit_reports` / `credit_facilities` | CTOS / CCRIS summaries and facility rows | bureau, score, conduct_12m, special_attention, legal_action |
| `analyses` | Saved analysis history — frozen inputs, assumptions, results, engine version | analysis_type, inputs, assumptions, results, flags |
| `report_versions` | Each generated report version (EN / 中文) | version, language, content, pdf_path |
| `message_drafts` | WhatsApp follow-up drafts (never auto-sent) | language, purpose, body |
| `audit_log` | Append-only record of changes | entity, entity_id, action, details |

## Case statuses
`lead → collecting_docs → under_analysis → ready_to_submit → submitted → approved / rejected → disbursed → closed`

## `financial_statements.data` keys (used from Phase 3)
P&L: `revenue, cost_of_sales, gross_profit, operating_expenses, depreciation, finance_cost, profit_before_tax, tax, net_profit`
Balance sheet: `cash, trade_receivables, inventory, current_assets, non_current_assets, total_assets, trade_payables, short_term_borrowings, current_liabilities, long_term_borrowings, non_current_liabilities, total_liabilities, total_equity`
Cash flow: `operating_cash_flow, investing_cash_flow, financing_cash_flow, capex`

A missing key means "not provided" — it is flagged, never assumed to be zero.
