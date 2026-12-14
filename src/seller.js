// Seller API: profile, sale settings, payment methods, pieces, photos, availability, inquiries, Stripe.
import { deleteCookie } from 'hono/cookie';
import { requireSeller } from './auth.js';
import { randomId, now, str, int, err, cleanEmail, normalizePhone, slugify, parseJSON, METHODS, PARTS, LANGS, waLink, mailLink, todayCDMX, fulfilmentOf, THEMES, PRICE_CURRENCIES, PRICE_CURRENCIES_ON } from './util.js';
import { translate } from './services.js';
import { releaseMessage } from './messages.js';
import { createAccount, onboardingLink, getAccount, STRIPE_COUNTRIES } from './stripe.js';
import { logActivity } from './gossip.js';
import { planState, startTrialIfNeeded, MAX_SALES } from './billing.js';
import { sealDetails, openDetails, isEncrypted, canEncrypt, SECRET_FIELDS, mask, isMasked } from './crypto.js';

export const photoUrl = (key) => `/p/${key}`;
export const MAX_PHOTOS = 4; // per piece; the first is the main photo

async function salesOf(env, sellerId) {
  return (await env.DB.prepare(
    "SELECT sales.id, sales.slug, sales.title_en, sales.title_es, sales.status, sales.created_at, (SELECT count(*) FROM items WHERE items.sale_id = sales.id) AS items, (SELECT count(*) FROM inquiries WHERE inquiries.sale_id = sales.id AND inquiries.status = 'new') AS new_inquiries FROM sales WHERE seller_id = ? ORDER BY created_at"
  ).bind(sellerId).all()).results;
}

export async function itemsWithPhotos(env, saleId, where = '') {
  const items = (await env.DB.prepare(`SELECT * FROM items WHERE sale_id = ? ${where} ORDER BY sort, created_at`).bind(saleId).all()).results;
  if (!items.length) return [];
  const photos = (await env.DB.prepare(
    `SELECT item_photos.* FROM item_photos JOIN items ON items.id = item_photos.item_id WHERE items.sale_id = ? ORDER BY item_photos.sort, item_photos.created_at`
  ).bind(saleId).all()).results;
  const byItem = {};
  for (const p of photos) (byItem[p.item_id] ||= []).push({ id: p.id, url: photoUrl(p.r2_key), width: p.width, height: p.height });
  return items.map((i) => ({ ...i, photos: byItem[i.id] || [] }));
}

export function publicSeller(seller) {
  return { name: seller.name, channel: seller.primary_channel };
}

// Full details (decrypted). Plain-JSON rows left from before encryption are sealed on the way past.
async function paymentMethods(env, sellerId) {
  const rows = (await env.DB.prepare('SELECT method, enabled, details FROM payment_methods WHERE seller_id = ?').bind(sellerId).all()).results;
  const out = {};
  const reseal = [];
  for (const m of METHODS) out[m] = { enabled: false, details: {} };
  for (const r of rows) {
    const details = await openDetails(env, r.details);
    out[r.method] = { enabled: !!r.enabled, details };
    if (canEncrypt(env) && !isEncrypted(r.details) && Object.values(details).some(Boolean)) {
      reseal.push(env.DB.prepare('UPDATE payment_methods SET details = ? WHERE seller_id = ? AND method = ?').bind(await sealDetails(env, details), sellerId, r.method));
    }
  }
  if (reseal.length) await env.DB.batch(reseal);
  return out;
}

// The seller's own view: account and card numbers show only their last four digits.
async function sellerPaymentMethods(env, sellerId) {
  const pm = await paymentMethods(env, sellerId);
  for (const [m, fields] of Object.entries(SECRET_FIELDS)) {
    for (const f of fields) if (pm[m].details[f]) pm[m].details = { ...pm[m].details, [f]: mask(pm[m].details[f]) };
  }
  return pm;
}

export async function inquiryItems(env, inquiryId) {
  return (await env.DB.prepare(
    'SELECT items.id, items.title_en, items.title_es, items.price_mxn, items.status, items.hold_inquiry_id FROM inquiry_items JOIN items ON items.id = inquiry_items.item_id WHERE inquiry_items.inquiry_id = ?'
  ).bind(inquiryId).all()).results;
}

export async function activeRelease(env, inquiryId) {
  const r = await env.DB.prepare('SELECT * FROM releases WHERE inquiry_id = ? AND revoked_at IS NULL ORDER BY released_at DESC LIMIT 1').bind(inquiryId).first();
  return r ? { ...r, methods: parseJSON(r.methods, []) } : null;
}

