-- Delivery options (Dec 9 2026):
--  * A buyer can arrange their own delivery: their driver collects at a pickup time.
--    Stored as a pickup with own_delivery = 1 (avoids rebuilding inquiries for its CHECK).
--  * Seller delivery is quoted per request; the sale-wide flat fee is no longer used.
--  * The exact pickup address is private and shown to a buyer only when the seller shares it
--    (as 'address' in that request's release).
ALTER TABLE sales ADD COLUMN own_delivery_enabled INTEGER NOT NULL DEFAULT 0;
ALTER TABLE sales ADD COLUMN pickup_address TEXT NOT NULL DEFAULT '';
ALTER TABLE inquiries ADD COLUMN own_delivery INTEGER NOT NULL DEFAULT 0;
ALTER TABLE inquiries ADD COLUMN delivery_fee_mxn INTEGER;
UPDATE inquiries SET delivery_fee_mxn = (SELECT delivery_fee_mxn FROM sales WHERE sales.id = inquiries.sale_id) WHERE fulfilment = 'delivery';
