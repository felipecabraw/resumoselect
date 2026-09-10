# Public web readiness design

## Goal

Make the ResumeSelect public website satisfy the 20-item launch checklist without weakening payment, authentication, privacy, or release safeguards.

## Scope

The work covers the public Vite site and its hosted behavior. It does not publish a release, change Mercado Pago, create a Google Analytics property, or alter Supabase Auth.

## Public pages and routing

The Vite build will become a small multi-page site:

- `/` remains the marketing landing page and account portal entry point.
- `/privacidade` serves a dedicated Privacy Policy page.
- `/termos` serves a dedicated Terms of Use page.
- `/obrigado` serves a dedicated thank-you page.
- `/404.html` is Vercel's static fallback for unknown paths.
- `/auth/callback` remains the sole server-side rewrite to the existing portal so Google OAuth and password recovery continue to work.

The broad rewrite to the landing page will be removed. Hash-based application routes remain unchanged, while unknown non-hash paths receive the static 404 page.

## SEO and sharing

Every public HTML entry will carry its own Portuguese title, description, canonical URL, favicon, Open Graph metadata, Twitter card metadata, and a valid absolute Open Graph image URL.

`public/robots.txt` will allow normal indexing while pointing to `public/sitemap.xml`. The sitemap lists the four public pages only. Account, checkout, callback, and other user-specific states stay out of it.

The existing optimized WebP editor screenshot will become the Open Graph image. The three landing screenshots will be emitted as WebP assets and the landing will reference those optimized versions.

## Legal, conversion, and responsive behavior

Terms and Privacy will render the current root Markdown documents through a small, safe Markdown-to-block renderer with headings, paragraphs, and lists. Their document content stays in one canonical source instead of being duplicated in page components.

The landing gets a mobile-only fixed bottom CTA that uses the existing download/account destination and leaves enough bottom padding to avoid covering content. The existing hero CTA, loading, and form error behavior are retained.

The thank-you page provides a clear next step to download the app or return to the site; it does not promise payment approval.

## Consent and Google Analytics 4

A consent component stores one of two explicit choices in local storage: analytics allowed or analytics refused. Before a choice, no GA script loads. Refusing keeps the site fully usable. Changing the choice is available from the footer.

The GA4 loader accepts only a valid `VITE_GA_MEASUREMENT_ID` value and injects Google Analytics only after consent. No ID is committed to the repository. Until the measurement ID is configured in Vercel, the consent banner works but analytics stays inactive.

## Accessibility and error handling

All meaningful content images retain descriptive alternative text; logos and decorative images remain hidden from assistive technology with empty alt text. The new consent controls, fixed CTA, legal links, and 404 page are keyboard accessible and use clear labels.

Existing loading and form-error states remain the implementation for their checklist requirements; regression tests protect them.

## Verification

Tests will first cover public-route metadata, legal-document rendering, consent persistence/GA loading, mobile CTA markup, and static SEO files. The suite will then run with one Vitest fork, plus lint, production build, static-output checks for the sitemap/robots/404/OG files, and a Vercel preview inspection.

## External configuration after code delivery

The product owner must create or select a GA4 property and set `VITE_GA_MEASUREMENT_ID` in the Vercel production environment. This remains a separate external configuration step because the identifier is account-specific.