const DETAIL_FIELDS = {
  card: [],
  spei: ['clabe', 'holder', 'bank'],
  debit_card: ['number', 'holder', 'bank'],
  cash: ['note'],
  venmo: ['handle'],
  zelle: ['contact', 'holder'],
  paypal: ['link'],
  wise: ['contact', 'holder'],
};

export function sellerRoutes(app) {
  app.use('/api/me/*', requireSeller);
  app.use('/api/me', requireSeller);
  app.use('/api/sale', requireSeller);
  app.use('/api/sales', requireSeller);
  app.use('/api/sales/*', requireSeller);
  app.use('/api/items/*', requireSeller);
  app.use('/api/items', requireSeller);
  app.use('/api/photos/*', requireSeller);
  app.use('/api/availability', requireSeller);
  app.use('/api/inquiries/*', requireSeller);
  app.use('/api/inquiries', requireSeller);
  app.use('/api/stripe/onboard', requireSeller);
  app.use('/api/stripe/status', requireSeller);

  app.get('/api/me', async (c) => {
    const seller = c.get('seller');
    const sale = c.get('sale');
    const counts = await c.env.DB.prepare(
      "SELECT (SELECT count(*) FROM items WHERE sale_id = ?1) AS items, (SELECT count(*) FROM inquiries WHERE sale_id = ?1 AND status = 'new') AS new_inquiries"
    ).bind(sale.id).first();
    return c.json({
      seller: {
        login_email: seller.login_email, name: seller.name, phone: seller.phone, contact_email: seller.contact_email,
        primary_channel: seller.primary_channel, ui_lang: seller.ui_lang, notify_email: !!seller.notify_email,
        stripe_connected: !!seller.stripe_account_id, stripe_ready: !!seller.stripe_ready,
      },
      sale,
      payments: await sellerPaymentMethods(c.env, seller.id),
      counts,
      saleUrl: `${c.env.APP_URL}/s/${sale.slug}`,
      priceCurrencies: { all: PRICE_CURRENCIES, on: PRICE_CURRENCIES_ON },
      plan: planState(c.env, seller),
      sales: await salesOf(c.env, seller.id),
    });
  });

  // An account's sales (up to MAX_SALES); every other seller route works on the one picked.
  app.get('/api/sales', async (c) => c.json({ sales: await salesOf(c.env, c.get('seller').id), current: c.get('sale').id, max: MAX_SALES }));

  app.post('/api/sales', async (c) => {
    const seller = c.get('seller');
    const from = c.get('sale');
    const n = (await c.env.DB.prepare('SELECT count(*) AS n FROM sales WHERE seller_id = ?').bind(seller.id).first()).n;
    if (n >= MAX_SALES) return err(c, 'sales_limit');
    const b = await c.req.json().catch(() => ({}));
    const lang = LANGS.includes(b.lang) ? b.lang : from.default_lang;
    const base = slugify(seller.name || seller.login_email.split('@')[0]) || 'venta';
    let slug;
    for (let i = 0; i < 5 && !slug; i++) {
      const s2 = `${base}-${randomId(3).toLowerCase().replace(/[^a-z0-9]/g, 'x')}`;
      if (!(await c.env.DB.prepare('SELECT id FROM sales WHERE slug = ?').bind(s2).first())) slug = s2;
    }
    const id = randomId();
    await c.env.DB.batch([
      c.env.DB.prepare('INSERT INTO sales (id, seller_id, slug, title_en, title_es, default_lang, delivery_enabled, own_delivery_enabled, pickup_area, pickup_address, theme) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(id, seller.id, slug, `Sale ${n + 1}`, `Venta ${n + 1}`, lang, from.delivery_enabled, from.own_delivery_enabled, from.pickup_area, from.pickup_address, from.theme),
      c.env.DB.prepare('UPDATE sellers SET current_sale_id = ? WHERE id = ?').bind(id, seller.id),
    ]);
    logActivity(c, 'sale_created', { sellerId: seller.id, ref: id });
    return c.json({ ok: true, id, slug });
  });

  app.post('/api/sales/:id/select', async (c) => {
    const seller = c.get('seller');
    const sale = await c.env.DB.prepare('SELECT id FROM sales WHERE id = ? AND seller_id = ?').bind(c.req.param('id'), seller.id).first();
    if (!sale) return err(c, 'not_found', 404);
    await c.env.DB.prepare('UPDATE sellers SET current_sale_id = ? WHERE id = ?').bind(sale.id, seller.id).run();
    return c.json({ ok: true });
  });

  app.put('/api/me', async (c) => {
    const s = c.get('seller');
    const b = await c.req.json().catch(() => ({}));
    const name = 'name' in b ? str(b.name, 80) : s.name;
    const phone = 'phone' in b ? (b.phone ? normalizePhone(b.phone) : null) : s.phone;
    if ('phone' in b && b.phone && !phone) return err(c, 'invalid_phone');
    const contact = 'contact_email' in b ? (b.contact_email ? cleanEmail(b.contact_email) : null) : s.contact_email;
    if ('contact_email' in b && b.contact_email && !contact) return err(c, 'invalid_email');
    if (!phone && !contact) return err(c, 'contact_required');
    let channel = ['whatsapp', 'email'].includes(b.primary_channel) ? b.primary_channel : s.primary_channel;
    if (channel === 'whatsapp' && !phone) channel = 'email';
    if (channel === 'email' && !contact) channel = 'whatsapp';
    const ui = LANGS.includes(b.ui_lang) ? b.ui_lang : s.ui_lang;
    const notify = 'notify_email' in b ? (b.notify_email ? 1 : 0) : s.notify_email;
    await c.env.DB.prepare('UPDATE sellers SET name = ?, phone = ?, contact_email = ?, primary_channel = ?, ui_lang = ?, notify_email = ? WHERE id = ?')
      .bind(name, phone, contact, channel, ui, notify, s.id).run();
    return c.json({ ok: true });
  });

  app.put('/api/sale', async (c) => {
    const sale = c.get('sale');
    const b = await c.req.json().catch(() => ({}));
    let slug = sale.slug;
    if ('slug' in b) {
      slug = slugify(b.slug);
      if (slug.length < 3) return err(c, 'invalid_slug');
      if (['demo', 'admin', 'api', 'seller'].includes(slug)) return err(c, 'slug_taken');
      const taken = await c.env.DB.prepare('SELECT id FROM sales WHERE slug = ? AND id != ?').bind(slug, sale.id).first();
      if (taken) return err(c, 'slug_taken');
    }
    const lang = LANGS.includes(b.default_lang) ? b.default_lang : sale.default_lang;
    let titleEn = sale.title_en, titleEs = sale.title_es, auto = sale.title_auto;
    if ('title' in b) {
      const src = LANGS.includes(b.title_lang) ? b.title_lang : lang;
      const other = src === 'en' ? 'es' : 'en';
      const t = str(b.title, 80);
      auto = b.other_auto === false ? 0 : 1;
      const o = auto ? (await translate(c.env, t, src, other)) || t : str(b.other_title, 80) || t;
      if (src === 'en') { titleEn = t; titleEs = o; } else { titleEs = t; titleEn = o; }
    }
    const status = ['draft', 'live', 'closed'].includes(b.status) ? b.status : sale.status;
    const delivery = 'delivery_enabled' in b ? (b.delivery_enabled ? 1 : 0) : sale.delivery_enabled;
    const own = 'own_delivery_enabled' in b ? (b.own_delivery_enabled ? 1 : 0) : sale.own_delivery_enabled;
    const area = 'pickup_area' in b ? str(b.pickup_area, 80) : sale.pickup_area;
    const address = 'pickup_address' in b ? str(b.pickup_address, 200) : sale.pickup_address;
    const theme = THEMES.includes(b.theme) ? b.theme : sale.theme;
    // closed_at starts the 12-month clock in the privacy notice; reopening stops it.
    const closedAt = status === 'closed' ? sale.closed_at || now() : null;
    await c.env.DB.prepare('UPDATE sales SET slug = ?, title_en = ?, title_es = ?, title_auto = ?, default_lang = ?, status = ?, delivery_enabled = ?, own_delivery_enabled = ?, pickup_area = ?, pickup_address = ?, theme = ?, closed_at = ? WHERE id = ?')
      .bind(slug, titleEn, titleEs, auto, lang, status, delivery, own, area, address, theme, closedAt, sale.id).run();
    if (status !== sale.status && (status === 'live' || status === 'closed')) logActivity(c, `sale_${status}`, { sellerId: sale.seller_id, ref: sale.id });
    if (status === 'live') await startTrialIfNeeded(c.env, c.get('seller'));
    return c.json({ ok: true, slug, title_en: titleEn, title_es: titleEs });
  });

  app.put('/api/me/payments', async (c) => {
    const s = c.get('seller');
    const b = await c.req.json().catch(() => ({}));
    const stmts = [];
    const current = await paymentMethods(c.env, s.id);
    for (const m of METHODS) {
      if (!b[m]) continue;
      const enabled = !!b[m].enabled;
      if (m === 'card' && enabled && !s.stripe_ready) return err(c, 'stripe_not_ready');
      const details = {};
      for (const f of DETAIL_FIELDS[m]) {
        const v = str(b[m].details?.[f], 120);
        // A masked value ("•••• 1234") means the seller didn't change it: keep what's stored.
        details[f] = isMasked(v) ? current[m].details[f] || '' : v;
      }
      if (m === 'spei' && enabled && !/^\d{18}$/.test(details.clabe.replace(/\s/g, ''))) return err(c, 'invalid_clabe');
      if (m === 'debit_card' && enabled && !/^\d{16}$/.test(details.number.replace(/\s/g, ''))) return err(c, 'invalid_card_number');
      if (['venmo', 'zelle', 'paypal', 'wise'].includes(m) && enabled && !Object.values(details).some(Boolean)) return err(c, 'details_required');
      stmts.push(c.env.DB.prepare('INSERT OR REPLACE INTO payment_methods (seller_id, method, enabled, details) VALUES (?, ?, ?, ?)')
        .bind(s.id, m, enabled ? 1 : 0, await sealDetails(c.env, details)));
    }
    if (stmts.length) await c.env.DB.batch(stmts);
    return c.json({ ok: true, payments: await sellerPaymentMethods(c.env, s.id) });
  });

  // ---- Pieces
  app.get('/api/items', async (c) => {
    const sale = c.get('sale');
    const items = await itemsWithPhotos(c.env, sale.id);
    const interest = (await c.env.DB.prepare(
      "SELECT inquiry_items.item_id, count(*) AS n FROM inquiry_items JOIN inquiries ON inquiries.id = inquiry_items.inquiry_id WHERE inquiries.sale_id = ? AND inquiries.status != 'cancelled' GROUP BY inquiry_items.item_id"
    ).bind(sale.id).all()).results;
    const counts = Object.fromEntries(interest.map((r) => [r.item_id, r.n]));
    return c.json({ items: items.map((i) => ({ ...i, interested: counts[i.id] || 0 })) });
  });

  async function saveItem(c, existing) {
    const sale = c.get('sale');
    const b = await c.req.json().catch(() => ({}));
    const src = LANGS.includes(b.source_lang) ? b.source_lang : c.get('seller').ui_lang;
    const other = src === 'en' ? 'es' : 'en';
    const title = str(b.title, 120);
    const desc = str(b.desc, 1500);
    const price = int(b.price_mxn, 0, 10000000);
    if (!title) return err(c, 'title_required');
    if (!price) return err(c, 'price_required');
    const currency = b.price_currency || 'MXN';
    if (!PRICE_CURRENCIES_ON.includes(currency)) return err(c, 'currency_unavailable');
    const auto = b.other_auto === false ? 0 : 1;
    let oTitle = str(b.other_title, 120), oDesc = str(b.other_desc, 1500);
    if (auto) {
      const [t, d] = await Promise.all([translate(c.env, title, src, other), translate(c.env, desc, src, other)]);
      oTitle = t || title;
      oDesc = d || desc;
    }
    const f = { [`title_${src}`]: title, [`desc_${src}`]: desc, [`title_${other}`]: oTitle, [`desc_${other}`]: oDesc };
    const category = str(b.category, 40);
    const room = str(b.room, 40);
    if (existing) {
      await c.env.DB.prepare('UPDATE items SET title_en = ?, title_es = ?, desc_en = ?, desc_es = ?, price_mxn = ?, price_currency = ?, category = ?, room = ?, source_lang = ?, other_auto = ? WHERE id = ?')
        .bind(f.title_en, f.title_es, f.desc_en, f.desc_es, price, currency, category, room, src, auto, existing.id).run();
      return c.json({ ok: true, id: existing.id, ...f });
    }
    const id = randomId();
    const sort = (await c.env.DB.prepare('SELECT coalesce(max(sort), 0) + 1 AS s FROM items WHERE sale_id = ?').bind(sale.id).first()).s;
    await c.env.DB.prepare('INSERT INTO items (id, sale_id, title_en, title_es, desc_en, desc_es, price_mxn, price_currency, category, room, source_lang, other_auto, sort) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(id, sale.id, f.title_en, f.title_es, f.desc_en, f.desc_es, price, currency, category, room, src, auto, sort).run();
    logActivity(c, 'piece_listed', { sellerId: sale.seller_id, ref: id, detail: room || category });
    return c.json({ ok: true, id, ...f });
  }

  async function ownItem(c) {
    return c.env.DB.prepare('SELECT * FROM items WHERE id = ? AND sale_id = ?').bind(c.req.param('id'), c.get('sale').id).first();
  }

  app.post('/api/items', (c) => saveItem(c, null));
  app.put('/api/items/:id', async (c) => {
    const item = await ownItem(c);
    return item ? saveItem(c, item) : err(c, 'not_found', 404);
  });

  app.delete('/api/items/:id', async (c) => {
    const item = await ownItem(c);
    if (!item) return err(c, 'not_found', 404);
    const photos = (await c.env.DB.prepare('SELECT r2_key FROM item_photos WHERE item_id = ?').bind(item.id).all()).results;
    if (photos.length) await c.env.PHOTOS.delete(photos.map((p) => p.r2_key));
    await c.env.DB.prepare('DELETE FROM items WHERE id = ?').bind(item.id).run();
    return c.json({ ok: true });
  });

  app.put('/api/items/:id/status', async (c) => {
    const item = await ownItem(c);
    if (!item) return err(c, 'not_found', 404);
    const b = await c.req.json().catch(() => ({}));
    if (!['available', 'hold', 'sold'].includes(b.status)) return err(c, 'invalid_status');
    const holdFor = b.status === 'hold' ? str(b.hold_inquiry_id, 40) || null : null;
    await c.env.DB.prepare('UPDATE items SET status = ?, hold_inquiry_id = ? WHERE id = ?').bind(b.status, holdFor, item.id).run();
    if (b.status !== item.status && b.status !== 'available') {
      logActivity(c, b.status === 'sold' ? 'pieces_sold' : 'piece_held', { sellerId: c.get('sale').seller_id, ref: item.id, detail: 'by hand' });
    }
    return c.json({ ok: true });
  });

  app.put('/api/items/:id/sort', async (c) => {
    const item = await ownItem(c);
    if (!item) return err(c, 'not_found', 404);
    const b = await c.req.json().catch(() => ({}));
    await c.env.DB.prepare('UPDATE items SET sort = ? WHERE id = ?').bind(int(b.sort, 0, 100000), item.id).run();
    return c.json({ ok: true });
  });

  app.post('/api/items/:id/photos', async (c) => {
    const item = await ownItem(c);
    if (!item) return err(c, 'not_found', 404);
    const type = c.req.header('content-type') || '';
    if (!/^image\/(webp|jpeg|png)$/.test(type)) return err(c, 'invalid_image');
    const buf = await c.req.arrayBuffer();
    if (!buf.byteLength || buf.byteLength > 6 * 1024 * 1024) return err(c, 'image_too_large');
    const count = (await c.env.DB.prepare('SELECT count(*) AS n FROM item_photos WHERE item_id = ?').bind(item.id).first()).n;
    if (count >= MAX_PHOTOS) return err(c, 'too_many_photos');
    const ext = type.split('/')[1].replace('jpeg', 'jpg');
    const key = `${item.sale_id}/${item.id}/${randomId(9)}.${ext}`;
    await c.env.PHOTOS.put(key, buf, { httpMetadata: { contentType: type, cacheControl: 'public, max-age=31536000, immutable' } });
    const id = randomId();
    await c.env.DB.prepare('INSERT INTO item_photos (id, item_id, r2_key, width, height, sort) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(id, item.id, key, int(c.req.query('w'), 0, 10000) || null, int(c.req.query('h'), 0, 10000) || null, count).run();
    return c.json({ ok: true, photo: { id, url: photoUrl(key) } });
  });

  app.delete('/api/photos/:id', async (c) => {
    const row = await c.env.DB.prepare(
      'SELECT item_photos.id, item_photos.r2_key FROM item_photos JOIN items ON items.id = item_photos.item_id WHERE item_photos.id = ? AND items.sale_id = ?'
    ).bind(c.req.param('id'), c.get('sale').id).first();
    if (!row) return err(c, 'not_found', 404);
    await c.env.PHOTOS.delete(row.r2_key);
    await c.env.DB.prepare('DELETE FROM item_photos WHERE id = ?').bind(row.id).run();
    return c.json({ ok: true });
  });

  app.put('/api/photos/:id/first', async (c) => {
    const row = await c.env.DB.prepare(
      'SELECT item_photos.id, item_photos.item_id FROM item_photos JOIN items ON items.id = item_photos.item_id WHERE item_photos.id = ? AND items.sale_id = ?'
    ).bind(c.req.param('id'), c.get('sale').id).first();
    if (!row) return err(c, 'not_found', 404);
    await c.env.DB.batch([
      c.env.DB.prepare('UPDATE item_photos SET sort = sort + 1 WHERE item_id = ?').bind(row.item_id),
      c.env.DB.prepare('UPDATE item_photos SET sort = 0 WHERE id = ?').bind(row.id),
    ]);
    return c.json({ ok: true });
  });

  // ---- Availability
  app.get('/api/availability', async (c) => {
    const rows = (await c.env.DB.prepare('SELECT date, part FROM availability WHERE sale_id = ? AND date >= ? ORDER BY date')
      .bind(c.get('sale').id, todayCDMX()).all()).results;
    return c.json({ slots: rows });
  });

  app.put('/api/availability', async (c) => {
    const sale = c.get('sale');
    const b = await c.req.json().catch(() => ({}));
    const dates = (Array.isArray(b.dates) ? b.dates : [b.date]).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d || '')).slice(0, 60);
    const parts = (b.parts || []).filter((p) => PARTS.includes(p));
    if (!dates.length) return err(c, 'invalid_date');
    const stmts = [];
    for (const d of dates) {
      stmts.push(c.env.DB.prepare('DELETE FROM availability WHERE sale_id = ? AND date = ?').bind(sale.id, d));
      for (const p of parts) stmts.push(c.env.DB.prepare('INSERT INTO availability (sale_id, date, part) VALUES (?, ?, ?)').bind(sale.id, d, p));
    }
    await c.env.DB.batch(stmts);
    return c.json({ ok: true });
  });

  // ---- Inquiries
  app.get('/api/inquiries', async (c) => {
    const sale = c.get('sale');
    const rows = (await c.env.DB.prepare('SELECT * FROM inquiries WHERE sale_id = ? ORDER BY created_at DESC LIMIT 300').bind(sale.id).all()).results;
    const links = (await c.env.DB.prepare(
      'SELECT inquiry_items.inquiry_id, items.id, items.title_en, items.title_es, items.price_mxn, items.status, items.hold_inquiry_id FROM inquiry_items JOIN items ON items.id = inquiry_items.item_id WHERE items.sale_id = ?'
    ).bind(sale.id).all()).results;
    const rel = (await c.env.DB.prepare(
      'SELECT releases.inquiry_id, releases.methods FROM releases JOIN inquiries ON inquiries.id = releases.inquiry_id WHERE inquiries.sale_id = ? AND releases.revoked_at IS NULL'
    ).bind(sale.id).all()).results;
    const byInq = {};
    for (const l of links) (byInq[l.inquiry_id] ||= []).push(l);
    const relBy = Object.fromEntries(rel.map((r) => [r.inquiry_id, parseJSON(r.methods, [])]));
    return c.json({
      inquiries: rows.map((r) => ({ ...r, fulfilment: fulfilmentOf(r), address: parseJSON(r.address, null), items: byInq[r.id] || [], released: relBy[r.id] || null })),
    });
  });

  // A request from any of the seller's sales; opening one from another sale (say, from an
  // alert email) switches the seller to that sale.
  async function ownInquiry(c) {
    const inq = await c.env.DB.prepare('SELECT inquiries.* FROM inquiries JOIN sales ON sales.id = inquiries.sale_id WHERE inquiries.id = ? AND sales.seller_id = ?')
      .bind(c.req.param('id'), c.get('seller').id).first();
    if (inq && inq.sale_id !== c.get('sale').id) {
      await c.env.DB.prepare('UPDATE sellers SET current_sale_id = ? WHERE id = ?').bind(inq.sale_id, c.get('seller').id).run();
      c.set('sale', await c.env.DB.prepare('SELECT * FROM sales WHERE id = ?').bind(inq.sale_id).first());
    }
    return inq;
  }

  app.get('/api/inquiries/:id', async (c) => {
    const inq = await ownInquiry(c);
    if (!inq) return err(c, 'not_found', 404);
    const payments = (await c.env.DB.prepare('SELECT method, amount_mxn, status, created_at FROM payments WHERE inquiry_id = ? ORDER BY created_at DESC').bind(inq.id).all()).results;
    const others = (await c.env.DB.prepare(
      "SELECT inquiry_items.item_id, count(*) AS n FROM inquiry_items JOIN inquiries ON inquiries.id = inquiry_items.inquiry_id WHERE inquiry_items.item_id IN (SELECT item_id FROM inquiry_items WHERE inquiry_id = ?1) AND inquiries.id != ?1 AND inquiries.status != 'cancelled' GROUP BY inquiry_items.item_id"
    ).bind(inq.id).all()).results;
    const holders = (await c.env.DB.prepare(
      'SELECT items.id AS item_id, inquiries.buyer_name FROM items JOIN inquiries ON inquiries.id = items.hold_inquiry_id WHERE items.id IN (SELECT item_id FROM inquiry_items WHERE inquiry_id = ?)'
    ).bind(inq.id).all()).results;
    return c.json({
      inquiry: { ...inq, fulfilment: fulfilmentOf(inq), address: parseJSON(inq.address, null) },
      items: await inquiryItems(c.env, inq.id),
      release: await activeRelease(c.env, inq.id),
      payments,
      othersByItem: Object.fromEntries(others.map((o) => [o.item_id, o.n])),
      holderByItem: Object.fromEntries(holders.map((h) => [h.item_id, h.buyer_name])),
      requestUrl: `${c.env.APP_URL}/r/${inq.token}`,
    });
  });

  app.post('/api/inquiries/:id/release', async (c) => {
    const inq = await ownInquiry(c);
    if (!inq) return err(c, 'not_found', 404);
    const seller = c.get('seller');
    const b = await c.req.json().catch(() => ({}));
    const pm = await paymentMethods(c.env, seller.id);
    const canAddress = inq.fulfilment !== 'delivery' && !!c.get('sale').pickup_address;
    const methods = [...new Set(b.methods || [])].filter((m) => (METHODS.includes(m) && pm[m]?.enabled) || (m === 'address' && canAddress));
    if (!methods.length) {
      await c.env.DB.prepare('UPDATE releases SET revoked_at = ? WHERE inquiry_id = ? AND revoked_at IS NULL').bind(now(), inq.id).run();
      if (inq.status === 'released') await c.env.DB.prepare("UPDATE inquiries SET status = 'new' WHERE id = ?").bind(inq.id).run();
      return c.json({ ok: true, link: null });
    }
    await c.env.DB.batch([
      c.env.DB.prepare('UPDATE releases SET revoked_at = ? WHERE inquiry_id = ? AND revoked_at IS NULL').bind(now(), inq.id),
      c.env.DB.prepare('INSERT INTO releases (id, inquiry_id, methods) VALUES (?, ?, ?)').bind(randomId(), inq.id, JSON.stringify(methods)),
      c.env.DB.prepare("UPDATE inquiries SET status = CASE WHEN status = 'new' THEN 'released' ELSE status END, confirmed_at = coalesce(confirmed_at, ?) WHERE id = ?").bind(now(), inq.id),
    ]);
    logActivity(c, 'details_released', { sellerId: seller.id, ref: inq.id, detail: methods.join('+') });
    const requestUrl = `${c.env.APP_URL}/r/${inq.token}`;
    const text = releaseMessage({ lang: inq.lang, buyerName: inq.buyer_name, sellerName: seller.name || '', requestUrl });
    const link = inq.buyer_phone ? waLink(inq.buyer_phone, text) : mailLink(inq.buyer_email, inq.lang === 'es' ? 'Tu pedido en Tamero' : 'Your Tamero request', text);
    return c.json({ ok: true, link });
  });

  // Seller delivery is priced per request, once the seller sees where it's going.
  app.put('/api/inquiries/:id/delivery', async (c) => {
    const inq = await ownInquiry(c);
    if (!inq) return err(c, 'not_found', 404);
    if (inq.fulfilment !== 'delivery') return err(c, 'not_delivery');
    const b = await c.req.json().catch(() => ({}));
    const fee = b.fee === null || b.fee === '' ? null : int(b.fee, 0, 100000);
    await c.env.DB.prepare('UPDATE inquiries SET delivery_fee_mxn = ? WHERE id = ?').bind(fee, inq.id).run();
    return c.json({ ok: true, fee });
  });

  app.post('/api/inquiries/:id/revoke', async (c) => {
    const inq = await ownInquiry(c);
    if (!inq) return err(c, 'not_found', 404);
    await c.env.DB.prepare('UPDATE releases SET revoked_at = ? WHERE inquiry_id = ? AND revoked_at IS NULL').bind(now(), inq.id).run();
    if (inq.status === 'released') await c.env.DB.prepare("UPDATE inquiries SET status = 'new' WHERE id = ?").bind(inq.id).run();
    return c.json({ ok: true });
  });

  app.post('/api/inquiries/:id/status', async (c) => {
    const inq = await ownInquiry(c);
    if (!inq) return err(c, 'not_found', 404);
    const b = await c.req.json().catch(() => ({}));
    if (!['new', 'released', 'paid', 'done', 'cancelled'].includes(b.status)) return err(c, 'invalid_status');
    const stmts = [c.env.DB.prepare('UPDATE inquiries SET status = ? WHERE id = ?').bind(b.status, inq.id)];
    if (b.status === 'paid' || b.status === 'done') {
      stmts.push(c.env.DB.prepare("UPDATE items SET status = 'sold', hold_inquiry_id = ? WHERE id IN (SELECT item_id FROM inquiry_items WHERE inquiry_id = ?)").bind(inq.id, inq.id));
    }
    if (b.status === 'cancelled') {
      stmts.push(c.env.DB.prepare("UPDATE items SET status = 'available', hold_inquiry_id = NULL WHERE hold_inquiry_id = ? AND status = 'hold'").bind(inq.id));
    }
    const unsold = b.status === 'paid' || b.status === 'done'
      ? ((await c.env.DB.prepare("SELECT count(*) AS n FROM items WHERE status != 'sold' AND id IN (SELECT item_id FROM inquiry_items WHERE inquiry_id = ?)").bind(inq.id).first())?.n || 0)
      : 0;
    await c.env.DB.batch(stmts);
    if (b.status !== inq.status) {
      const sellerId = c.get('seller').id;
      const kind = { paid: 'paid_marked', done: 'inquiry_done', cancelled: 'inquiry_cancelled' }[b.status];
      if (kind) logActivity(c, kind, { sellerId, ref: inq.id });
      if (unsold) logActivity(c, 'pieces_sold', { sellerId, ref: inq.id, detail: 'request', n: unsold });
    }
    return c.json({ ok: true });
  });

  app.put('/api/inquiries/:id/note', async (c) => {
    const inq = await ownInquiry(c);
    if (!inq) return err(c, 'not_found', 404);
    const b = await c.req.json().catch(() => ({}));
    await c.env.DB.prepare('UPDATE inquiries SET seller_note = ? WHERE id = ?').bind(str(b.note, 1000), inq.id).run();
    return c.json({ ok: true });
  });

  // ---- Delete account: everything Tamero holds for this seller, photos included.
  // Her own Stripe account stays hers; Tamero only forgets the link to it.
  app.post('/api/me/delete', async (c) => {
    const s = c.get('seller');
    const sale = c.get('sale');
    const b = await c.req.json().catch(() => ({}));
    if (b.confirm !== true) return err(c, 'confirm_required');
    const sales = (await c.env.DB.prepare('SELECT id FROM sales WHERE seller_id = ?').bind(s.id).all()).results;
    for (const { id } of sales) {
      let cursor;
      do {
        const page = await c.env.PHOTOS.list({ prefix: `${id}/`, cursor, limit: 1000 });
        if (page.objects.length) await c.env.PHOTOS.delete(page.objects.map((o) => o.key));
        cursor = page.truncated ? page.cursor : undefined;
      } while (cursor);
    }
    await c.env.DB.batch([
      c.env.DB.prepare('DELETE FROM login_tokens WHERE email = ?').bind(s.login_email),
      c.env.DB.prepare('DELETE FROM sessions WHERE seller_id = ?').bind(s.id),
      c.env.DB.prepare('DELETE FROM sellers WHERE id = ?').bind(s.id), // cascades to sales, pieces, photos, requests, payment details
      c.env.DB.prepare('UPDATE gossip_activity SET seller_id = NULL WHERE seller_id = ?').bind(s.id), // counts stay, the link to her goes
    ]);
    logActivity(c, 'seller_deleted');
    deleteCookie(c, 'compa_s', { path: '/' });
    return c.json({ ok: true, sale: sale?.slug });
  });

  // ---- Stripe (seller's own account)
  app.post('/api/stripe/onboard', async (c) => {
    const s = c.get('seller');
    const b = await c.req.json().catch(() => ({}));
    try {
      let account = s.stripe_account_id;
      if (!account) {
        const country = STRIPE_COUNTRIES.includes(b.country) ? b.country : null;
        if (!country) return err(c, 'invalid_country');
        const acct = await createAccount(c.env, { country, email: s.contact_email || s.login_email, sellerId: s.id });
        account = acct.id;
        await c.env.DB.prepare('UPDATE sellers SET stripe_account_id = ? WHERE id = ?').bind(account, s.id).run();
      }
      const link = await onboardingLink(c.env, account);
      return c.json({ url: link.url });
    } catch (e) {
      return err(c, e.code || 'stripe_error', e.code === 'stripe_not_configured' ? 503 : 400);
    }
  });

  app.get('/api/stripe/status', async (c) => {
    const s = c.get('seller');
    if (!s.stripe_account_id) return c.json({ connected: false, ready: false });
    try {
      const acct = await getAccount(c.env, s.stripe_account_id);
      const ready = !!acct.charges_enabled;
      await c.env.DB.prepare('UPDATE sellers SET stripe_ready = ? WHERE id = ?').bind(ready ? 1 : 0, s.id).run();
      if (!ready) await c.env.DB.prepare("UPDATE payment_methods SET enabled = 0 WHERE seller_id = ? AND method = 'card'").bind(s.id).run();
      return c.json({ connected: true, ready, country: acct.country, details_submitted: !!acct.details_submitted });
    } catch (e) {
      return err(c, e.code || 'stripe_error', e.code === 'stripe_not_configured' ? 503 : 400);
    }
  });
}

export { paymentMethods };
