// Tamero's own plan (Dec 14 2026): one sale page free for a week, then US$20 a year for up to
// 10 sale pages. Sold through Stripe Checkout with Managed Payments, so Stripe (via Link) is the
// merchant of record and handles IVA and other sales taxes. This uses Tamero's own Stripe
// account directly, not Connect.
//
// Nothing is enforced until BILLING_ENABLED is "on": until then every account counts as active.
// Secrets/vars (DP pastes): STRIPE_CONNECT_SECRET_KEY (Tamero live key, already set),
// STRIPE_PLAN_PRICE_ID (the yearly price), BILLING_WEBHOOK_SECRET (the account's own webhook).

import { stripe } from './stripe.js';
import { now, err } from './util.js';
import { requireSeller } from './auth.js';
import { sendEmail } from './services.js';

export const MAX_SALES = 10;
export const TRIAL_DAYS = 7;
const DAY = 86400000;
// Managed Payments needs API version 2025-03-31.basil or later.
const API_VERSION = '2025-03-31.basil';

export const billingOn = (env) => env.BILLING_ENABLED === 'on';

// Where an account stands. `active` decides whether buyers can see and ask on its sales.
export function planState(env, s) {
  const t = Date.now();
  const paidUntil = s.paid_until ? Date.parse(s.paid_until) : 0;
  const trialEnds = s.trial_started_at ? Date.parse(s.trial_started_at) + TRIAL_DAYS * DAY : null;
  let state;
  if (s.plan_comp) state = 'comp';
  else if (paidUntil > t) state = 'paid';
  else if (!s.trial_started_at) state = 'not_started';
  else if (trialEnds > t) state = 'trial';
  else state = s.paid_until ? 'lapsed' : 'trial_ended';
  const active = !billingOn(env) || ['comp', 'paid', 'not_started', 'trial'].includes(state);
  return {
    state,
    active,
    billing: billingOn(env),
    trialEnds: trialEnds ? new Date(trialEnds).toISOString() : null,
    paidUntil: s.paid_until || null,
    renews: s.plan_status === 'active' || s.plan_status === 'trialing',
    maxSales: MAX_SALES,
  };
}

// The trial clock starts the first time one of the account's sales goes live.
export async function startTrialIfNeeded(env, seller) {
  if (seller.trial_started_at) return;
  await env.DB.prepare('UPDATE sellers SET trial_started_at = ? WHERE id = ? AND trial_started_at IS NULL').bind(now(), seller.id).run();
}

