-- Gossip for Tamero (gossip.tamero.app): the owner's analytics, beside the app's own tables.
-- Only counts, page kinds, short labels and random ids: never names, phones, emails,
-- addresses, titles, paths, tokens or IP addresses.

CREATE TABLE IF NOT EXISTS gossip_meta (k TEXT PRIMARY KEY, v TEXT NOT NULL);

-- One row per visitor per day per kind of page. vid = first 8 bytes of
-- SHA-256(salt | IP | user agent); the salt stays in gossip_meta. Kept 25 months.
CREATE TABLE IF NOT EXISTS gossip_visitor_days (
  day TEXT NOT NULL, vid TEXT NOT NULL,
  kind TEXT NOT NULL,              -- home | sale | request | seller | signin | legal | demo | other
  country TEXT,
  PRIMARY KEY (day, vid, kind)
) WITHOUT ROWID;

-- Page views per day, kind and referring domain ('' = direct).
CREATE TABLE IF NOT EXISTS gossip_page_views (
  day TEXT NOT NULL, kind TEXT NOT NULL, ref TEXT NOT NULL DEFAULT '', n INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, kind, ref)
) WITHOUT ROWID;

-- Core Web Vitals as daily histograms per page kind.
CREATE TABLE IF NOT EXISTS gossip_vitals (
  day TEXT NOT NULL, kind TEXT NOT NULL, metric TEXT NOT NULL, b INTEGER NOT NULL, n INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, kind, metric, b)
) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS gossip_api_daily (
  day TEXT PRIMARY KEY, total INTEGER NOT NULL DEFAULT 0, errors INTEGER NOT NULL DEFAULT 0
);

-- One row per thing that happened. seller_id and ref (an inquiry or piece id) are the
-- app's random ids; detail is a short label (a room, a method, pickup/delivery); n a count.
CREATE TABLE IF NOT EXISTS gossip_activity (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL, kind TEXT NOT NULL,
  vid TEXT, seller_id TEXT, ref TEXT, detail TEXT, n INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS idx_gossip_activity_at ON gossip_activity(at);
CREATE INDEX IF NOT EXISTS idx_gossip_activity_kind ON gossip_activity(kind, at);
