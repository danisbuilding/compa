-- Plans (Dec 14 2026): one sale page free for a week, then US$20 a year for up to 10 sale pages,
-- sold through Stripe Managed Payments. Each account now chooses which of its sales it is working on.
ALTER TABLE sellers ADD COLUMN current_sale_id TEXT;
ALTER TABLE sellers ADD COLUMN trial_started_at TEXT;      -- set when the first sale goes live
ALTER TABLE sellers ADD COLUMN paid_until TEXT;            -- end of the paid year, from Stripe
ALTER TABLE sellers ADD COLUMN plan_comp INTEGER NOT NULL DEFAULT 0; -- free by hand (DP, tests)
ALTER TABLE sellers ADD COLUMN stripe_customer_id TEXT;    -- Tamero's own Stripe account, not Connect
ALTER TABLE sellers ADD COLUMN stripe_subscription_id TEXT;
ALTER TABLE sellers ADD COLUMN plan_status TEXT;           -- Stripe subscription status
ALTER TABLE sellers ADD COLUMN trial_reminded INTEGER NOT NULL DEFAULT 0; -- 1 = day-5 email sent, 2 = day-7 email sent
CREATE INDEX IF NOT EXISTS sales_seller ON sales (seller_id, created_at);
