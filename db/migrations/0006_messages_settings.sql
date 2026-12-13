-- Phase 6: app settings (e.g. the name used to sign WhatsApp drafts) and draft tracking.
CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value TEXT,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
-- Drafts are never sent by the app. 'sent' only records that the consultant says they sent it themselves.
ALTER TABLE message_drafts ADD COLUMN status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','sent'));
ALTER TABLE message_drafts ADD COLUMN sent_at TEXT;
ALTER TABLE message_drafts ADD COLUMN updated_at TEXT;
