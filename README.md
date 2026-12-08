# Compa

A bilingual (EN/ES) catalog and inquiry tool for selling your things through WhatsApp groups. Live at https://compa.danisbuilding.cc. What it does and how it's built: [SPEC.md](SPEC.md).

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
