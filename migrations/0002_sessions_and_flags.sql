-- Seller sessions (cookie holds a random token; only its hash is stored),
-- auto-translation flags, buyer "I've paid" and seller notes.

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  seller_id  TEXT NOT NULL REFERENCES sellers(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);

ALTER TABLE items ADD COLUMN source_lang TEXT NOT NULL DEFAULT 'en';
ALTER TABLE items ADD COLUMN other_auto INTEGER NOT NULL DEFAULT 1;
ALTER TABLE sales ADD COLUMN title_auto INTEGER NOT NULL DEFAULT 1;

ALTER TABLE inquiries ADD COLUMN buyer_reported_paid_at TEXT;
ALTER TABLE inquiries ADD COLUMN seller_note TEXT;
ALTER TABLE inquiries ADD COLUMN confirmed_at TEXT;

ALTER TABLE sellers ADD COLUMN notify_email INTEGER NOT NULL DEFAULT 1;
