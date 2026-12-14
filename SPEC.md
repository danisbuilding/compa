# Compa — build spec v1

Living copy: https://claude.ai/artifact/NykVEgJLXZ12GLqNF9keF6 · Mockups: https://claude.ai/artifact/1kCjsCCdb2WBTJLUcbpiUK (Historia B for browsing, the "Compa" row for the flows)

Compa is a bilingual (English/Spanish) catalog and inquiry tool for people selling their own things through WhatsApp groups. Any seller signs up, adds pieces from their phone, and shares one link. Buyers browse, shortlist, say how they want the pieces and how they'd like to pay; the seller decides who gets payment details. Live at tamero.app.

## Decisions

| Area | Decision |
| --- | --- |
| Sellers | Multi-seller. Each seller has their own account, sales, settings and Stripe. |
| Browsing | Historia B: tap-through stories first (manual advance), then highlight circles and rails by room or category. |
| Language | Every buyer and seller screen in English and Spanish, EN/ES switch on each. Seller sets a sale's starting language; a buyer's switch persists for the rest of the visit and on return. The homepage always opens in English (unless the link has `?lang=es`); English is the fallback everywhere (DP, Dec 8: higher-end clientele is bilingual and reads English as the status language). |
| Translation | Title and description auto-translated on save (Workers AI), editable; no review step. |
| Seller contact | Name + phone and/or email (one required). Seller picks a primary channel; buyer messages open WhatsApp (`wa.me`) or email (`mailto:`) accordingly. |
| Buyer contact | Name + phone and/or email (one required). |
| Fulfilment | Three options (Dec 9 2026): **Pick up** (a day + window the seller offered, or "suggest another time"); **Delivery** by the seller (street, colonia, CP; the seller sets the cost on each request after seeing the address, no flat fee); **I'll arrange delivery** (buyer's driver collects at a pickup time; driver details go over WhatsApp). Each of the last two is a seller setting. All payment methods, cash included, stay available. |
| Availability | Seller marks days with Morning 9–12, Afternoon 12–18, Evening 18–21. No cap per slot. |
| Holds | Seller-only, per piece, optionally for a named buyer. Inquiries never hold anything. |
| Payment | Buyer states a preferred method; nothing is paid until the seller releases details to that buyer from the buyer panel. |
| Photos | Background removed in the seller's browser; piece set on a neutral backdrop with soft shadow and thin border; stored in R2. |
| Seller login | Email magic link (Resend). |
| Privacy | Aviso de privacidad linked under every form that collects contact details. |
| Hosting | This repo → one Cloudflare Worker (static assets + API), D1, R2, Workers AI. Free tiers only. |
| Design | Plain white background (never beige/off-white), Sand palette (chosen Dec 8), Fraunces display + DM Sans text, minimal, tabs over menus. |
| Store colors | Sellers pick their store's theme in Settings (Dec 9 2026): Sand (default), Autumn, Twilight, Cenote (id `tulum`), Nordic retreat, Plum (deep purple), Rosewood (deep rose). Not Nordic + Sand. It colors the buyer's sale and request pages and the PDF catalog; the seller's own screens and the homepage stay Sand, and the page stays white. `?theme=` previews one without saving. Photos keep the sand hairline baked in at upload. |
| Currency | Prices are stored and paid in MXN. Buyers browse in their own currency by country (Cloudflare `cf.country` → `/api/money`): USD, CAD, MXN, GBP, EUR (eurozone), AUD, BRL; anything else USD. Daily rates from Frankfurter, cached in D1 `fx`. Totals in the interest flow and everything on the request page stay in MXN (with ≈ local beside totals); Venmo/Zelle keep their USD amount. `?cur=XXX` previews a currency. |
| Pricing currency | The piece editor has a currency dropdown (Dec 9 2026): MXN (default), USD, EUR, then CAD, GBP, AUD, BRL. Only MXN can be picked for now; the rest are greyed out. `items.price_currency` stores it; the list and the switched-on set are `PRICE_CURRENCIES` / `PRICE_CURRENCIES_ON` in `src/util.js`, sent to the editor in `/api/me`, and the API refuses any other currency. Turning one on also means converting it wherever prices are added up or charged (request totals, Stripe Checkout, sale totals, PDF), since `price_mxn` assumes pesos today. |
| Brand | Compa is a DIB Works product (DIB Works is part of LVT8 Technical LLC). Never credit "Dan is building" in the product. No city-specific references in copy. Footer follows Bringest: Privacy · Terms · Contact (support@dib.works), then "Compa is a DIB Works product, operated by LVT8 Technical LLC. © year". Terms at /terminos (/terms), modeled on Bringest's. |
| Name | **Tamero** (renamed from Compa Dec 9 2026; Compa was taken). Lives at tamero.app (bought on Spaceship Dec 9 2026, DNS on Cloudflare). GET requests to tamero.danisbuilding.cc, compa.danisbuilding.cc and www.tamero.app redirect to the same path there (src/worker.js OLD_HOSTS), so old sale and sign-in links keep working; POSTs (including the Stripe webhook) still work on the old hosts. Mail comes from Tamero <tamero@danisbuilding.cc>. Internal names (repo, Worker `compa`, D1 `compa`, R2 `compa-photos`, cookie `compa_s`, storage keys) are unchanged. Italian *t'amerò* = "I will love you". |
| Brand | Direction A, **Seal** (DP, Dec 9 2026; canvas https://claude.ai/artifact/SeB2QCVseUwabFf4DthFhq): an italic Fraunces T inside a double hairline ring, wordmark "Tamero" stays in the original Fraunces italic (DP reverted the upright wordmark Dec 10). The homepage shows the wordmark alone, with no Seal (DP, Dec 10); other headers, the PDF, favicon, app icons, email and Stripe keep the Seal. `Seal` / `Brand` in web/src/lib.jsx (rings follow the store theme's `--sand`, white on the photo hero; the T follows the text color). Icons in web/public: seal.svg, favicon.svg + favicon.ico (simplified: one thicker ring, ink square, white T, readable at 16 px), apple-touch-icon.png and icon-192/512.png (full seal on ink), manifest.webmanifest, seal-96.png for the sign-in email. The T is an outline of Fraunces Italic (opsz 72, wght 400), so icons need no font. |
| Privacy and security | Dec 9 2026, after the audit (https://claude.ai/artifact/UzRuMWfqtQiKYh6oJyUSS7). **Payment details** are encrypted at rest (AES-GCM, `src/crypto.js`, key derived from the Worker secret `PAYMENT_DETAILS_KEY`, set by DP Dec 10 2026 and confirmed live; DP keeps a copy, since losing it makes saved details unreadable); older plain rows are sealed the next time they are read and by the daily job (`sealPlainDetails`); without the secret new rows would stay plain JSON. Sellers see CLABE and debit card numbers as •••• 1234; saving a masked value keeps the stored one; buyers see the full value only after release. **Retention**: daily cron `17 9 * * *` (`src/retention.js`) deletes requests 12 months after their sale closes (`sales.closed_at`, cleared on reopen) and done/cancelled requests 12 months after they were made, frees their holds, and removes sign-in rows older than 2 days and expired sessions. **Buyer delete**: “Delete my request and details” on the request page (`POST /api/r/:token/delete`, seller gets an email). **Seller delete**: Settings → Delete account (`POST /api/me/delete` with `confirm: true`) removes her rows and every R2 photo under her sale; her Stripe account stays hers. **Email abuse limits** (`src/limits.js`, Resend free plan = 100 emails/day per team): 10 sign-in emails per IP per hour, 60 sign-in emails per 24 h overall (`busy`), 10 buyer requests per IP per hour, seller alerts capped at 20 per sale and 30 overall per 24 h (requests still save). IPs are stored only as a keyed HMAC (`ip_hash`). Privacy notice updated to match (retention, self-delete, ARCO by email within 20 business days, IP code). |
| Homepage | Option A (Dec 8): full-screen rotating interior photos (6 s crossfade, no captions), "Sell beautifully." / "Vende bonito.", "The simple way to resell pieces among friends, communities, or other trusted groups." / "La forma sencilla de revender piezas entre amigos, comunidades u otros grupos de confianza." (Dec 9; "pieces" Dec 14), button "Create your catalog", "See an example" opens the example sale (/s/demo, static data in src/demo.js, nothing stored or sent) in a window over the page; a row of framed example pieces opens it at that piece. Photos from Unsplash. Below the pieces (Dec 14 2026, doc https://claude.ai/artifact/4B4x1cRL4g7v1rEx5GsjUr): a promises carousel (Dec 14: three slides, swipe or the three full-width markers above it (they also divide it from the framed pieces), 5 s per slide while in view, the current marker filling in sand left to right; slides don't slide, the old one fades and blurs away while the next comes into focus (~1 s); swipe left or right or tap a marker; pauses off screen, in a hidden tab or under a resting mouse; any change restarts the 5 s; 1 "Presented as beautifully as it was made" with a framed stoneware vase (web/public/home/vase.jpg, generated Dec 14, not one of the framed pieces) shown as a buyer listing: placard story, price (1,200 MXN in the visitor’s currency), I’m interested (opens the example sale) and a heart; beside the photo on phones, 2 "Simple. Powerful. Beautiful." (no subhead) with italic For buyers / For sellers lists beside two phone screens, what buyers see (the example sale) and what the seller sees (the Interested list, from a throwaway local seller "Ana" with example buyers Lucía, Marco and Sofía), 3 "Privacy & Payments." (DP, Dec 14) with chips for each method: beside it a small copy of the seller's real "What they can see" switches (built from the same Toggle and .release styles, not a picture), where SPEI and Cash switch on about 1.3 and 1.9 s after the slide appears while the buyer's payment card (a crop of a real request page) goes from blurred to sharp; it resets when the slide leaves; card through Stripe is promised, though Connect is still blocked; crops in web/public/home, EN and ES, retake them if those screens change), how it works (Dec 14, a full-width dark band in `--btn` with white text, design A: the playing step's number fills with sand, its line fills, the others dim; step numbers in DM Sans 500 like prices; a 15 s silent loop, web/public/home/how-en.mp4 and how-es.mp4 with .jpg posters, beside the 3 steps, 5 s per step; scene 1 adds the vase in the real editor with real background removal, then name and price appear filled in and hold; scene 2 taps Share on WhatsApp, then a drawn group chat with the link card and Lucía asking about the vase, held; scene 3 the real Interested list, then the vase set On hold and Sold, held; text appears whole, never typed (DP); the playing step is lit with a filling sand line and its description shown, tapping a step jumps to its scene; plays only on screen, poster only with reduced motion; loaded as a blob so seeking works without range requests; filmed from a throwaway local seller by stepping an HTML timeline in Playwright, then ffmpeg; retake if those screens change) + what buyers see, 4 questions that open from a chevron, and a closing band "Shared with care. Sold at true value." (Dec 14) with the main button. "Your first sale page is free…" sits in small brown text above the framed pieces for visitors not signed in; the closing band is solid `--btn`, sized by its content (56 px padding on phones, 80 px on desktop) (trial = one sale page; nothing paid is built yet). A product-in-use visual (carousel or short video of a mocked-up listing) goes after the steps, when DP asks. |

## Flows

Buyer (no account; request page via private link):

1. Sale page `/s/:slug` — stories, then highlights and rails. Heart adds to shortlist; a shortlist pill stays on screen after the first save.
2. Shortlist sheet — pieces, total, "I'm interested".
3. Details — name, phone and/or email, pickup or transfer + delivery.
4. Pickup or I'll arrange delivery: day + window from availability, or suggest another time. Delivery: address; the cost shows as "Ana confirms" until the seller sets it.
5. Preferred payment — the seller's enabled methods, for either path. Nothing is charged.
6. Saved — inquiry stored; WhatsApp or email opens with the message pre-written in the buyer's language.
7. Request page `/r/:token` — steps (sent, confirmed, pay, pickup/delivery). Released payment details and the card button appear here; "I've paid" notifies the seller.

Seller:

1. Email-link sign-in; first-run settings: name, phone/email, primary channel, UI language, sale starting language, payment methods (Stripe onboarding for card), pickup area (public), exact pickup address (private), offer delivery, buyers can arrange their own delivery. A new seller stays on Settings until she leaves it.
2. Add a piece — up to 4 photos (the first is the main photo; any can be made main), title, price, category/room (each with Other), English description; Spanish fills in. Buyers swipe or tap through a piece's photos, then on to the next piece; dots show which photo.
3. Pieces — list with Available / On hold / Sold.
4. Availability — month calendar, windows per day, repeat weekly.
5. Inquiries — by piece or by day; each person: contact, path, slot/address, preferred method, release status.
6. Buyer panel — message the buyer, hold pieces for them, set the delivery cost (seller delivery), one switch per payment method plus Pickup address (pickup / arranged delivery) that shows or hides it on the buyer's page at once, mark paid, mark picked up/delivered.
7. Share — copy the sale link; Open Graph preview (photo, title, price range) shows in WhatsApp.

## Payments

The seller's release is the only gate: no payment details and no card button until the seller releases them to that buyer. Holds never block payment.

| Method | Seller enters | Buyer sees after release | Currency |
| --- | --- | --- | --- |
| Card (Stripe) | Connects own Stripe account | "Pay by card" → Stripe Checkout | MXN |
| SPEI transfer | CLABE, holder, bank | CLABE + copy | MXN |
| Transfer to debit card | 16-digit card number, holder, bank | Card number + copy | MXN |
| Cash | Optional note | "Pay at pickup or on delivery" | MXN |
| Venmo | @handle | Handle + amount | USD at day's rate |
| Zelle | Email or phone | Contact + amount | USD at day's rate |
| PayPal | paypal.me link | Link + amount | USD or MXN |
| Wise | Email or @tag | Details + amount | USD or MXN |

- Switches, nothing pre-ticked (Dec 9 2026). Each change records what is shared (methods, and `address` for the exact pickup address) and offers "Send {name} the link" (WhatsApp/email). Turning everything off takes it all back. "I've paid" is available as soon as any manual method is shared, even before a delivery cost is set; the card button waits for the cost.
- A completed card payment marks those pieces Sold and expires other open card links for them. Manual methods change status only on the seller's "Mark paid"; the buyer's "I've paid" only notifies.
- USD amounts: daily MXN→USD rate (Frankfurter/ECB), cached in `fx_rates`, shown as approximate.
- Stripe Connect, same pattern as Vivibra (`danisbuilding/vivibra`, `supabase/functions/stripe-connect-onboard`): `accounts.create` with the seller's country (US, MX, …), `controller: { stripe_dashboard: { type: 'full' }, fees: { payer: 'account' }, losses: { payments: 'stripe' }, requirement_collection: 'stripe' }`, then `accountLinks.create` for onboarding. Checkout Sessions are direct charges on the seller's account; money goes straight to the seller. No platform fee in v1. Completion via Connect webhook. Tamero has its own Stripe platform account (Dec 9 2026): acct_1UkYdxEEYPRZTWHe, named Tamero, legal entity LVT8 TECHNICAL LLC shared with Vivibra's account, statement descriptor TAMERO, support support@dib.works, Radar Lite only (no paid add-ons). Live webhook destination we_1UkxwtEEYPRZTWHeKKaEsRph → https://tamero.app/api/stripe/webhook, Connected accounts scope, snapshot, `checkout.session.completed`. Worker secrets (DP pastes): `STRIPE_CONNECT_SECRET_KEY` (Tamero live secret key) and `STRIPE_CONNECT_WEBHOOK_SECRET` (that destination's whsec_). Blocked as of Dec 9 2026: creating a connected account returns "You must complete your platform profile to use Connect and create live connected accounts", and every route to that questionnaire in the Dashboard shows "Continue in a sandbox… after you activate your products". Needs Stripe support. All app-side guards tested live Dec 9 (test seller delivered+stripetest@resend.dev, sale left in draft). Fallback DP approved: if Mexican onboarding causes trouble, offer card only to sellers with a US bank account.

## Data model

See `migrations/0001_init.sql` (already applied to the remote D1 `compa`).

## Build order

1. [x] Repo, Worker, D1 (`compa`), R2 (`compa-photos`), deploy, tamero.danisbuilding.cc with a bilingual placeholder
2. [x] Seller sign-in (email link) and settings, EN/ES throughout
3. [x] Pieces: add/edit, photos, background removal, frame, auto-Spanish; list with status
4. [x] Buyer sale page (Historia B), item stories, shortlist, link previews
5. [x] Availability; interest flow; inquiries; buyer panel; request page
6. [x] Payments: manual methods + release; Stripe Connect onboarding, Checkout, webhook (code done; live once the Stripe secrets are set)
7. [ ] Aviso de privacidad (done, /privacidad), honeypot + rate limit on the inquiry form (done; Turnstile later), bilingual QA on a phone
8. [x] Gossip for Tamero (Dec 10 2026): owner's analytics at gossip.tamero.app behind Cloudflare Access; beacon `/api/hit`, `logActivity` in the write handlers, `gossip_*` tables (migration 0008), `src/gossip.js`, `web/src/gossip.js`, `web/public/gossip/index.html`, `tests/gossip.test.mjs`. Counts never hold names, contacts, addresses, titles, paths or request tokens. Gossip Center reads the same tables through its `TAMERO_DB` binding.

## Open items

- Background removal uses @imgly/background-removal (AGPL-3.0). Compa's source is public on GitHub and named on the Terms page (/terminos, "Our property and open source"), which is the AGPL source offer; swap the library if the repo ever goes private.
- Resend: danisbuilding.cc is already verified (GatherIQ sends from it). Set RESEND_API_KEY on the compa Worker.
- Aviso de privacidad text (ES + EN) before launch.
