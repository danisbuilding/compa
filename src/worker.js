// Compa Worker: API under /api/*, everything else is the Vite-built app in ./dist.
// Build order and rules live in SPEC.md.
import { Hono } from 'hono';

const app = new Hono();

// Health check: confirms the Worker, D1 and R2 bindings are wired.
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
  return c.json({ ok: checks.db && checks.photos, ...checks });
});

app.all('/api/*', (c) => c.json({ error: 'not_found' }, 404));

export default {
  fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) return app.fetch(request, env, ctx);
    return env.ASSETS.fetch(request);
  },
};
