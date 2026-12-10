// Gossip for Tamero: the owner's private dashboard at gossip.tamero.app, and the
// collection behind it (the /api/hit beacon, logActivity in the write handlers,
// countRequest on the API). Tables are the gossip_* ones in migrations/0008_gossip.sql.
//
// What is stored: hashed visitor ids, page kinds, short labels (a room, a method,
// pickup/delivery), counts and the app's own random ids. Never names, phones, emails,
// addresses, piece titles, paths, request tokens or IP addresses. Request pages
// (/r/:token) are secret links, so the beacon sends a page kind, never the address.
import { sha256 } from './util.js';

export const GOSSIP_HOST = 'gossip.tamero.app';

// Cloudflare Access app "Gossip danisbuilding + Center" (Zero Trust team polished-night-9763),
// which also covers this hostname. Either value blank = every request refused.
export const ACCESS_TEAM_DOMAIN = 'polished-night-9763.cloudflareaccess.com';
export const ACCESS_AUD = '20c8112fad8f3e0da6799c0f455ffdd1931c94317c8b242b9b2d3cf70278cccf';
export const ALLOWED_EMAILS = ['code@danielstringer.com'];
export const ALLOWED_SERVICE_TOKENS = [];

// Everything before this was DP testing. Older rows stay in the database; move this
// back to show them. Keep danisbuilding-site lib/tamero.js in step.
export const COUNTING_FROM = '2026-12-10T16:00:00.000Z'; // Dec 10, 10 am Mexico City

export const UNCOUNTED_COOKIE = 'compa_uncounted';
const SESSION_COOKIE = 'compa_s';

/* ---- Access token check ------------------------------------------------- */

const b64url = (s) => {
  const pad = s.length % 4 ? '='.repeat(4 - (s.length % 4)) : '';
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + pad);
  return Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
};
const b64urlJson = (s) => JSON.parse(new TextDecoder().decode(b64url(s)));

let certCache = { at: 0, team: '', keys: [] };
async function accessKeys(team, force) {
  if (!force && certCache.team === team && Date.now() - certCache.at < 3600e3) return certCache.keys;
  const res = await fetch(`https://${team}/cdn-cgi/access/certs`);
  if (!res.ok) throw new Error(`certs ${res.status}`);
  const { keys } = await res.json();
  certCache = { at: Date.now(), team, keys: keys || [] };
  return certCache.keys;
}

function tokenFrom(request) {
  const header = request.headers.get('cf-access-jwt-assertion');
  if (header) return header;
  const m = (request.headers.get('cookie') || '').match(/(?:^|;\s*)CF_Authorization=([^;]+)/);
  return m ? m[1] : null;
}

// The signed-in email (or "service:<client id>" for an allowed service token), or null.
// Fails closed on anything unexpected.
export async function verifyAccess(request, env = {}) {
  const team = env.ACCESS_TEAM_DOMAIN || ACCESS_TEAM_DOMAIN;
  const aud = env.ACCESS_AUD || ACCESS_AUD;
  if (!team || !aud) return null;
  const jwt = tokenFrom(request);
  if (!jwt) return null;
  try {
    const [h, p, sig] = jwt.split('.');
    if (!h || !p || !sig) return null;
    const header = b64urlJson(h);
    const claims = b64urlJson(p);
    if (header.alg !== 'RS256') return null;
    if (claims.iss !== `https://${team}`) return null;
    const auds = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    if (!auds.includes(aud)) return null;
    if (!claims.exp || claims.exp * 1000 < Date.now()) return null;
    let jwk = (await accessKeys(team)).find((k) => k.kid === header.kid);
    if (!jwk) jwk = (await accessKeys(team, true)).find((k) => k.kid === header.kid);
    if (!jwk) return null;
    const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64url(sig), new TextEncoder().encode(`${h}.${p}`));
    if (!ok) return null;
    const email = String(claims.email || '').toLowerCase();
    if (email) return ALLOWED_EMAILS.includes(email) ? email : null;
    const service = String(claims.common_name || '');
    const services = env.ALLOWED_SERVICE_TOKENS
      ? String(env.ALLOWED_SERVICE_TOKENS).split(',').map((x) => x.trim()).filter(Boolean)
      : ALLOWED_SERVICE_TOKENS;
    return service && services.includes(service) ? `service:${service}` : null;
  } catch {
    return null;
  }
}

