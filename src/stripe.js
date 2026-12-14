// Stripe Connect, same pattern as Vivibra: each seller has their own Stripe account,
// created and onboarded through Tamero; card payments are direct charges on it.

const API = 'https://api.stripe.com/v1';
export const STRIPE_COUNTRIES = ['MX', 'US'];

function form(obj, prefix = '', out = new URLSearchParams()) {
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (typeof v === 'object' && !Array.isArray(v)) form(v, key, out);
    else if (Array.isArray(v)) v.forEach((item, i) => (typeof item === 'object' ? form(item, `${key}[${i}]`, out) : out.append(`${key}[${i}]`, item)));
    else out.append(key, String(v));
  }
  return out;
}

export async function stripe(env, method, path, body, account, version) {
  const key = env.STRIPE_CONNECT_SECRET_KEY;
  if (!key) throw Object.assign(new Error('stripe_not_configured'), { code: 'stripe_not_configured' });
  const headers = { Authorization: `Bearer ${key}` };
  if (account) headers['Stripe-Account'] = account;
  if (version) headers['Stripe-Version'] = version;
  if (body) headers['Content-Type'] = 'application/x-www-form-urlencoded';
  const res = await fetch(API + path, { method, headers, body: body ? form(body) : undefined });
  const data = await res.json();
  if (!res.ok) {
    console.error('stripe error', path, data?.error?.code, data?.error?.message);
    throw Object.assign(new Error(data?.error?.message || 'stripe_error'), { code: 'stripe_error', stripe: data?.error });
  }
  return data;
}

export function createAccount(env, { country, email, sellerId }) {
  return stripe(env, 'POST', '/accounts', {
    country,
    email: email || undefined,
    controller: {
      stripe_dashboard: { type: 'full' },
      fees: { payer: 'account' },
      losses: { payments: 'stripe' },
      requirement_collection: 'stripe',
    },
    metadata: { compa_seller_id: sellerId },
  });
}

export function onboardingLink(env, account) {
  return stripe(env, 'POST', '/account_links', {
    account,
    type: 'account_onboarding',
    refresh_url: `${env.APP_URL}/seller?tab=settings&stripe=refresh`,
    return_url: `${env.APP_URL}/seller?tab=settings&stripe=return`,
  });
}

export const getAccount = (env, account) => stripe(env, 'GET', `/accounts/${account}`);

export function createCheckout(env, { account, items, deliveryFee, lang, token, inquiryId }) {
  const line_items = items.map((i) => ({
    quantity: 1,
    price_data: {
      currency: 'mxn',
      unit_amount: Math.round(i.price_mxn * 100),
      product_data: { name: (lang === 'es' ? i.title_es || i.title_en : i.title_en || i.title_es) || 'Tamero' },
    },
  }));
  if (deliveryFee > 0) {
    line_items.push({
      quantity: 1,
      price_data: { currency: 'mxn', unit_amount: Math.round(deliveryFee * 100), product_data: { name: lang === 'es' ? 'Envío' : 'Delivery' } },
    });
  }
  return stripe(
    env,
    'POST',
    '/checkout/sessions',
    {
      mode: 'payment',
      locale: lang === 'es' ? 'es' : 'en',
      line_items,
      success_url: `${env.APP_URL}/r/${token}?paid=1`,
      cancel_url: `${env.APP_URL}/r/${token}`,
      expires_at: Math.floor(Date.now() / 1000) + 31 * 60,
      metadata: { compa_inquiry_id: inquiryId },
      payment_intent_data: { metadata: { compa_inquiry_id: inquiryId } },
    },
    account
  );
}

export const expireCheckout = (env, account, sessionId) =>
  stripe(env, 'POST', `/checkout/sessions/${sessionId}/expire`, {}, account).catch(() => null);

// Verify a Stripe webhook signature (v1 HMAC-SHA256 over "t.payload").
export async function verifyWebhook(env, payload, header) {
  const secret = env.STRIPE_CONNECT_WEBHOOK_SECRET;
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
