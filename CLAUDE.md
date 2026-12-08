# Working on Compa

Read SPEC.md first; it is the source of truth for decisions, flows and build order. Tick the build-order box when a step ships.

- Every user-facing string goes in `web/src/locales/en.json` and `es.json` — both, always. Spanish is natural Mexican Spanish. No screen ships in one language.
- Free tiers only (Workers, D1, R2, Workers AI, Resend). No paid services without asking DP.
- Design: plain white background (never beige or off-white), Nordic + Sand palette (slate `--btn` #3A4148 for buttons and fills, charcoal text, sand #B49C76 for rings, step markers, photo hairlines and selected choices; tokens at the top of `web/src/styles.css`), Fraunces display + DM Sans text, minimal, tabs over menus, works on phone and desktop. Mockups: https://claude.ai/artifact/1kCjsCCdb2WBTJLUcbpiUK
- Payment details are never public: they appear only on a buyer's request page after the seller releases them.
- Schema changes go in a new numbered file in `migrations/`; never edit an applied migration.
