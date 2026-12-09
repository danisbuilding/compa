// Small shared helpers for the Worker.

export const METHODS = ['card', 'spei', 'debit_card', 'cash', 'venmo', 'zelle', 'paypal', 'wise'];
export const USD_METHODS = ['venmo', 'zelle'];
export const PARTS = ['morning', 'afternoon', 'evening'];
export const LANGS = ['en', 'es'];

export const now = () => new Date().toISOString().replace(/\.\d+Z$/, 'Z');
export const addMinutes = (m) => new Date(Date.now() + m * 60000).toISOString().replace(/\.\d+Z$/, 'Z');
export const addDays = (d) => addMinutes(d * 1440);

function b64url(bytes) {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function randomId(bytes = 12) {
  return b64url(crypto.getRandomValues(new Uint8Array(bytes)));
}

export async function sha256(text) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export const digits = (p) => String(p || '').replace(/\D/g, '');

// Mexican 10-digit numbers get +52; anything with a country code is kept.
export function normalizePhone(p) {
  const d = digits(p);
  if (!d) return null;
  if (d.length === 10) return '52' + d;
  return d.length >= 8 && d.length <= 15 ? d : null;
}

export const isEmail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(e || '').trim());
export const cleanEmail = (e) => (isEmail(e) ? String(e).trim().toLowerCase() : null);

export const waLink = (phone, text) => `https://wa.me/${digits(phone)}?text=${encodeURIComponent(text)}`;
export const mailLink = (email, subject, body) =>
  `mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;

export const fmtMXN = (n) => '$' + Math.round(Number(n) || 0).toLocaleString('en-US');

export function slugify(s) {
  return String(s || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
}

export const str = (v, max = 500) => (v == null ? '' : String(v).trim().slice(0, max));
export const int = (v, min = 0, max = 100000000) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : min;
};

export function json(c, data, status = 200) {
  return c.json(data, status);
}

export const err = (c, code, status = 400) => c.json({ error: code }, status);

export function parseJSON(s, fallback) {
  try {
    return s ? JSON.parse(s) : fallback;
  } catch {
    return fallback;
  }
}

// Today in Mexico City (seller availability dates are local dates).
export function todayCDMX() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City' }).format(new Date());
}

// Display currency for a visitor's country (Cloudflare's request.cf.country).
const EURO = ['AT','BE','HR','CY','EE','FI','FR','DE','GR','IE','IT','LV','LT','LU','MT','NL','PT','SK','SI','ES','AD','MC','SM','VA','ME','XK'];
export function currencyFor(country) {
  const c = String(country || '').toUpperCase();
  if (c === 'MX') return 'MXN';
  if (c === 'CA') return 'CAD';
  if (c === 'GB') return 'GBP';
  if (c === 'AU') return 'AUD';
  if (c === 'BR') return 'BRL';
  if (EURO.includes(c)) return 'EUR';
  return 'USD';
}

// 'pickup' | 'delivery' (seller delivers) | 'own' (buyer arranges delivery; their driver collects at a pickup time).
export function fulfilmentOf(inq) {
  return inq.own_delivery ? 'own' : inq.fulfilment;
}

// Store color themes; tokens live in web/src/styles.css ([data-theme=…]).
export const THEMES = ['sand', 'autumn', 'twilight', 'tulum', 'nordic', 'plum', 'rosewood'];

// Currencies a seller can price a piece in. All are listed in the editor (MXN, USD, EUR first);
// only those in PRICE_CURRENCIES_ON can be picked. Turning one on also needs every place that
// adds up or charges prices (requests, Stripe Checkout, totals, PDF) to convert from it.
export const PRICE_CURRENCIES = ['MXN', 'USD', 'EUR', 'CAD', 'GBP', 'AUD', 'BRL'];
export const PRICE_CURRENCIES_ON = ['MXN'];
