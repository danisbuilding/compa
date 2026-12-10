// Daily clean-up that keeps the privacy notice true: buyer data goes 12 months after a sale closes,
// finished or cancelled requests go 12 months after they were made, and old sign-in records go.
import { addDays } from './util.js';
import { canEncrypt, openDetails, sealDetails } from './crypto.js';

export async function purgeOldData(env) {
  const yearAgo = addDays(-365);
  const stale = `SELECT id FROM inquiries WHERE
      sale_id IN (SELECT id FROM sales WHERE status = 'closed' AND closed_at < ?1)
      OR (status IN ('done','cancelled') AND created_at < ?1)`;
  const results = await env.DB.batch([
    // Pieces held for a request that's about to go are released first.
    env.DB.prepare(`UPDATE items SET status = CASE WHEN status = 'hold' THEN 'available' ELSE status END, hold_inquiry_id = NULL WHERE hold_inquiry_id IN (${stale})`).bind(yearAgo),
    env.DB.prepare(`DELETE FROM inquiries WHERE id IN (${stale})`).bind(yearAgo), // cascades to its pieces list, releases, payments
    env.DB.prepare('DELETE FROM login_tokens WHERE created_at < ?').bind(addDays(-2)),
    env.DB.prepare('DELETE FROM sessions WHERE expires_at < ?').bind(addDays(0)),
    env.DB.prepare('DELETE FROM fx WHERE date < ?').bind(addDays(-30).slice(0, 10)),
    // Gossip's per-visitor rows go after 25 months; its day totals and activity counts stay.
    env.DB.prepare('DELETE FROM gossip_visitor_days WHERE day < ?').bind(addDays(-760).slice(0, 10)),
  ]);
  const summary = { requests: results[1].meta.changes, signInLinks: results[2].meta.changes, sessions: results[3].meta.changes, sealed: await sealPlainDetails(env) };
  console.log('retention', JSON.stringify(summary));
  return summary;
}

// Payment details still stored as plain JSON (saved before PAYMENT_DETAILS_KEY existed) get encrypted.
export async function sealPlainDetails(env) {
  if (!canEncrypt(env)) return 0;
  const rows = (await env.DB.prepare("SELECT seller_id, method, details FROM payment_methods WHERE details NOT LIKE 'enc:%' AND details != '{}'").all()).results;
  const stmts = [];
  for (const r of rows) {
    const details = await openDetails(env, r.details);
    if (!Object.values(details).some(Boolean)) continue;
    stmts.push(env.DB.prepare('UPDATE payment_methods SET details = ? WHERE seller_id = ? AND method = ?').bind(await sealDetails(env, details), r.seller_id, r.method));
  }
  if (stmts.length) await env.DB.batch(stmts);
  return stmts.length;
}