/* ---- collection --------------------------------------------------------- */

const VIEW_KINDS = new Set(['home', 'sale', 'request', 'seller', 'signin', 'legal', 'demo', 'other']);
// Acts the page can report. Everything else is logged by the server's write handlers.
const PAGE_ACTS = new Set(['piece_opened', 'shortlist_added', 'interest_opened', 'link_shared', 'pdf_downloaded']);
const SELLER_ACTS = new Set(['link_shared', 'pdf_downloaded']);
// Server-side acts done by a buyer: skipped for the owner's uncounted browsers. Seller acts
// always count (DP sells on Tamero too, and asked to be counted like any seller).
const BUYER_KINDS = new Set(['inquiry_sent', 'buyer_said_paid', 'buyer_deleted', 'card_paid']);
const NOT_A_PERSON = /bot|crawl|spider|slurp|headless|lighthouse|pingdom|preview|facebookexternalhit|whatsapp|telegram|discord|slack|embedly|quora/i;
const METRICS = { lcp: [100, 300], inp: [8, 200], cls: [0.01, 100] }; // histogram step, max bucket

export const isUncounted = (request) => new RegExp(`(?:^|;\\s*)${UNCOUNTED_COOKIE}=1`).test(request.headers.get('cookie') || '');
const isBot = (request) => NOT_A_PERSON.test(request.headers.get('user-agent') || '');
const label = (v, max = 24) => (v == null ? null : String(v).toLowerCase().replace(/[^a-z0-9_+ -]/g, '').trim().slice(0, max) || null);
const today = () => new Date().toISOString().slice(0, 10);

