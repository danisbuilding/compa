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

// MXN → USD rate for the day, cached in D1. Returns null if unavailable.
export async function mxnUsd(env) {
  const date = todayCDMX();
  const row = await env.DB.prepare('SELECT mxn_usd FROM fx_rates WHERE date = ?').bind(date).first();
  if (row) return row.mxn_usd;
  for (const url of [
    'https://api.frankfurter.dev/v1/latest?base=MXN&symbols=USD',
    'https://api.frankfurter.app/latest?from=MXN&to=USD',
  ]) {
    try {
      const res = await fetch(url, { cf: { cacheTtl: 3600 } });
      if (!res.ok) continue;
      const data = await res.json();
      const rate = data?.rates?.USD;
      if (rate) {
        await env.DB.prepare('INSERT OR REPLACE INTO fx_rates (date, mxn_usd) VALUES (?, ?)').bind(date, rate).run();
        return rate;
      }
    } catch {}
  }
  const last = await env.DB.prepare('SELECT mxn_usd FROM fx_rates ORDER BY date DESC LIMIT 1').first();
  return last?.mxn_usd ?? null;
}
