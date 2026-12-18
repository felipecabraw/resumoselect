# ResumoSelect Rust Migration Map

Goal: Port pure core domain modules from `src/lib/` to native Rust verified by `rust-anything gate`, wire them into `src-tauri/`, apply the modern editorial UI redesign, and deliver a standalone Windows executable (`resumoselect.exe`).

## Decisions Index
- [ADR-001](DECISIONS.md#adr-001-keep-tauri-v2-ui-shell-and-port-core-domain-units-to-verified-rust)
- [ADR-002](DECISIONS.md#adr-002-keep-supabase-edge-functions-and-web-portal-outside-the-desktop-binary)
- [ADR-003](DECISIONS.md#adr-003-exact-equivalence-bar-on-all-ported-units)
- [ADR-004](DECISIONS.md#adr-004-modern-editorial-studio-ui-redesign)

## Units

| Wave | Unit | Crate | State | Verification |
| ---: | --- | --- | --- | --- |
| 1 | `src/lib/textNormalization.ts` | `rust/text-normalization-rs` | **done** | `gate` passed: 223/223 recorded + 66 held-out exact match, integrated in `src-tauri/src/core_port.rs` |
| 1 | `src/lib/authRecovery.ts` | `rust/authrecovery-rs` | **done** | `gate` passed: 233/233 recorded + 96 held-out exact match, integrated in `src-tauri/src/core_port.rs` |
| 1 | `src/lib/webPortal.ts` | `rust/webportal-rs` | **done** | `gate` passed: 651/651 recorded + 219 held-out exact match, integrated in `src-tauri/src/core_port.rs` |

## Out of Scope / Kept in Source Language
- `supabase/functions/*` (Deno edge functions on Supabase — ADR-002)
- `src/web/*`, `src/landing/*` (Vercel web portal & landing — ADR-002)
- UI/DOM components (`src/components/*`, `src/App.tsx`, `src/CaptureApp.tsx`) — kept in React/TS per ADR-001 and redesigned per ADR-004.
- Browser-DOM-coupled helpers (`textFormatting.ts` with DOMPurify, `imageCrop.ts` with HTMLCanvasElement, callback-shaped `updateSafety.ts`/`deferredEdits.ts`).
