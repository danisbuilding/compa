# Tamero

A bilingual (EN/ES) catalog and inquiry tool for selling your things through WhatsApp groups. Live at https://tamero.danisbuilding.cc. What it does and how it's built: [SPEC.md](SPEC.md).

## Run it

```sh
npm install
npm run db:local       # apply migrations to a local D1
npm run dev            # Vite watch build + wrangler dev
```

## Deploy

Pushes to `main` deploy through Cloudflare Workers Builds (build command `npm run build`, deploy command `npx wrangler deploy`). Manual: `npm run deploy`.

New migration: add `migrations/000N_name.sql`, then `npm run db:remote`.

## Bindings

| Binding | Resource |
| --- | --- |
| `DB` | D1 `compa` |
| `PHOTOS` | R2 `compa-photos` |
| `AI` | Workers AI (translation) |
| `ASSETS` | `dist/` from Vite |

Secrets (`npx wrangler secret put NAME`): `RESEND_API_KEY`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `SESSION_SECRET`.

## Copy

All interface text lives in `scripts/locales.py` (English + Spanish side by side). Run `python3 scripts/locales.py` to regenerate `web/src/locales/en.json` and `es.json`.

## Local dev without Cloudflare credentials

Workers AI needs a remote session, so for offline work copy `wrangler.jsonc` to `wrangler.local.jsonc` without the `ai` and `routes` blocks, put `DEV_SHOW_LINKS=true` and `APP_URL=http://localhost:8787` in `.dev.vars`, and run `npx wrangler dev -c wrangler.local.jsonc`. Sign-in links then show on screen instead of being emailed, and translation falls back to the original text.
