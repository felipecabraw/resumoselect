# Public web readiness implementation

Spec: `../specs/2026-09-09-public-web-readiness-design.md`.
Execution approved by the owner; work in the current checkout and preserve existing Auth template edits.

- [x] Build static public pages from canonical Markdown; preserve callback routing and configure HTTP 404 fallback.
- [x] Add page-specific metadata, valid OG image, sitemap, robots and small favicon.
- [x] Add consent controls and GA4 gated by explicit consent and valid measurement ID; exclude account and callback data.
- [x] Add mobile CTA and optimize screenshot delivery while preserving originals.
- [x] Correct outdated product facts in Terms and describe optional analytics in Privacy; legal sign-off remains external.
- [x] Verify consent behavior, routes, generated HTML and assets, viewport layout, lint and full regression suite.
- [x] Prepare local preview and report external GA4 configuration separately from implementation. Remote Vercel preview rejected with Not authorized.

Verification: use Vitest with one fork, `npm run build`, static output inspection and browser checks at desktop/mobile widths. Verify refusing/revoking consent prevents measurement, unknown paths produce 404, and authentication callbacks keep working.
