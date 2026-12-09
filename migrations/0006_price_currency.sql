-- Currency a piece is priced in (Dec 9 2026). Only MXN is accepted for now; the list and the
-- switched-on set live in src/util.js (PRICE_CURRENCIES, PRICE_CURRENCIES_ON).
-- items.price_mxn keeps holding the amount; it is in pesos while MXN is the only currency on.
ALTER TABLE items ADD COLUMN price_currency TEXT NOT NULL DEFAULT 'MXN';
