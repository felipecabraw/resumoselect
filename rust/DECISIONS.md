# Architectural Decisions (`rust-anything` migration)

## ADR-001: Keep Tauri v2 UI shell and port core domain units to verified Rust
- **Status:** accepted (2026-12-18)
- **Context:** ResumoSelect already ships as a Tauri v2 desktop application with native Rust in `src-tauri/` (SQLite, screen/text capture, audio, licensing, Google Drive OAuth, cloud sync store) and React/TypeScript in `src/`. `rust-anything analyze . --whole-app` classifies the React UI and DOM adapters as `keep`, while `src/lib/` contains pure domain modules.
- **Decision:** Keep Tauri v2 + React for the desktop UI (upgrading it with a modern editorial redesign), and port pure core domain units (`textNormalization`, `entitlement`, `accessStatus`, `documentModel`, `deferredEdits`) to Rust one unit at a time through `rust-anything` (`bridge` → `record` → `port` → `diff` → `gate`), then integrate the verified Rust core into `src-tauri/`.
- **Consequences:** Preserves 100% of rich-text editing, OCR, WebView2 accessibility, and Tauri plugins while moving core domain logic into verified native Rust inside `resumoselect.exe`.

## ADR-002: Keep Supabase Edge Functions and Web Portal outside the desktop binary
- **Status:** accepted (2026-12-18)
- **Context:** `supabase/functions/` runs on Deno in Supabase's hosted runtime; `src/web/` and `src/landing/` are deployed as static web pages on Vercel.
- **Decision:** Exclude `supabase/functions/`, `src/web/`, and `src/landing/` from the desktop Rust port.
- **Consequences:** Zero risk to live production checkout/auth/license edge functions or web portal routes.

## ADR-003: Exact equivalence bar on all ported units
- **Status:** accepted (2026-12-18)
- **Context:** `rust-anything gate` enforces exact behavioral equivalence, `rustfmt`, `clippy -D warnings`, cargo tests, and held-out input checks.
- **Decision:** Require `rust-anything gate` to pass with exact comparison and zero loosened flags on every ported unit before marking it `done`.

## ADR-004: Modern editorial studio UI redesign
- **Status:** accepted (2026-12-18)
- **Context:** The user requested a fluid, modern, well-organized UI redesign alongside the Rust rewrite.
- **Decision:** Refine the visual system in `src/index.css` and desktop components with layered surfaces, crisp typography (Geist), improved spacing and visual hierarchy, refined light and dark themes, cleaner sidebar/toolbar/inspector chrome, and smooth motion respecting `prefers-reduced-motion`, while preserving every existing shortcut, accessibility label, and test contract.
