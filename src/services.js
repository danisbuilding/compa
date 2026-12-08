// Outside services: email (Resend), translation (Workers AI), exchange rate (Frankfurter).
import { todayCDMX } from './util.js';

export async function sendEmail(env, { to, subject, text, html }) {
  if (!env.RESEND_API_KEY) return { ok: false, error: 'email_not_configured' };
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: env.MAIL_FROM, to: [to], subject, text, html: html || undefined }),
  });
  if (!res.ok) {
    console.error('resend error', res.status, await res.text());
    return { ok: false, error: 'email_failed' };
  }
  return { ok: true };
}

const LANG_NAMES = { en: 'english', es: 'spanish' };

// Translate short seller text between English and Spanish with free Workers AI.
export async function translate(env, text, from, to) {
  const t = String(text || '').trim();
  if (!t || from === to || !env.AI) return '';
  for (const [src, dst] of [[from, to], [LANG_NAMES[from], LANG_NAMES[to]]]) {
    try {
      const out = await env.AI.run('@cf/meta/m2m100-1.2b', { text: t, source_lang: src, target_lang: dst });
      if (out?.translated_text) return out.translated_text.trim();
    } catch (e) {
      console.error('translate error', src, dst, String(e?.message || e));
    }
  }
  return '';
}

// Display currencies. Prices are stored and paid in MXN; buyers see them in their own
// currency (by country), converted with the day's rate.
export const CURRENCIES = ['USD', 'CAD', 'MXN', 'GBP', 'EUR', 'AUD', 'BRL'];
const FOREIGN = CURRENCIES.filter((c) => c !== 'MXN');

// Units of each currency per 1 MXN for today, cached in D1. Falls back to the latest
// stored rates; returns {} if none are available.
export async function fxRates(env) {
  const date = todayCDMX();
  const rows = (await env.DB.prepare('SELECT currency, per_mxn FROM fx WHERE date = ?').bind(date).all()).results;
  if (rows.length >= FOREIGN.length) return Object.fromEntries(rows.map((r) => [r.currency, r.per_mxn]));
  for (const url of [
    `https://api.frankfurter.dev/v1/latest?base=MXN&symbols=${FOREIGN.join(',')}`,
    `https://api.frankfurter.app/latest?from=MXN&to=${FOREIGN.join(',')}`,
  ]) {
    try {
      const res = await fetch(url, { cf: { cacheTtl: 3600 } });
      if (!res.ok) continue;
      const rates = (await res.json())?.rates;
      if (!rates?.USD) continue;
      const found = FOREIGN.filter((c) => rates[c]);
      await env.DB.batch(found.map((c) => env.DB.prepare('INSERT OR REPLACE INTO fx (date, currency, per_mxn) VALUES (?, ?, ?)').bind(date, c, rates[c])));
      return Object.fromEntries(found.map((c) => [c, rates[c]]));
    } catch {}
  }
  const last = (await env.DB.prepare('SELECT currency, per_mxn FROM fx WHERE date = (SELECT MAX(date) FROM fx)').all()).results;
  return Object.fromEntries(last.map((r) => [r.currency, r.per_mxn]));
}

// MXN → USD rate for the day (Venmo and Zelle amounts). Returns null if unavailable.
export async function mxnUsd(env) {
  return (await fxRates(env)).USD ?? null;
}
