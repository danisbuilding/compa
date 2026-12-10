// Tests for Gossip for Tamero: the beacon, activity logging, the figures and the gate.
//   node --test tests/        (Node 22+, no installs beyond the app's own)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';
import worker from '../src/worker.js';
import { recordHit, gossipStats, verifyAccess, logActivity, GOSSIP_HOST, COUNTING_FROM } from '../src/gossip.js';
import { kindOf } from '../web/src/gossip.js';

const MIGRATIONS = readdirSync(new URL('../migrations/', import.meta.url)).filter((f) => f.endsWith('.sql')).sort()
  .map((f) => readFileSync(new URL(`../migrations/${f}`, import.meta.url), 'utf8'));

function fakeD1() {
  const db = new DatabaseSync(':memory:');
  for (const m of MIGRATIONS) db.exec(m);
  const wrap = (sql, args = []) => ({
    bind: (...a) => wrap(sql, a),
    first: async () => db.prepare(sql).get(...args) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    run: async () => { const r = db.prepare(sql).run(...args); return { success: true, meta: { changes: Number(r.changes) } }; },
  });
  return { raw: db, prepare: (sql) => wrap(sql), batch: async (stmts) => { const out = []; for (const s of stmts) out.push(await s.run()); return out; } };
}
const n = async (db, sql, ...a) => (await db.prepare(sql).bind(...a).first()).n;
const AFTER = Date.parse(COUNTING_FROM) + 3600e3;

let ipN = 0;
function req(url, { method = 'POST', body, ip = `10.2.0.${++ipN}`, headers = {} } = {}) {
  return new Request(url, {
    method,
    headers: { 'cf-connecting-ip': ip, 'user-agent': 'Mozilla/5.0 (iPhone) Safari', ...headers },
    body: body == null ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  });
}
function ctx() {
  const pending = [];
  return { pending, waitUntil: (p) => pending.push(p), passThroughOnException() {}, settle: () => Promise.all(pending) };
}
const assets = { fetch: async (r) => new Response(`asset ${new URL(r.url).pathname}`, { status: 200, headers: { 'content-type': 'text/html' } }) };

test('beacon: a view is one visitor-day and one page view, with no path stored', async () => {
  const DB = fakeD1();
  const c = ctx();
  const res = await worker.fetch(req('https://tamero.app/api/hit', { body: { t: 'view', k: 'request', r: 'https://wa.me/x' }, ip: '1.1.1.1' }), { DB, ASSETS: assets }, c);
  assert.equal(res.status, 204);
  await c.settle();
  assert.equal(await n(DB, 'SELECT COUNT(*) AS n FROM gossip_visitor_days'), 1);
  const pv = await DB.prepare('SELECT kind, ref, n FROM gossip_page_views').first();
  assert.deepEqual({ ...pv }, { kind: 'request', ref: 'whatsapp', n: 1 });
  const dump = JSON.stringify(DB.raw.prepare('SELECT * FROM gossip_visitor_days').all());
  assert.ok(!dump.includes('1.1.1.1'));
});

test('beacon: same person twice in a day counts once; bots and uncounted browsers count zero', async () => {
  const DB = fakeD1();
  await recordHit(DB, req('https://tamero.app/api/hit', { ip: '2.2.2.2' }), { t: 'view', k: 'sale' });
  await recordHit(DB, req('https://tamero.app/api/hit', { ip: '2.2.2.2' }), { t: 'view', k: 'sale' });
  await recordHit(DB, req('https://tamero.app/api/hit', { headers: { 'user-agent': 'WhatsApp/2.23' } }), { t: 'view', k: 'sale' });
  await recordHit(DB, req('https://tamero.app/api/hit', { headers: { cookie: 'compa_uncounted=1' } }), { t: 'view', k: 'sale' });
  assert.equal(await n(DB, 'SELECT COUNT(*) AS n FROM gossip_visitor_days'), 1);
  assert.equal(await n(DB, 'SELECT SUM(n) AS n FROM gossip_page_views'), 2);
});

