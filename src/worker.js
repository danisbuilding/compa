// Tamero Worker (formerly Compa): API under /api/*, photos under /p/*, link previews for /s/*;
// everything else is the Vite-built app in ./dist. Build order and rules live in SPEC.md.
import { Hono } from 'hono';
import { authRoutes } from './auth.js';
import { sellerRoutes } from './seller.js';
import { publicRoutes, salePreview } from './public.js';
import { demoRoutes } from './demo.js';
import { fmtMXN } from './util.js';
import { purgeOldData } from './retention.js';
import { billingRoutes, trialReminders } from './billing.js';
import { GOSSIP_HOST, serveGossip, hitRoute, countRequest } from './gossip.js';

const app = new Hono();

// Gossip: the page beacon, and a daily count of API answers and 5xx errors.
app.post('/api/hit', hitRoute);
app.use('/api/*', async (c, next) => {
  await next();
  if (c.req.path === '/api/hit') return;
  const work = countRequest(c.env, c.res.status).catch(() => {});
  try { c.executionCtx.waitUntil(work); } catch { /* tests */ }
});

app.get('/api/health', async (c) => {
  const checks = { worker: true, db: false, photos: false };
  try {
    const row = await c.env.DB.prepare("SELECT count(*) AS n FROM sqlite_master WHERE type = 'table'").first();
    checks.db = true;
    checks.tables = row?.n ?? 0;
  } catch (e) {
    checks.dbError = String(e?.message || e);
  }
  try {
    await c.env.PHOTOS.list({ limit: 1 });
    checks.photos = true;
  } catch (e) {
    checks.photosError = String(e?.message || e);
  }
  checks.email = !!c.env.RESEND_API_KEY;
  checks.stripe = !!c.env.STRIPE_CONNECT_SECRET_KEY;
  checks.stripeWebhook = !!c.env.STRIPE_CONNECT_WEBHOOK_SECRET;
  return c.json({ ok: checks.db && checks.photos, ...checks });
});

authRoutes(app);
sellerRoutes(app);
billingRoutes(app);
demoRoutes(app); // before publicRoutes so /api/s/demo and /api/r/demo match first
publicRoutes(app);

app.all('/api/*', (c) => c.json({ error: 'not_found' }, 404));
app.onError((e, c) => {
  console.error('api error', c.req.path, e?.stack || e);
  return c.json({ error: 'server_error' }, 500);
});

async function servePhoto(env, key) {
  const obj = await env.PHOTOS.get(key);
  if (!obj) return new Response('Not found', { status: 404 });
  const headers = new Headers();
  obj.writeHttpMetadata(headers);
  headers.set('etag', obj.httpEtag);
  headers.set('cache-control', 'public, max-age=31536000, immutable');
  return new Response(obj.body, { headers });
}

const esc = (s) => String(s || '').replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);

// Sale pages get Open Graph tags so WhatsApp shows a photo, title and price range.
async function serveSale(request, env, slug) {
  const url = new URL(request.url);
  const page = await env.ASSETS.fetch(new Request(new URL('/', url), request));
  let data = null;
  try {
    data = await salePreview(env, slug);
  } catch (e) {
    console.error('og error', e);
  }
  if (!data) return page;
  const lang = data.sale.default_lang;
  const title = (lang === 'es' ? data.sale.title_es : data.sale.title_en) || 'Tamero';
  const prices = data.items.map((i) => i.price_mxn);
  const lo = Math.min(...prices), hi = Math.max(...prices);
  const range = prices.length ? (lo === hi ? `${fmtMXN(lo)} MXN` : `${fmtMXN(lo)}–${fmtMXN(hi)} MXN`) : '';
  const n = data.items.length;
  const count = lang === 'es' ? `${n} ${n === 1 ? 'pieza' : 'piezas'}` : `${n} ${n === 1 ? 'piece' : 'pieces'}`;
  const desc = [count, range, data.seller.name].filter(Boolean).join(' · ');
  const photo = data.items.find((i) => i.photos.length)?.photos[0]?.url;
  const tags = [
    `<meta property="og:type" content="website">`,
    `<meta property="og:title" content="${esc(title)}">`,
    `<meta property="og:description" content="${esc(desc)}">`,
    `<meta property="og:url" content="${esc(url.origin + url.pathname)}">`,
    photo ? `<meta property="og:image" content="${esc(url.origin + photo)}">` : '',
    `<meta name="twitter:card" content="summary_large_image">`,
  ].join('');
  return new HTMLRewriter()
    .on('title', { element: (el) => el.setInnerContent(`${title} · Tamero`) })
    .on('meta[property^="og:"]', { element: (el) => el.remove() })
    .on('meta[name="twitter:card"]', { element: (el) => el.remove() })
    .on('meta[name="description"]', { element: (el) => el.setAttribute('content', desc) })
    .on('head', { element: (el) => el.append(tags, { html: true }) })
    .transform(page);
}

// Tamero lives at tamero.app (since Dec 9 2026). Page loads and links (shared sales, sign-in links)
// on the older addresses move to the same path there; other requests (POSTs, webhooks) still work on them.
const OLD_HOSTS = ['www.tamero.app', 'tamero.danisbuilding.cc', 'compa.danisbuilding.cc'];

export default {
  fetch(request, env, ctx) {
    const url = new URL(request.url);
    // gossip.tamero.app is the owner's dashboard (src/gossip.js): Access + token check, nothing else.
    if (url.hostname === GOSSIP_HOST) return serveGossip(request, env);
    // Its page file must never be reachable from the app's own addresses.
    if (url.pathname === '/gossip' || url.pathname.startsWith('/gossip/')) return new Response('Not found', { status: 404 });
    if (OLD_HOSTS.includes(url.hostname) && (request.method === 'GET' || request.method === 'HEAD')) {
      return Response.redirect(new URL(url.pathname + url.search, env.APP_URL).toString(), 301);
    }
    if (url.pathname.startsWith('/api/')) return app.fetch(request, env, ctx);
    if (url.pathname.startsWith('/p/')) return servePhoto(env, decodeURIComponent(url.pathname.slice(3)));
    const sale = url.pathname.match(/^\/s\/([a-z0-9-]+)\/?$/);
    if (sale && request.method === 'GET') return serveSale(request, env, sale[1]);
    return env.ASSETS.fetch(request);
  },
  // Daily (wrangler.jsonc triggers): delete data the privacy notice says we no longer keep.
  scheduled(event, env, ctx) {
    ctx.waitUntil(purgeOldData(env).then(() => trialReminders(env)));
  },
};
