# Working on Tamero (formerly Compa)

Tamero is the public name since Dec 9 2026 (tamero.app since Dec 9 2026; tamero.danisbuilding.cc, compa.danisbuilding.cc and www.tamero.app redirect there). The repo, Worker, D1 database, R2 bucket, cookie and storage keys keep the old `compa` name on purpose.

Read SPEC.md first; it is the source of truth for decisions, flows and build order. Tick the build-order box when a step ships.

- Every user-facing string goes in `web/src/locales/en.json` and `es.json` — both, always. Spanish is natural Mexican Spanish. No screen ships in one language.
- Free tiers only (Workers, D1, R2, Workers AI, Resend). No paid services without asking DP.
- Design: plain white background (never beige or off-white), Sand palette (dark sand-brown `--btn`/`--ink` #3A342D for buttons and text, sand #B49C76 for rings, step markers and photo hairlines, pale sand for selected choices; selected outlines 1px; tokens at the top of `web/src/styles.css`; sellers' store themes are `[data-theme=…]` blocks there, listed in `web/src/themes.js` and `THEMES` in `src/util.js`), Fraunces display + DM Sans text, the Seal logo (`Seal`/`Brand` in `web/src/lib.jsx`, icons in `web/public`) beside the italic Fraunces "Tamero" wordmark in headers, except the homepage, which shows the italic wordmark alone (DP, Dec 10), minimal, tabs over menus, works on phone and desktop. Mockups: https://claude.ai/artifact/1kCjsCCdb2WBTJLUcbpiUK
- Payment details are never public: they appear only on a buyer's request page after the seller releases them.
- Schema changes go in a new numbered file in `migrations/`; never edit an applied migration.
