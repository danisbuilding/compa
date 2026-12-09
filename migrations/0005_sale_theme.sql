-- Store color theme chosen by the seller (Dec 9 2026). Applies to the buyer-facing sale and request pages and the PDF catalog.
ALTER TABLE sales ADD COLUMN theme TEXT NOT NULL DEFAULT 'sand';
