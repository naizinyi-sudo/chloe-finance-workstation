-- Phase 4: extraction details and review notes.
ALTER TABLE documents ADD COLUMN extraction_method TEXT CHECK (extraction_method IN ('pdf_text','ocr'));
ALTER TABLE documents ADD COLUMN ocr_confidence REAL;
ALTER TABLE documents ADD COLUMN page_count INTEGER;
ALTER TABLE documents ADD COLUMN notes TEXT NOT NULL DEFAULT '[]';   -- JSON array of strings (warnings / cross-checks)
ALTER TABLE documents ADD COLUMN applied_at TEXT;                    -- when confirmed values were last applied to the case
ALTER TABLE extracted_fields ADD COLUMN value_kind TEXT NOT NULL DEFAULT 'money' CHECK (value_kind IN ('money','text'));
ALTER TABLE extracted_fields ADD COLUMN note TEXT;
CREATE INDEX IF NOT EXISTS idx_documents_case ON documents(case_id);
CREATE INDEX IF NOT EXISTS idx_extracted_fields_doc ON extracted_fields(document_id);