test('beacon: unknown kinds become other; unknown acts are dropped; seller acts need a session', async () => {
  const DB = fakeD1();
  await recordHit(DB, req('https://tamero.app/api/hit'), { t: 'view', k: '/r/secret-token' });
  await recordHit(DB, req('https://tamero.app/api/hit'), { t: 'act', k: 'drop_table' });
  await recordHit(DB, req('https://tamero.app/api/hit'), { t: 'act', k: 'link_shared', d: 'copy' });
  await recordHit(DB, req('https://tamero.app/api/hit'), { t: 'act', k: 'shortlist_added' });
  assert.equal((await DB.prepare('SELECT kind FROM gossip_page_views').first()).kind, 'other');
  const acts = DB.raw.prepare('SELECT kind FROM gossip_activity').all().map((r) => r.kind);
  assert.deepEqual(acts, ['shortlist_added']);
});

test('beacon: vitals land in histograms per page kind', async () => {
  const DB = fakeD1();
  await recordHit(DB, req('https://tamero.app/api/hit'), { t: 'vitals', k: 'sale', lcp: 1850, inp: 96, cls: 0.03 });
  const rows = DB.raw.prepare('SELECT kind, metric, b FROM gossip_vitals ORDER BY metric').all().map((r) => ({ ...r }));
  assert.deepEqual(rows, [{ kind: 'sale', metric: 'cls', b: 3 }, { kind: 'sale', metric: 'inp', b: 12 }, { kind: 'sale', metric: 'lcp', b: 18 }]);
});

test('logActivity: buyer acts skip the owner’s browser, seller acts always count', async () => {
  const DB = fakeD1();
  const mk = (cookie) => {
    const c = ctx();
    return { env: { DB }, req: { raw: req('https://tamero.app/api/x', { headers: cookie ? { cookie } : {} }) }, executionCtx: c, c };
  };
  const a = mk('compa_uncounted=1'); logActivity(a, 'inquiry_sent', { sellerId: 's1', ref: 'i1', detail: 'pickup', n: 2 }); await a.c.settle();
  const b = mk('compa_uncounted=1'); logActivity(b, 'piece_listed', { sellerId: 's1', ref: 'p1', detail: 'Living room' }); await b.c.settle();
  const rows = DB.raw.prepare('SELECT kind, detail FROM gossip_activity').all().map((r) => ({ ...r }));
  assert.deepEqual(rows, [{ kind: 'piece_listed', detail: 'living room' }]);
});

test('figures: tiles, paths and watch rows from a small day of use', async () => {
  const DB = fakeD1();
  const at = new Date(AFTER).toISOString();
  const day = at.slice(0, 10);
  const ins = (kind, vid, seller, ref, detail = null, k = 1) => DB.raw.prepare('INSERT INTO gossip_activity (at, kind, vid, seller_id, ref, detail, n) VALUES (?, ?, ?, ?, ?, ?, ?)').run(at, kind, vid, seller, ref, detail, k);
  for (const [vid, kind] of [['v1', 'home'], ['v2', 'sale'], ['v3', 'sale'], ['v4', 'sale'], ['v1', 'signin']]) {
    DB.raw.prepare('INSERT INTO gossip_visitor_days (day, vid, kind, country) VALUES (?, ?, ?, ?)').run(day, vid, kind, 'MX');
  }
  DB.raw.prepare("INSERT INTO gossip_page_views (day, kind, ref, n) VALUES (?, 'sale', 'whatsapp', 6)").run(day);
  ins('seller_new', 'v1', 's1', null); ins('seller_new', 'v5', 's2', null);
  ins('piece_listed', 'v1', 's1', 'p1', 'living room'); ins('piece_listed', 'v1', 's1', 'p2', 'kitchen');
  ins('link_shared', 'v1', 's1', null, 'whatsapp');
  ins('piece_opened', 'v2', null, null); ins('shortlist_added', 'v2', null, null); ins('shortlist_added', 'v3', null, null);
  ins('inquiry_sent', 'v2', 's1', 'i1', 'pickup', 2);
  ins('details_released', 'v1', 's1', 'i1', 'spei+cash');
  ins('paid_marked', 'v1', 's1', 'i1'); ins('pieces_sold', 'v1', 's1', 'i1', 'request', 2);
  // Before the counting date: hidden.
  DB.raw.prepare("INSERT INTO gossip_activity (at, kind, seller_id) VALUES ('2026-12-01T00:00:00.000Z', 'seller_new', 'old')").run();

  const d = await gossipStats(DB, '7d', { now: AFTER + 60e3 });
  assert.equal(d.tiles.visitors, 4);
  assert.equal(d.tiles.saleVisitors, 3);
  assert.equal(d.tiles.newSellers, 2);
  assert.equal(d.tiles.piecesListed, 2);
  assert.equal(d.tiles.piecesSold, 2);
  assert.equal(d.tiles.inquiries, 1);
  assert.equal(d.tiles.inquiryRate, 1 / 3);
  assert.deepEqual(d.sellerPath.map((s) => s.n), [4, 1, 2, 1, 1, 1]);
  assert.deepEqual(d.buyerPath.map((s) => s.n), [3, 1, 2, 1, 1, 1]);
  assert.equal(d.buyers.pickup, 1);
  assert.equal(d.watch.signedNoList, 1);
  assert.equal(d.watch.signedNoListShare, 0.5);
  assert.equal(d.reach.sources[0].ref, 'whatsapp');
  assert.ok(d.log.every((r) => !['piece_opened', 'shortlist_added'].includes(r.kind)));
  assert.equal(d.series.at(-1).visitors, 4);
});

