-- Compa: initial schema. See SPEC.md, "Data model".
-- ids are random strings; times are ISO-8601 UTC text.

CREATE TABLE sellers (
  id               TEXT PRIMARY KEY,
  login_email      TEXT NOT NULL UNIQUE,
  name             TEXT NOT NULL DEFAULT '',
  phone            TEXT,
  contact_email    TEXT,
  primary_channel  TEXT NOT NULL DEFAULT 'whatsapp' CHECK (primary_channel IN ('whatsapp','email')),
  ui_lang          TEXT NOT NULL DEFAULT 'es' CHECK (ui_lang IN ('en','es')),
  stripe_account_id TEXT,
  stripe_ready     INTEGER NOT NULL DEFAULT 0,
  created_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);

CREATE TABLE payment_methods (
  seller_id  TEXT NOT NULL REFERENCES sellers(id) ON DELETE CASCADE,
  method     TEXT NOT NULL CHECK (method IN ('card','spei','debit_card','cash','venmo','zelle','paypal','wise')),
  enabled    INTEGER NOT NULL DEFAULT 0,
  details    TEXT NOT NULL DEFAULT '{}',          -- JSON: clabe, holder, bank, handle, link…
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  PRIMARY KEY (seller_id, method)
);

CREATE TABLE sales (
  id               TEXT PRIMARY KEY,
  seller_id        TEXT NOT NULL REFERENCES sellers(id) ON DELETE CASCADE,
  slug             TEXT NOT NULL UNIQUE,
  title_en         TEXT NOT NULL DEFAULT '',
  title_es         TEXT NOT NULL DEFAULT '',
  default_lang     TEXT NOT NULL DEFAULT 'es' CHECK (default_lang IN ('en','es')),
  delivery_enabled INTEGER NOT NULL DEFAULT 0,
  delivery_fee_mxn INTEGER NOT NULL DEFAULT 0,
  pickup_area      TEXT NOT NULL DEFAULT '',
  status           TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','live','closed')),
  created_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);

CREATE TABLE items (
  id              TEXT PRIMARY KEY,
  sale_id         TEXT NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
  title_en        TEXT NOT NULL DEFAULT '',
  title_es        TEXT NOT NULL DEFAULT '',
  desc_en         TEXT NOT NULL DEFAULT '',
  desc_es         TEXT NOT NULL DEFAULT '',
  price_mxn       INTEGER NOT NULL,
  category        TEXT NOT NULL DEFAULT '',
  room            TEXT NOT NULL DEFAULT '',
  status          TEXT NOT NULL DEFAULT 'available' CHECK (status IN ('available','hold','sold')),
  hold_inquiry_id TEXT,
  sort            INTEGER NOT NULL DEFAULT 0,
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE INDEX items_sale ON items(sale_id, sort);

CREATE TABLE item_photos (
  id         TEXT PRIMARY KEY,
  item_id    TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  r2_key     TEXT NOT NULL,
  width      INTEGER,
  height     INTEGER,
  sort       INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);

CREATE TABLE availability (
  sale_id    TEXT NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
  date       TEXT NOT NULL,                        -- YYYY-MM-DD, seller's local date
  part       TEXT NOT NULL CHECK (part IN ('morning','afternoon','evening')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  PRIMARY KEY (sale_id, date, part)
);

CREATE TABLE inquiries (
  id               TEXT PRIMARY KEY,
  sale_id          TEXT NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
  token            TEXT NOT NULL UNIQUE,           -- buyer's private request-page link
  buyer_name       TEXT NOT NULL,
  buyer_phone      TEXT,
  buyer_email      TEXT,
  lang             TEXT NOT NULL DEFAULT 'es' CHECK (lang IN ('en','es')),
  fulfilment       TEXT NOT NULL CHECK (fulfilment IN ('pickup','delivery')),
  slot_date        TEXT,
  slot_window      TEXT CHECK (slot_window IN ('morning','afternoon','evening')),
  other_time       TEXT,
  address          TEXT,                           -- JSON: street, colonia, cp
  preferred_method TEXT,
  message          TEXT,
  status           TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','released','paid','done','cancelled')),
  created_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  CHECK (buyer_phone IS NOT NULL OR buyer_email IS NOT NULL)
);
CREATE INDEX inquiries_sale ON inquiries(sale_id, created_at);

CREATE TABLE inquiry_items (
  inquiry_id TEXT NOT NULL REFERENCES inquiries(id) ON DELETE CASCADE,
  item_id    TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  PRIMARY KEY (inquiry_id, item_id)
);

CREATE TABLE releases (
  id          TEXT PRIMARY KEY,
  inquiry_id  TEXT NOT NULL REFERENCES inquiries(id) ON DELETE CASCADE,
  methods     TEXT NOT NULL,                       -- JSON array of payment_methods.method
  released_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  revoked_at  TEXT
);

CREATE TABLE payments (
  id                TEXT PRIMARY KEY,
  inquiry_id        TEXT NOT NULL REFERENCES inquiries(id) ON DELETE CASCADE,
  method            TEXT NOT NULL,
  amount_mxn        INTEGER NOT NULL,
  stripe_session_id TEXT,
  status            TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','paid','expired','refunded')),
  created_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);

CREATE TABLE login_tokens (
  email      TEXT NOT NULL,
  token_hash TEXT NOT NULL PRIMARY KEY,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);

CREATE TABLE fx_rates (
  date       TEXT PRIMARY KEY,                     -- YYYY-MM-DD
  mxn_usd    REAL NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