async function verify(env, payload, header) {
  const secret = env.BILLING_WEBHOOK_SECRET;
  if (!secret || !header) return false;
  const parts = Object.fromEntries(header.split(',').map((p) => p.split('=')));
  const t = parts.t;
  const sigs = header.split(',').filter((p) => p.startsWith('v1=')).map((p) => p.slice(3));
  if (!t || !sigs.length || Math.abs(Date.now() / 1000 - Number(t)) > 600) return false;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${t}.${payload}`));
  const hex = [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, '0')).join('');
  return sigs.includes(hex);
}

const iso = (sec) => (sec ? new Date(sec * 1000).toISOString().replace(/\.\d+Z$/, 'Z') : null);

// Copy a Stripe subscription onto the account it belongs to.
async function applySubscription(env, sub, sellerId) {
  const id = sellerId || sub.metadata?.tamero_seller_id;
  if (!id) return;
  // Basil API versions keep the period end on each item; older ones on the subscription.
  const end = sub.items?.data?.[0]?.current_period_end || sub.current_period_end;
  const keep = ['active', 'trialing', 'past_due'].includes(sub.status);
  await env.DB.prepare('UPDATE sellers SET stripe_customer_id = ?, stripe_subscription_id = ?, plan_status = ?, paid_until = ? WHERE id = ?')
    .bind(sub.customer, sub.id, sub.status, keep ? iso(end) : now(), id).run();
}

export function billingRoutes(app) {
  app.use('/api/billing/checkout', requireSeller);
  app.use('/api/billing/portal', requireSeller);

  // Start (or restart) the yearly plan.
  app.post('/api/billing/checkout', async (c) => {
    if (!c.env.STRIPE_PLAN_PRICE_ID) return err(c, 'billing_not_ready', 503);
    const s = c.get('seller');
    const lang = s.ui_lang === 'en' ? 'en' : 'es';
    try {
      const session = await stripe(c.env, 'POST', '/checkout/sessions', {
        mode: 'subscription',
        line_items: [{ price: c.env.STRIPE_PLAN_PRICE_ID, quantity: 1 }],
        managed_payments: { enabled: true },
        customer: s.stripe_customer_id || undefined,
        customer_email: s.stripe_customer_id ? undefined : s.login_email,
        client_reference_id: s.id,
        locale: lang,
        subscription_data: { metadata: { tamero_seller_id: s.id } },
        metadata: { tamero_seller_id: s.id },
        success_url: `${c.env.APP_URL}/seller?tab=settings&plan=paid`,
        cancel_url: `${c.env.APP_URL}/seller?tab=settings&plan=cancelled`,
      }, undefined, API_VERSION);
      return c.json({ url: session.url });
    } catch (e) {
      return err(c, 'billing_error', 502);
    }
  });

  // Manage the plan (card, cancel, receipts) on Stripe's customer page.
  app.post('/api/billing/portal', async (c) => {
    const s = c.get('seller');
    if (!s.stripe_customer_id) return err(c, 'no_plan', 400);
    try {
      const p = await stripe(c.env, 'POST', '/billing_portal/sessions', { customer: s.stripe_customer_id, return_url: `${c.env.APP_URL}/seller?tab=settings` });
      return c.json({ url: p.url });
    } catch (e) {
      return err(c, 'billing_error', 502);
    }
  });

  // Events from Tamero's own Stripe account (not the Connect destination).
  app.post('/api/billing/webhook', async (c) => {
    const payload = await c.req.text();
    if (!(await verify(c.env, payload, c.req.header('stripe-signature')))) return err(c, 'bad_signature', 400);
    const event = JSON.parse(payload);
    const o = event.data?.object || {};
    try {
      if (event.type === 'checkout.session.completed' && o.mode === 'subscription' && o.subscription) {
        const sub = await stripe(c.env, 'GET', `/subscriptions/${o.subscription}`, undefined, undefined, API_VERSION);
        await applySubscription(c.env, sub, o.client_reference_id || o.metadata?.tamero_seller_id);
      } else if (event.type.startsWith('customer.subscription.')) {
        await applySubscription(c.env, o, null);
      } else if (event.type === 'invoice.paid' && (o.subscription || o.parent?.subscription_details?.subscription)) {
        const sub = await stripe(c.env, 'GET', `/subscriptions/${o.subscription || o.parent.subscription_details.subscription}`, undefined, undefined, API_VERSION);
        await applySubscription(c.env, sub, null);
      }
    } catch (e) {
      console.error('billing webhook', event.type, e.message);
      return err(c, 'billing_error', 500); // Stripe retries
    }
    return c.json({ ok: true });
  });
}

// Daily: remind sellers on day 5 and day 7 of the free week (only once billing is on).
export async function trialReminders(env) {
  if (!billingOn(env)) return;
  const rows = (await env.DB.prepare(
    "SELECT * FROM sellers WHERE plan_comp = 0 AND trial_started_at IS NOT NULL AND (paid_until IS NULL OR paid_until < ?) AND trial_reminded < 2"
  ).bind(now()).all()).results;
  for (const s of rows) {
    const day = (Date.now() - Date.parse(s.trial_started_at)) / DAY;
    const step = day >= TRIAL_DAYS ? 2 : day >= 5 ? 1 : 0;
    if (step <= s.trial_reminded) continue;
    const es = s.ui_lang !== 'en';
    const link = `${env.APP_URL}/seller?tab=settings`;
    const subject = step === 2
      ? (es ? 'Tu semana gratis en Tamero terminó' : 'Your free week on Tamero has ended')
      : (es ? 'Te quedan 2 días de tu semana gratis' : 'Two days left in your free week');
    const body = step === 2
      ? (es ? 'Tu venta está en pausa: los compradores no pueden pedir piezas. Sigue vendiendo con el plan anual de US$20 (hasta 10 páginas de venta):' : 'Your sale is paused, so buyers can’t ask for pieces. Keep selling with the US$20 yearly plan (up to 10 sale pages):')
      : (es ? 'Para que tu venta siga abierta, activa el plan anual de US$20 (hasta 10 páginas de venta):' : 'To keep your sale open, start the US$20 yearly plan (up to 10 sale pages):');
    await sendEmail(env, { to: s.login_email, subject, text: `${body}\n\n${link}` }).catch(() => {});
    await env.DB.prepare('UPDATE sellers SET trial_reminded = ? WHERE id = ?').bind(step, s.id).run();
  }
}