let salt = null;
async function saltFor(db) {
  if (salt) return salt;
  const fresh = Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) => b.toString(16).padStart(2, '0')).join('');
  await db.prepare("INSERT OR IGNORE INTO gossip_meta (k, v) VALUES ('visitor_salt', ?)").bind(fresh).run();
  salt = (await db.prepare("SELECT v FROM gossip_meta WHERE k = 'visitor_salt'").first()).v;
  return salt;
}
export async function visitorId(db, request) {
  const ip = request.headers.get('cf-connecting-ip') || '';
  const ua = request.headers.get('user-agent') || '';
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${await saltFor(db)}|${ip}|${ua}`)));
  return Array.from(digest.slice(0, 8), (b) => b.toString(16).padStart(2, '0')).join('');
}
function refHost(raw, request) {
  try {
    const h = new URL(String(raw || '')).hostname.toLowerCase().replace(/^www\./, '');
    const own = ['tamero.app', 'tamero.danisbuilding.cc', 'compa.danisbuilding.cc', new URL(request.url).hostname.replace(/^www\./, '')];
    if (!h || own.includes(h) || !/^[a-z0-9.-]{1,60}$/.test(h)) return '';
    if (/(^|\.)whatsapp\.(com|net)$|^wa\.me$/.test(h)) return 'whatsapp';
    return h;
  } catch {
    return '';
  }
}
function countryOf(request) {
  const c = request.cf?.country;
  return typeof c === 'string' && /^[A-Z]{2}$/.test(c) && c !== 'XX' && c !== 'T1' ? c : null;
}
async function sellerFromSession(db, request) {
  const m = (request.headers.get('cookie') || '').match(new RegExp(`(?:^|;\\s*)${SESSION_COOKIE}=([^;]+)`));
  if (!m) return null;
  const row = await db.prepare('SELECT seller_id FROM sessions WHERE token_hash = ? AND expires_at > ?')
    .bind(await sha256(decodeURIComponent(m[1])), new Date().toISOString()).first();
  return row?.seller_id || null;
}

// One beacon. Body: {t:"view", k, r} | {t:"act", k, d} | {t:"vitals", k, lcp, inp, cls}.
export async function recordHit(db, request, body) {
  if (!body || typeof body !== 'object' || isBot(request) || isUncounted(request)) return;
  const at = new Date().toISOString();
  const day = at.slice(0, 10);
  const kind = VIEW_KINDS.has(body.k) ? body.k : 'other';
  if (body.t === 'view') {
    const vid = await visitorId(db, request);
    await db.batch([
      db.prepare('INSERT OR IGNORE INTO gossip_visitor_days (day, vid, kind, country) VALUES (?, ?, ?, ?)').bind(day, vid, kind, countryOf(request)),
      db.prepare('INSERT INTO gossip_page_views (day, kind, ref, n) VALUES (?, ?, ?, 1) ON CONFLICT(day, kind, ref) DO UPDATE SET n = n + 1')
        .bind(day, kind, refHost(body.r, request)),
    ]);
  } else if (body.t === 'act' && PAGE_ACTS.has(body.k)) {
    const vid = await visitorId(db, request);
    const sellerId = SELLER_ACTS.has(body.k) ? await sellerFromSession(db, request) : null;
    if (SELLER_ACTS.has(body.k) && !sellerId) return;
    await db.prepare('INSERT INTO gossip_activity (at, kind, vid, seller_id, detail) VALUES (?, ?, ?, ?, ?)')
      .bind(at, body.k, vid, sellerId, label(body.d)).run();
  } else if (body.t === 'vitals') {
    const stmts = [];
    for (const [metric, [step, max]] of Object.entries(METRICS)) {
      const v = Number(body[metric]);
      if (!Number.isFinite(v) || v < 0) continue;
      const b = Math.min(max, Math.floor(v / step));
      stmts.push(db.prepare('INSERT INTO gossip_vitals (day, kind, metric, b, n) VALUES (?, ?, ?, ?, 1) ON CONFLICT(day, kind, metric, b) DO UPDATE SET n = n + 1')
        .bind(day, kind, metric, b));
    }
    if (stmts.length) await db.batch(stmts);
  }
}

// From a write handler, after the write succeeded. Never throws, never delays the answer.
export function logActivity(c, kind, { sellerId = null, ref = null, detail = null, n = 1 } = {}) {
  const env = c.env;
  if (!env.DB) return;
  const request = c.req.raw;
  if (BUYER_KINDS.has(kind) && (isUncounted(request) || isBot(request))) return;
  const work = (async () => {
    const vid = kind === 'card_paid' ? null : await visitorId(env.DB, request);
    await env.DB.prepare('INSERT INTO gossip_activity (at, kind, vid, seller_id, ref, detail, n) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .bind(new Date().toISOString(), kind, vid, sellerId, ref, label(detail, 40), Math.max(1, Number(n) || 1)).run();
  })().catch((e) => console.error('gossip log', kind, e));
  try {
    c.executionCtx.waitUntil(work);
  } catch {
    return work;
  }
}

// Every API answer: one daily total, and 5xx errors. The beacon itself isn't counted.
export async function countRequest(env, status) {
  if (!env.DB) return;
  await env.DB.prepare('INSERT INTO gossip_api_daily (day, total, errors) VALUES (?, 1, ?) ON CONFLICT(day) DO UPDATE SET total = total + 1, errors = errors + excluded.errors')
    .bind(today(), status >= 500 ? 1 : 0).run();
}

/* ---- figures ------------------------------------------------------------ */

export const RANGES = { '24h': 1, '7d': 7, '30d': 30 };
const share = (a, b) => (b ? a / b : null);

function dayList(fromDay, toDay) {
  const out = [];
  const d = new Date(`${fromDay}T00:00:00Z`);
  const end = new Date(`${toDay}T00:00:00Z`);
  while (d <= end && out.length < 800) {
    out.push(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}

function p75(rows, step) {
  const total = rows.reduce((s, r) => s + r.n, 0);
  if (!total) return null;
  let seen = 0;
  for (const r of [...rows].sort((a, b) => a.b - b.b)) {
    seen += r.n;
    if (seen >= total * 0.75) return (r.b + 1) * step;
  }
  return null;
}
const GOOD = { lcp: 2500, inp: 200, cls: 0.1 };
const POOR = { lcp: 4000, inp: 500, cls: 0.25 };
function speedOf(rows, metric) {
  const [step] = METRICS[metric];
  const mine = rows.filter((r) => r.metric === metric);
  const total = mine.reduce((s, r) => s + r.n, 0);
  if (!total) return null;
  const good = mine.filter((r) => (r.b + 1) * step <= GOOD[metric] + 1e-9).reduce((s, r) => s + r.n, 0);
  const poor = mine.filter((r) => r.b * step >= POOR[metric] - 1e-9).reduce((s, r) => s + r.n, 0);
  return { p75: p75(mine, step), good: good / total, poor: poor / total, n: total };
}

export async function gossipStats(db, rangeKey = '7d', { countingFrom = COUNTING_FROM, now = Date.now() } = {}) {
  const days = RANGES[rangeKey];
  const range = days ? rangeKey : 'all';
  const asked = days ? new Date(now - days * 864e5).toISOString() : '0000';
  const since = asked > countingFrom ? asked : countingFrom;
  const sinceDay = since.slice(0, 10);
  const todayDay = new Date(now).toISOString().slice(0, 10);

  const one = async (sql, ...a) => ((await db.prepare(sql).bind(...a).first()) || {}).n || 0;
  const all = async (sql, ...a) => (await db.prepare(sql).bind(...a).all()).results || [];
  const visitorsOf = (kind) => (kind
    ? one('SELECT COUNT(DISTINCT vid) AS n FROM gossip_visitor_days WHERE day >= ? AND kind = ?', sinceDay, kind)
    : one('SELECT COUNT(DISTINCT vid) AS n FROM gossip_visitor_days WHERE day >= ?', sinceDay));
  const times = (kind) => one('SELECT COUNT(*) AS n FROM gossip_activity WHERE kind = ? AND at >= ?', kind, since);
  const total = (kind) => one('SELECT COALESCE(SUM(n), 0) AS n FROM gossip_activity WHERE kind = ? AND at >= ?', kind, since);
  const who = (kind) => one('SELECT COUNT(DISTINCT vid) AS n FROM gossip_activity WHERE kind = ? AND at >= ?', kind, since);
  const sellersWho = (kind) => one('SELECT COUNT(DISTINCT seller_id) AS n FROM gossip_activity WHERE kind = ? AND at >= ? AND seller_id IS NOT NULL', kind, since);
  const refs = (kinds) => one(`SELECT COUNT(DISTINCT ref) AS n FROM gossip_activity WHERE kind IN (${kinds.map(() => '?').join(',')}) AND at >= ?`, ...kinds, since);

  const [visitors, saleVisitors, homeVisitors, requestVisitors, signinVisitors, views,
         newSellers, listedSellers, piecesListed, piecesSold, sharedSellers, inquirySellers, liveSales,
         openedPiece, shortlisted, interestOpened, inquiries, released, paid, cardPaid, saidPaid, pdfs] = await Promise.all([
    visitorsOf(), visitorsOf('sale'), visitorsOf('home'), visitorsOf('request'), visitorsOf('signin'),
    one('SELECT COALESCE(SUM(n), 0) AS n FROM gossip_page_views WHERE day >= ?', sinceDay),
    times('seller_new'), sellersWho('piece_listed'), times('piece_listed'), total('pieces_sold'),
    sellersWho('link_shared'), sellersWho('inquiry_sent'), times('sale_live'),
    who('piece_opened'), who('shortlist_added'), who('interest_opened'), times('inquiry_sent'),
    refs(['details_released']), refs(['paid_marked', 'card_paid']), refs(['card_paid']), refs(['buyer_said_paid']), times('pdf_downloaded'),
  ]);

  const [byFulfilment, byMethod, rooms, sources, kinds, countries, log, vitals, api, dVisitors, dAct, newIds] = await Promise.all([
    all("SELECT COALESCE(detail, 'pickup') AS k, COUNT(*) AS n FROM gossip_activity WHERE kind = 'inquiry_sent' AND at >= ? GROUP BY k", since),
    all("SELECT COALESCE(detail, '') AS k, COUNT(*) AS n FROM gossip_activity WHERE kind = 'details_released' AND at >= ? GROUP BY k ORDER BY n DESC LIMIT 8", since),
    all("SELECT COALESCE(detail, '') AS k, COUNT(*) AS n FROM gossip_activity WHERE kind = 'piece_listed' AND at >= ? GROUP BY k ORDER BY n DESC LIMIT 8", since),
    all('SELECT ref, SUM(n) AS n FROM gossip_page_views WHERE day >= ? GROUP BY ref ORDER BY n DESC LIMIT 8', sinceDay),
    all('SELECT kind, SUM(n) AS n FROM gossip_page_views WHERE day >= ? GROUP BY kind ORDER BY n DESC', sinceDay),
    all('SELECT country, COUNT(DISTINCT vid) AS n FROM gossip_visitor_days WHERE day >= ? GROUP BY country ORDER BY n DESC, country LIMIT 10', sinceDay),
    all(`SELECT at, kind, detail, n FROM gossip_activity WHERE at >= ? AND kind NOT IN ('piece_opened', 'shortlist_added', 'interest_opened')
         ORDER BY at DESC, id DESC LIMIT 100`, since),
    all('SELECT kind, metric, b, SUM(n) AS n FROM gossip_vitals WHERE day >= ? GROUP BY kind, metric, b', sinceDay),
    db.prepare('SELECT COALESCE(SUM(total), 0) AS total, COALESCE(SUM(errors), 0) AS errors FROM gossip_api_daily WHERE day >= ?').bind(sinceDay).first(),
    all('SELECT day, COUNT(DISTINCT vid) AS n FROM gossip_visitor_days WHERE day >= ? GROUP BY day', sinceDay),
    all(`SELECT substr(at, 1, 10) AS day, kind, COUNT(*) AS n FROM gossip_activity
         WHERE at >= ? AND kind IN ('inquiry_sent', 'piece_listed', 'seller_new') GROUP BY day, kind`, since),
    all("SELECT DISTINCT seller_id FROM gossip_activity WHERE kind = 'seller_new' AND at >= ? AND seller_id IS NOT NULL", since),
  ]);

  // Watch: new sellers in range who never listed a piece; requests released 3+ days ago and still unpaid.
  let signedNoList = 0;
  if (newIds.length) {
    const ids = newIds.map((r) => r.seller_id);
    const listedEver = await all(`SELECT DISTINCT seller_id FROM gossip_activity WHERE kind = 'piece_listed' AND seller_id IN (${ids.map(() => '?').join(',')})`, ...ids);
    signedNoList = ids.length - listedEver.length;
  }
  const releasedUnpaid = await one(
    "SELECT COUNT(*) AS n FROM inquiries WHERE status = 'released' AND buyer_reported_paid_at IS NULL AND confirmed_at < ? AND created_at >= ?",
    new Date(now - 3 * 864e5).toISOString(), countingFrom
  );

  const saleVitals = vitals.filter((r) => r.kind === 'sale');
  const speed = { lcp: speedOf(vitals, 'lcp'), inp: speedOf(vitals, 'inp'), cls: speedOf(vitals, 'cls'), saleLcp: speedOf(saleVitals, 'lcp') };
  const apiTotal = api?.total || 0;

  const series = dayList(sinceDay, todayDay).map((day) => {
    const act = (k) => (dAct.find((r) => r.day === day && r.kind === k) || {}).n || 0;
    return { day, visitors: (dVisitors.find((r) => r.day === day) || {}).n || 0, inquiries: act('inquiry_sent'), listed: act('piece_listed'), sellers: act('seller_new') };
  });
  const fulfil = (k) => (byFulfilment.find((r) => r.k === k) || {}).n || 0;

  return {
    range,
    generated: new Date(now).toISOString(),
    countingFrom,
    since,
    tiles: {
      visitors, saleVisitors, newSellers, piecesListed, inquiries,
      newSellerRate: share(newSellers, visitors),
      perSeller: listedSellers ? piecesListed / listedSellers : null,
      inquiryRate: share(inquiries, saleVisitors),
      listedSellers, piecesSold,
    },
    sellerPath: [
      { step: 'Visitors', n: visitors, key: 'visitors' },
      { step: 'Opened sign-in', n: signinVisitors, key: 'signin' },
      { step: 'New seller', n: newSellers, key: 'newSellers' },
      { step: 'Listed a piece', n: listedSellers, key: 'listed' },
      { step: 'Shared the link', n: sharedSellers, key: 'shared' },
      { step: 'Got an inquiry', n: inquirySellers, key: 'inquiry' },
    ],
    buyerPath: [
      { step: 'Sale-page visitors', n: saleVisitors, key: 'saleVisitors' },
      { step: 'Opened a piece', n: openedPiece, key: 'opened' },
      { step: 'Shortlisted', n: shortlisted, key: 'shortlisted' },
      { step: 'Sent an inquiry', n: inquiries, key: 'inquiries' },
      { step: 'Got details', n: released, key: 'released' },
      { step: 'Paid', n: paid, key: 'paid' },
    ],
    buyers: {
      saleVisitors, shortlisted, interestOpened, inquiries, released, paid, cardPaid, saidPaid,
      pickup: fulfil('pickup'), delivery: fulfil('delivery'), own: fulfil('own'),
      methods: byMethod.map((r) => ({ method: r.k || 'other', n: r.n })),
    },
    sellers: { newSellers, listedSellers, piecesListed, piecesSold, sharedSellers, inquirySellers, liveSales, pdfs, rooms: rooms.map((r) => ({ room: r.k || 'none', n: r.n })) },
    reach: {
      visitors, views, homeVisitors, saleVisitors, requestVisitors, signinVisitors,
      byKind: kinds,
      sources: sources.map((r) => ({ ref: r.ref || 'direct', n: r.n, share: share(r.n, views) })),
      countries: countries.map((r) => ({ country: r.country || null, n: r.n, share: share(r.n, visitors) })),
    },
    watch: {
      signedNoList, signedNoListShare: share(signedNoList, newIds.length),
      noShortlist: Math.max(0, saleVisitors - shortlisted), noShortlistShare: saleVisitors ? Math.max(0, saleVisitors - shortlisted) / saleVisitors : null,
      releasedUnpaid,
      saleLcpPoor: speed.saleLcp ? speed.saleLcp.poor : null,
    },
    speed: { ...speed, api: { total: apiTotal, errors: api?.errors || 0, errorRate: share(api?.errors || 0, apiTotal) } },
    series,
    log,
  };
}

/* ---- the dashboard host ------------------------------------------------- */

const plain = (status, text) => new Response(text, { status, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } });

// Everything on gossip.tamero.app: the page and /stats, only past Access and the token check.
export async function serveGossip(request, env) {
  const url = new URL(request.url);
  const who = await verifyAccess(request, env);
  if (!who) return plain(403, 'Forbidden');
  if (request.method !== 'GET') return plain(405, 'Method not allowed');
  if (url.pathname === '/stats') {
    const r = url.searchParams.get('range');
    const data = await gossipStats(env.DB, RANGES[r] || r === 'all' ? r : '7d');
    return new Response(JSON.stringify(data), { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
  }
  if (url.pathname === '/' || url.pathname === '/index.html') {
    const page = await env.ASSETS.fetch(new Request(new URL('/gossip/', url), { method: 'GET' }));
    const res = new Response(page.body, page);
    res.headers.set('cache-control', 'no-store');
    res.headers.set('x-robots-tag', 'noindex');
    return res;
  }
  if (['/favicon.svg', '/favicon.ico', '/seal.svg'].includes(url.pathname)) return env.ASSETS.fetch(request);
  return plain(404, 'Not found');
}

// The beacon's route: answers at once, records after.
export async function hitRoute(c) {
  let body = null;
  try {
    body = JSON.parse(await c.req.text());
  } catch {
    body = null;
  }
  const work = recordHit(c.env.DB, c.req.raw, body).catch((e) => console.error('gossip hit', e));
  try {
    c.executionCtx.waitUntil(work);
  } catch {
    await work;
  }
  return new Response(null, { status: 204, headers: { 'cache-control': 'no-store' } });
}

