-- Separate the company's own facilities (used for SME DSCR) from the individual's / director's personal
-- commitments (used for personal DSR). Existing rows are personal.
ALTER TABLE commitments ADD COLUMN party TEXT NOT NULL DEFAULT 'individual' CHECK (party IN ('individual','company'));
CREATE INDEX idx_commitments_case_party ON commitments(case_id, party);
