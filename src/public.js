// Public API: a sale page's data, buyer inquiries, the buyer's request page, Stripe checkout + webhook.
import { randomId, now, str, err, cleanEmail, normalizePhone, parseJSON, METHODS, PARTS, LANGS, USD_METHODS, waLink, mailLink, todayCDMX, addMinutes, currencyFor, fulfilmentOf } from './util.js';
import { itemsWithPhotos, publicSeller, paymentMethods, inquiryItems, activeRelease } from './seller.js';
import { currentSellerId } from './auth.js';
import { logActivity } from './gossip.js';
import { mxnUsd, sendEmail, fxRates, CURRENCIES } from './services.js';
import { buyerMessage, newInquiryEmail, paidReportEmail, buyerDeletedEmail } from './messages.js';
import { ipHash, requestBlocked, alertAllowed } from './limits.js';
import { createCheckout, expireCheckout, verifyWebhook } from './stripe.js';
import { planState } from './billing.js';

async function saleBySlug(env, slug) {
  const sale = await env.DB.prepare('SELECT * FROM sales WHERE slug = ?').bind(slug).first();
  if (!sale) return null;
  const seller = await env.DB.prepare('SELECT * FROM sellers WHERE id = ?').bind(sale.seller_id).first();
  return { sale, seller };
}

export async function salePreview(env, slug) {
  const found = await saleBySlug(env, slug);
  if (!found || found.sale.status !== 'live') return null;
  const items = await itemsWithPhotos(env, found.sale.id, "AND status != 'sold'");
  return { ...found, items };
}

function sellerContactLink(seller, text, lang) {
  if (seller.primary_channel === 'email' && seller.contact_email) {
    return mailLink(seller.contact_email, lang === 'es' ? 'Me interesa tu venta en Tamero' : 'About your Tamero sale', text);
  }
  if (seller.phone) return waLink(seller.phone, text);
  return seller.contact_email ? mailLink(seller.contact_email, 'Tamero', text) : null;
}

