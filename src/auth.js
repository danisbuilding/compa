// Seller sign-in by email link; sessions are random tokens in an HttpOnly cookie.
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import { randomId, sha256, addMinutes, addDays, now, cleanEmail, slugify, LANGS, METHODS, err } from './util.js';
import { sendEmail } from './services.js';
import { loginEmail } from './messages.js';
import { ipHash, signInBlocked } from './limits.js';
import { logActivity } from './gossip.js';

const COOKIE = 'compa_s';

export function authRoutes(app) {
  app.post('/api/auth/request', async (c) => {
    const body = await c.req.json().catch(() => ({}));
    const email = cleanEmail(body.email);
    const lang = LANGS.includes(body.lang) ? body.lang : 'en';
    if (!email) return err(c, 'invalid_email');

    const recent = await c.env.DB.prepare("SELECT count(*) AS n FROM login_tokens WHERE email = ? AND created_at > ?")
      .bind(email, addMinutes(-15)).first();
    if ((recent?.n || 0) >= 5) return err(c, 'too_many', 429);
    const ip = await ipHash(c);
    const blocked = await signInBlocked(c.env, ip);
    if (blocked) return err(c, blocked, 429);

    const token = randomId(32);
    await c.env.DB.prepare('INSERT INTO login_tokens (email, token_hash, expires_at, ip_hash) VALUES (?, ?, ?, ?)')
      .bind(email, await sha256(token), addMinutes(30), ip).run();
    const link = `${c.env.APP_URL}/api/auth/verify?token=${encodeURIComponent(token)}&lang=${lang}`;

    if (c.env.DEV_SHOW_LINKS === 'true') return c.json({ ok: true, devLink: link });
    const mail = loginEmail({ lang, link });
    const sent = await sendEmail(c.env, { to: email, ...mail });
    if (!sent.ok) return err(c, sent.error, 503);
    return c.json({ ok: true });
  });

  app.get('/api/auth/verify', async (c) => {
    const token = c.req.query('token') || '';
    const lang = LANGS.includes(c.req.query('lang')) ? c.req.query('lang') : 'en';
    const hash = await sha256(token);
    const row = await c.env.DB.prepare('SELECT email, expires_at FROM login_tokens WHERE token_hash = ?').bind(hash).first();
    if (!row || row.expires_at < now()) return c.redirect('/seller/login?expired=1');
    await c.env.DB.prepare('DELETE FROM login_tokens WHERE token_hash = ?').bind(hash).run();

    const { id: sellerId, created } = await findOrCreateSeller(c.env, row.email, lang);
    if (created) logActivity(c, 'seller_new', { sellerId });
    const session = randomId(32);
    await c.env.DB.prepare('INSERT INTO sessions (token_hash, seller_id, expires_at) VALUES (?, ?, ?)')
      .bind(await sha256(session), sellerId, addDays(60)).run();
    setCookie(c, COOKIE, session, { httpOnly: true, secure: true, sameSite: 'Lax', path: '/', maxAge: 60 * 86400 });
    return c.redirect('/seller');
  });

  app.post('/api/auth/logout', async (c) => {
    const s = getCookie(c, COOKIE);
    if (s) await c.env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha256(s)).run();
    deleteCookie(c, COOKIE, { path: '/' });
    return c.json({ ok: true });
  });
}

async function findOrCreateSeller(env, email, lang) {
  const existing = await env.DB.prepare('SELECT id FROM sellers WHERE login_email = ?').bind(email).first();
  if (existing) return { id: existing.id, created: false };
  const id = randomId();
  const base = slugify(email.split('@')[0]) || 'venta';
  const slug = `${base}-${randomId(3).toLowerCase().replace(/[^a-z0-9]/g, 'x')}`;
  const stmts = [
    env.DB.prepare('INSERT INTO sellers (id, login_email, contact_email, ui_lang) VALUES (?, ?, ?, ?)').bind(id, email, email, lang),
    env.DB.prepare('INSERT INTO sales (id, seller_id, slug, title_en, title_es, default_lang) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(randomId(), id, slug, 'My sale', 'Mi venta', lang),
    ...METHODS.map((m) => env.DB.prepare('INSERT INTO payment_methods (seller_id, method, enabled) VALUES (?, ?, 0)').bind(id, m)),
  ];
  await env.DB.batch(stmts);
  return { id, created: true };
}

// Middleware: attaches the signed-in seller and their sale, or answers 401.
export async function requireSeller(c, next) {
  const s = getCookie(c, COOKIE);
  if (!s) return err(c, 'signed_out', 401);
  const row = await c.env.DB.prepare(
    'SELECT sellers.* FROM sessions JOIN sellers ON sellers.id = sessions.seller_id WHERE sessions.token_hash = ? AND sessions.expires_at > ?'
  ).bind(await sha256(s), now()).first();
  if (!row) return err(c, 'signed_out', 401);
  // The sale the seller is working on: the one they picked, else their first.
  const sale = (row.current_sale_id && await c.env.DB.prepare('SELECT * FROM sales WHERE id = ? AND seller_id = ?').bind(row.current_sale_id, row.id).first())
    || await c.env.DB.prepare('SELECT * FROM sales WHERE seller_id = ? ORDER BY created_at LIMIT 1').bind(row.id).first();
  c.set('seller', row);
  c.set('sale', sale);
  await next();
}

export async function currentSellerId(c) {
  const s = getCookie(c, COOKIE);
  if (!s) return null;
  const row = await c.env.DB.prepare('SELECT seller_id FROM sessions WHERE token_hash = ? AND expires_at > ?').bind(await sha256(s), now()).first();
  return row?.seller_id || null;
}
