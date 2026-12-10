// Abuse limits that protect the shared Resend quota (free plan: 100 emails a day per team)
// and sellers' inboxes. IPs are stored only as a keyed hash, and deleted with the rows they sit on.
import { addMinutes } from './util.js';

export const LIMITS = {
  signInPerIpHour: 10, // sign-in emails one IP can ask for in an hour
  signInPerDay: 60, // all sign-in emails in 24 hours, leaving room for seller alerts
  requestsPerIpHour: 10, // buyer requests one IP can send in an hour, across all sales
  alertsPerSaleDay: 20, // seller email alerts per sale in 24 hours (requests still save)
  alertsPerDay: 30, // all seller alerts in 24 hours
};

export async function ipHash(c) {
  const ip = c.req.header('cf-connecting-ip') || c.req.header('x-forwarded-for') || 'unknown';
  const salt = c.env.IP_SALT || c.env.PAYMENT_DETAILS_KEY || c.env.APP_URL || 'tamero';
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(salt), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`ip:${ip}`)));
  return [...mac.slice(0, 12)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

const count = async (env, sql, ...args) => (await env.DB.prepare(sql).bind(...args).first())?.n || 0;

// null when a sign-in email may go out, else the error code to answer with.
export async function signInBlocked(env, ip) {
  if ((await count(env, 'SELECT count(*) AS n FROM login_tokens WHERE ip_hash = ? AND created_at > ?', ip, addMinutes(-60))) >= LIMITS.signInPerIpHour) return 'too_many';
  if ((await count(env, 'SELECT count(*) AS n FROM login_tokens WHERE created_at > ?', addMinutes(-1440))) >= LIMITS.signInPerDay) return 'busy';
  return null;
}

export async function requestBlocked(env, ip) {
  return (await count(env, 'SELECT count(*) AS n FROM inquiries WHERE ip_hash = ? AND created_at > ?', ip, addMinutes(-60))) >= LIMITS.requestsPerIpHour;
}

// Whether a new request may also email the seller (the request itself is saved either way).
export async function alertAllowed(env, saleId) {
  const day = addMinutes(-1440);
  if ((await count(env, 'SELECT count(*) AS n FROM inquiries WHERE sale_id = ? AND created_at > ?', saleId, day)) > LIMITS.alertsPerSaleDay) return false;
  return (await count(env, 'SELECT count(*) AS n FROM inquiries WHERE created_at > ?', day)) <= LIMITS.alertsPerDay;
}