export function publicRoutes(app) {
  // Which currency to show prices in, from the visitor's country. ?cur= overrides (for checking).
  app.get('/api/money', async (c) => {
    const country = c.req.raw.cf?.country || '';
    const asked = String(c.req.query('cur') || '').toUpperCase();
    let currency = CURRENCIES.includes(asked) ? asked : currencyFor(country);
    let rate = 1;
    if (currency !== 'MXN') {
      rate = (await fxRates(c.env))[currency];
      if (!rate) { currency = 'MXN'; rate = 1; }
    }
    c.header('Cache-Control', 'private, max-age=3600');
    return c.json({ country, currency, rate });
  });

  app.get('/api/s/:slug', async (c) => {
    const found = await saleBySlug(c.env, c.req.param('slug'));
    if (!found) return err(c, 'not_found', 404);
    const { sale, seller } = found;
    const isOwner = (await currentSellerId(c)) === seller.id;
    if (sale.status !== 'live' && !isOwner) return err(c, sale.status === 'closed' ? 'closed' : 'not_live', 404);
    // After the free week (or a lapsed plan) the sale is paused: buyers see a notice, the owner still sees it.
    const paused = !planState(c.env, seller).active;
    if (paused && !isOwner) return err(c, 'paused', 404);
    const [items, slots, pm, fx] = await Promise.all([
      itemsWithPhotos(c.env, sale.id),
      c.env.DB.prepare('SELECT date, part FROM availability WHERE sale_id = ? AND date >= ? ORDER BY date').bind(sale.id, todayCDMX()).all(),
      paymentMethods(c.env, seller.id),
      mxnUsd(c.env),
    ]);
    return c.json({
      sale: {
        slug: sale.slug, title_en: sale.title_en, title_es: sale.title_es, default_lang: sale.default_lang, status: sale.status,
        delivery_enabled: !!sale.delivery_enabled, own_delivery_enabled: !!sale.own_delivery_enabled, pickup_area: sale.pickup_area, theme: sale.theme,
      },
      seller: publicSeller(seller),
      items: items.map(({ hold_inquiry_id, other_auto, source_lang, sale_id, ...i }) => i),
      slots: slots.results,
      methods: METHODS.filter((m) => pm[m].enabled && (m !== 'card' || seller.stripe_ready)),
      usdMethods: USD_METHODS,
      fx,
      preview: sale.status !== 'live',
      paused,
    });
  });

  app.post('/api/s/:slug/inquiries', async (c) => {
    const found = await saleBySlug(c.env, c.req.param('slug'));
    if (!found || found.sale.status !== 'live') return err(c, 'not_live', 404);
    const { sale, seller } = found;
    if (!planState(c.env, seller).active) return err(c, 'paused', 404);
    const b = await c.req.json().catch(() => ({}));
    if (b.website) return c.json({ ok: true }); // honeypot

    const name = str(b.name, 80);
    const phone = b.phone ? normalizePhone(b.phone) : null;
    const email = b.email ? cleanEmail(b.email) : null;
    const lang = LANGS.includes(b.lang) ? b.lang : sale.default_lang;
    if (!name) return err(c, 'name_required');
    if (b.phone && !phone) return err(c, 'invalid_phone');
    if (b.email && !email) return err(c, 'invalid_email');
    if (!phone && !email) return err(c, 'contact_required');

    const recent = await c.env.DB.prepare('SELECT count(*) AS n FROM inquiries WHERE sale_id = ? AND created_at > ? AND (buyer_phone = ? OR buyer_email = ?)')
      .bind(sale.id, addMinutes(-60), phone || '-', email || '-').first();
    if ((recent?.n || 0) >= 8) return err(c, 'too_many', 429);
    const ip = await ipHash(c);
    if (await requestBlocked(c.env, ip)) return err(c, 'too_many', 429);

    const ids = [...new Set((b.item_ids || []).map(String))].slice(0, 30);
    if (!ids.length) return err(c, 'no_items');
    const placeholders = ids.map(() => '?').join(',');
    const items = (await c.env.DB.prepare(`SELECT id, title_en, title_es, price_mxn, status FROM items WHERE sale_id = ? AND id IN (${placeholders})`)
      .bind(sale.id, ...ids).all()).results.filter((i) => i.status !== 'sold');
    if (!items.length) return err(c, 'items_sold');

    const kind = b.fulfilment === 'delivery' && sale.delivery_enabled ? 'delivery' : b.fulfilment === 'own' && sale.own_delivery_enabled ? 'own' : 'pickup';
    const fulfilment = kind === 'delivery' ? 'delivery' : 'pickup';
    let slotDate = null, slotPart = null, otherTime = null, address = null;
    if (fulfilment === 'pickup') {
      if (b.slot_date && PARTS.includes(b.slot_part)) {
        const ok = await c.env.DB.prepare('SELECT 1 FROM availability WHERE sale_id = ? AND date = ? AND part = ?').bind(sale.id, b.slot_date, b.slot_part).first();
        if (!ok) return err(c, 'slot_unavailable');
        slotDate = b.slot_date;
        slotPart = b.slot_part;
      } else {
        otherTime = str(b.other_time, 200);
        if (!otherTime) return err(c, 'time_required');
      }
    } else {
      address = { street: str(b.address?.street, 120), colonia: str(b.address?.colonia, 80), cp: str(b.address?.cp, 10) };
      if (!address.street || !address.colonia) return err(c, 'address_required');
    }
    const pm = await paymentMethods(c.env, seller.id);
    const method = METHODS.includes(b.preferred_method) && pm[b.preferred_method].enabled ? b.preferred_method : null;

    const id = randomId();
    const token = randomId(18);
    const requestUrl = `${c.env.APP_URL}/r/${token}`;
    const message = buyerMessage({ lang, buyerName: name, sellerName: seller.name, items, fulfilment: kind, slotDate, slotPart, otherTime, address, method, requestUrl });
    await c.env.DB.batch([
      c.env.DB.prepare(
        'INSERT INTO inquiries (id, sale_id, token, buyer_name, buyer_phone, buyer_email, lang, fulfilment, own_delivery, slot_date, slot_window, other_time, address, preferred_method, message, ip_hash) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
      ).bind(id, sale.id, token, name, phone, email, lang, fulfilment, kind === 'own' ? 1 : 0, slotDate, slotPart, otherTime, address ? JSON.stringify(address) : null, method, message, ip),
      ...items.map((i) => c.env.DB.prepare('INSERT INTO inquiry_items (inquiry_id, item_id) VALUES (?, ?)').bind(id, i.id)),
    ]);

    if (seller.notify_email && (seller.contact_email || seller.login_email) && (await alertAllowed(c.env, sale.id))) {
      const mail = newInquiryEmail({ lang: seller.ui_lang, buyerName: name, items, panelUrl: `${c.env.APP_URL}/seller/inquiries/${id}` });
      c.executionCtx.waitUntil(sendEmail(c.env, { to: seller.contact_email || seller.login_email, ...mail }));
    }
    logActivity(c, 'inquiry_sent', { sellerId: seller.id, ref: id, detail: kind, n: items.length });
    return c.json({ ok: true, token, requestUrl, contactLink: sellerContactLink(seller, message, lang), channel: seller.primary_channel });
  });

  async function byToken(env, token) {
    const inq = await env.DB.prepare('SELECT * FROM inquiries WHERE token = ?').bind(token).first();
    if (!inq) return null;
    const sale = await env.DB.prepare('SELECT * FROM sales WHERE id = ?').bind(inq.sale_id).first();
    const seller = await env.DB.prepare('SELECT * FROM sellers WHERE id = ?').bind(sale.seller_id).first();
    return { inq, sale, seller };
  }

  app.get('/api/r/:token', async (c) => {
    const found = await byToken(c.env, c.req.param('token'));
    if (!found) return err(c, 'not_found', 404);
    const { inq, sale, seller } = found;
    const [items, release, pm, fx, photos] = await Promise.all([
      inquiryItems(c.env, inq.id),
      activeRelease(c.env, inq.id),
      paymentMethods(c.env, seller.id),
      mxnUsd(c.env),
      c.env.DB.prepare(
        'SELECT item_photos.item_id, item_photos.r2_key FROM item_photos JOIN inquiry_items ON inquiry_items.item_id = item_photos.item_id WHERE inquiry_items.inquiry_id = ? ORDER BY item_photos.sort'
      ).bind(inq.id).all(),
    ]);
    const firstPhoto = {};
    for (const p of photos.results) firstPhoto[p.item_id] ||= `/p/${p.r2_key}`;
    const paidPayment = await c.env.DB.prepare("SELECT 1 FROM payments WHERE inquiry_id = ? AND status = 'paid'").bind(inq.id).first();
    const released = release
      ? release.methods.filter((m) => pm[m]?.enabled).map((m) => ({ method: m, details: m === 'card' ? {} : pm[m].details }))
      : [];
    const kind = fulfilmentOf(inq);
    const pickupAddress = kind !== 'delivery' && release?.methods.includes('address') && sale.pickup_address ? sale.pickup_address : null;
    const open = items.filter((i) => i.status !== 'sold' || i.hold_inquiry_id === inq.id);
    const subtotal = items.reduce((s, i) => s + i.price_mxn, 0);
    // Seller delivery is quoted per request; until then the buyer sees it as pending.
    const deliveryPending = kind === 'delivery' && inq.delivery_fee_mxn == null;
    const delivery = kind === 'delivery' ? inq.delivery_fee_mxn || 0 : 0;
    return c.json({
      inquiry: {
        buyer_name: inq.buyer_name, lang: inq.lang, status: inq.status, fulfilment: kind, slot_date: inq.slot_date, slot_part: inq.slot_window,
        other_time: inq.other_time, address: parseJSON(inq.address, null), preferred_method: inq.preferred_method, created_at: inq.created_at,
        confirmed_at: inq.confirmed_at, reported_paid_at: inq.buyer_reported_paid_at, paid: !!paidPayment || inq.status === 'paid' || inq.status === 'done',
      },
      sale: { slug: sale.slug, title_en: sale.title_en, title_es: sale.title_es, pickup_area: sale.pickup_area, theme: sale.theme },
      seller: publicSeller(seller),
      contactLink: sellerContactLink(seller, inq.lang === 'es' ? `Hola ${seller.name}, te escribo sobre mi pedido: ${c.env.APP_URL}/r/${inq.token}` : `Hi ${seller.name}, about my request: ${c.env.APP_URL}/r/${inq.token}`, inq.lang),
      items: items.map((i) => ({ id: i.id, title_en: i.title_en, title_es: i.title_es, price_mxn: i.price_mxn, sold_elsewhere: i.status === 'sold' && i.hold_inquiry_id !== inq.id, photo: firstPhoto[i.id] || null })),
      subtotal, delivery, deliveryPending, total: subtotal + delivery,
      released,
      pickupAddress,
      cardAvailable: released.some((r) => r.method === 'card') && !!seller.stripe_ready && open.length === items.length && !deliveryPending,
      fx,
    });
  });

  app.post('/api/r/:token/paid', async (c) => {
    const found = await byToken(c.env, c.req.param('token'));
    if (!found) return err(c, 'not_found', 404);
    const { inq, seller } = found;
    if (!inq.buyer_reported_paid_at) {
      await c.env.DB.prepare('UPDATE inquiries SET buyer_reported_paid_at = ? WHERE id = ?').bind(now(), inq.id).run();
      logActivity(c, 'buyer_said_paid', { sellerId: seller.id, ref: inq.id });
      if (seller.notify_email) {
        const mail = paidReportEmail({ lang: seller.ui_lang, buyerName: inq.buyer_name, panelUrl: `${c.env.APP_URL}/seller/inquiries/${inq.id}` });
        c.executionCtx.waitUntil(sendEmail(c.env, { to: seller.contact_email || seller.login_email, ...mail }));
      }
    }
    return c.json({ ok: true });
  });

  // A buyer deletes their own request and contact details (privacy notice, ARCO cancellation).
  app.post('/api/r/:token/delete', async (c) => {
    const found = await byToken(c.env, c.req.param('token'));
    if (!found) return err(c, 'not_found', 404);
    const { inq, seller } = found;
    await c.env.DB.batch([
      c.env.DB.prepare("UPDATE items SET status = 'available', hold_inquiry_id = NULL WHERE hold_inquiry_id = ? AND status = 'hold'").bind(inq.id),
      c.env.DB.prepare("UPDATE items SET hold_inquiry_id = NULL WHERE hold_inquiry_id = ?").bind(inq.id),
      c.env.DB.prepare('DELETE FROM inquiries WHERE id = ?').bind(inq.id),
    ]);
    logActivity(c, 'buyer_deleted', { sellerId: seller.id });
    if (seller.notify_email && (seller.contact_email || seller.login_email)) {
      const mail = buyerDeletedEmail({ lang: seller.ui_lang, buyerName: inq.buyer_name });
      c.executionCtx.waitUntil(sendEmail(c.env, { to: seller.contact_email || seller.login_email, ...mail }));
    }
    return c.json({ ok: true });
  });

  app.post('/api/r/:token/checkout', async (c) => {
    const found = await byToken(c.env, c.req.param('token'));
    if (!found) return err(c, 'not_found', 404);
    const { inq, seller } = found;
    const release = await activeRelease(c.env, inq.id);
    if (!release?.methods.includes('card') || !seller.stripe_ready || !seller.stripe_account_id) return err(c, 'card_not_available', 403);
    const fee = inq.fulfilment === 'delivery' ? inq.delivery_fee_mxn : 0;
    if (fee == null) return err(c, 'card_not_available', 403);
    const items = await inquiryItems(c.env, inq.id);
    if (items.some((i) => i.status === 'sold' && i.hold_inquiry_id !== inq.id)) return err(c, 'items_sold', 409);
    try {
      const session = await createCheckout(c.env, {
        account: seller.stripe_account_id,
        items,
        deliveryFee: fee,
        lang: inq.lang,
        token: inq.token,
        inquiryId: inq.id,
      });
      const amount = items.reduce((s, i) => s + i.price_mxn, 0) + fee;
      await c.env.DB.prepare("INSERT INTO payments (id, inquiry_id, method, amount_mxn, stripe_session_id, status) VALUES (?, ?, 'card', ?, ?, 'pending')")
        .bind(randomId(), inq.id, amount, session.id).run();
      return c.json({ url: session.url });
    } catch (e) {
      return err(c, e.code || 'stripe_error', e.code === 'stripe_not_configured' ? 503 : 400);
    }
  });

  // Stripe Connect webhook: checkout.session.completed on a seller's account.
  app.post('/api/stripe/webhook', async (c) => {
    const payload = await c.req.text();
    if (!(await verifyWebhook(c.env, payload, c.req.header('stripe-signature')))) return err(c, 'bad_signature', 400);
    const event = JSON.parse(payload);
    if (event.type !== 'checkout.session.completed' || event.data?.object?.payment_status !== 'paid') return c.json({ ok: true });
    const session = event.data.object;
    const pay = await c.env.DB.prepare('SELECT * FROM payments WHERE stripe_session_id = ?').bind(session.id).first();
    if (!pay || pay.status === 'paid') return c.json({ ok: true });
    const paidFor = await c.env.DB.prepare(
      "SELECT sales.seller_id AS seller_id, (SELECT count(*) FROM items WHERE status != 'sold' AND id IN (SELECT item_id FROM inquiry_items WHERE inquiry_id = ?1)) AS unsold FROM inquiries JOIN sales ON sales.id = inquiries.sale_id WHERE inquiries.id = ?1"
    ).bind(pay.inquiry_id).first();
    await c.env.DB.batch([
      c.env.DB.prepare("UPDATE payments SET status = 'paid' WHERE id = ?").bind(pay.id),
      c.env.DB.prepare("UPDATE inquiries SET status = 'paid' WHERE id = ?").bind(pay.inquiry_id),
      c.env.DB.prepare("UPDATE items SET status = 'sold', hold_inquiry_id = ? WHERE id IN (SELECT item_id FROM inquiry_items WHERE inquiry_id = ?)").bind(pay.inquiry_id, pay.inquiry_id),
    ]);
    // Expire other buyers' open card links for the same pieces.
    const others = (await c.env.DB.prepare(
      "SELECT DISTINCT payments.id, payments.stripe_session_id FROM payments JOIN inquiry_items ON inquiry_items.inquiry_id = payments.inquiry_id WHERE payments.status = 'pending' AND payments.inquiry_id != ? AND inquiry_items.item_id IN (SELECT item_id FROM inquiry_items WHERE inquiry_id = ?)"
    ).bind(pay.inquiry_id, pay.inquiry_id).all()).results;
    for (const o of others) {
      await expireCheckout(c.env, event.account, o.stripe_session_id);
      await c.env.DB.prepare("UPDATE payments SET status = 'expired' WHERE id = ?").bind(o.id).run();
    }
    logActivity(c, 'card_paid', { sellerId: paidFor?.seller_id, ref: pay.inquiry_id });
    if (paidFor?.unsold) logActivity(c, 'pieces_sold', { sellerId: paidFor.seller_id, ref: pay.inquiry_id, detail: 'card', n: paidFor.unsold });
    return c.json({ ok: true });
  });
}
