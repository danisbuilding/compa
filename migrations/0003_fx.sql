-- Daily exchange rates from MXN to each display currency (prices are stored in MXN).
CREATE TABLE fx (
  date       TEXT NOT NULL,                      -- YYYY-MM-DD
  currency   TEXT NOT NULL,                      -- USD, CAD, GBP, EUR, AUD, BRL
  per_mxn    REAL NOT NULL,                      -- units of currency per 1 MXN
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  PRIMARY KEY (date, currency)
);
