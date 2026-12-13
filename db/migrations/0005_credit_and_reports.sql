-- Phase 5: credit report details (NULL = not yet checked; never assumed clean) and report options.
ALTER TABLE credit_reports ADD COLUMN bankruptcy INTEGER;            -- 1 yes, 0 no, NULL unknown
ALTER TABLE credit_reports ADD COLUMN legal_cases INTEGER;
ALTER TABLE credit_reports ADD COLUMN dishonoured_cheques INTEGER;
ALTER TABLE credit_reports ADD COLUMN enquiries_12m INTEGER;
ALTER TABLE credit_reports ADD COLUMN notes TEXT;
ALTER TABLE report_versions ADD COLUMN options TEXT NOT NULL DEFAULT '{}';
ALTER TABLE report_versions ADD COLUMN sha256 TEXT;
ALTER TABLE report_versions ADD COLUMN size_bytes INTEGER;