test('gate: the dashboard host refuses anyone without a valid Access token', async () => {
  const DB = fakeD1();
  for (const path of ['/', '/stats?range=7d', '/gossip/']) {
    const res = await worker.fetch(req(`https://${GOSSIP_HOST}${path}`, { method: 'GET' }), { DB, ASSETS: assets }, ctx());
    assert.equal(res.status, 403, path);
  }
  const forged = 'eyJhbGciOiJub25lIn0.eyJlbWFpbCI6ImNvZGVAZGFuaWVsc3RyaW5nZXIuY29tIn0.x';
  const res = await worker.fetch(req(`https://${GOSSIP_HOST}/stats`, { method: 'GET', headers: { 'cf-access-jwt-assertion': forged } }), { DB, ASSETS: assets }, ctx());
  assert.equal(res.status, 403);
  assert.equal(await verifyAccess(req('https://x/', { headers: { cookie: 'CF_Authorization=abc.def.ghi' } })), null);
});

test('gate: the page file is hidden on the app’s own addresses', async () => {
  for (const path of ['/gossip', '/gossip/', '/gossip/index.html']) {
    const res = await worker.fetch(req(`https://tamero.app${path}`, { method: 'GET' }), { DB: fakeD1(), ASSETS: assets }, ctx());
    assert.equal(res.status, 404, path);
  }
  const home = await worker.fetch(req('https://tamero.app/', { method: 'GET' }), { DB: fakeD1(), ASSETS: assets }, ctx());
  assert.equal(home.status, 200);
});

test('requests are counted, the beacon is not', async () => {
  const DB = fakeD1();
  const c = ctx();
  await worker.fetch(req('https://tamero.app/api/nope', { method: 'GET' }), { DB, ASSETS: assets }, c);
  await worker.fetch(req('https://tamero.app/api/hit', { body: { t: 'view', k: 'home' } }), { DB, ASSETS: assets }, c);
  await c.settle();
  assert.equal(await n(DB, 'SELECT SUM(total) AS n FROM gossip_api_daily'), 1);
});

test('page kinds: request links are only ever "request"', () => {
  assert.equal(kindOf('/r/AbC_123'), 'request');
  assert.equal(kindOf('/s/ana-moving'), 'sale');
  assert.equal(kindOf('/s/demo'), 'demo');
  assert.equal(kindOf('/seller/login'), 'signin');
  assert.equal(kindOf('/seller/pieces'), 'seller');
  assert.equal(kindOf('/'), 'home');
  assert.equal(kindOf('/privacidad'), 'legal');
});
