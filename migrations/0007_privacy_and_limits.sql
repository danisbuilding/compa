-- Privacy and abuse limits (Dec 9 2026).
-- closed_at: when a sale was closed, so buyer data can be deleted 12 months later (privacy notice).
-- ip_hash: keyed hash of the requester's IP, for per-IP limits on sign-in emails and buyer requests.
ALTER TABLE sales ADD COLUMN closed_at TEXT;
UPDATE sales SET closed_at = strftime('%Y-%m-%dT%H:%M:%SZ','now') WHERE status = 'closed';
ALTER TABLE login_tokens ADD COLUMN ip_hash TEXT;
ALTER TABLE inquiries ADD COLUMN ip_hash TEXT;
CREATE INDEX IF NOT EXISTS login_tokens_created ON login_tokens (created_at);
CREATE INDEX IF NOT EXISTS inquiries_created ON inquiries (created_at);
