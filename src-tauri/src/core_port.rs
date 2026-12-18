//! Verified Rust ports integrated directly into the desktop binary (`resumoselect.exe`).
//!
//! Each algorithm in this module was ported from TypeScript and verified against recorded +
//! held-out inputs with `rust-anything gate`:
//! - `rust/text-normalization-rs` (223 recorded + 66 held-out cases)
//! - `rust/authrecovery-rs` (233 recorded + 96 held-out cases)
//! - `rust/webportal-rs` (651 recorded + 219 held-out cases)

use std::sync::LazyLock;

use regex::Regex;
use serde::Serialize;
use tauri::WebviewWindow;
use url::Url;

use crate::ensure_window;

pub const DEFAULT_WEB_APP_URL: &str = "https://resumoselect.vercel.app";

static RE_CRLF: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"\r\n?").expect("valid regex"));
static RE_TRAIL_WS: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"[ \t]+\n").expect("valid regex"));
static RE_PARAGRAPH: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"\n[\s\u{FEFF}]*\n+").expect("valid regex"));
static RE_SPACES: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"[\t\u{00A0} ]+").expect("valid regex"));
static RE_LIST_MARKER: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"^(?:[-*•▪◦–—]|[0-9]{1,3}[.)]|[A-Za-z][.)])[\s\u{FEFF}]+").expect("valid regex")
});
static RE_HYPHEN_END: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"\p{L}-$").expect("valid regex"));
static RE_LOWER_START: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"^\p{Ll}").expect("valid regex"));

fn is_js_ws(ch: char) -> bool {
    matches!(
        ch,
        '\u{0009}'..='\u{000D}'
            | '\u{0020}'
            | '\u{00A0}'
            | '\u{1680}'
            | '\u{2000}'..='\u{200A}'
            | '\u{2028}'
            | '\u{2029}'
            | '\u{202F}'
            | '\u{205F}'
            | '\u{3000}'
            | '\u{FEFF}'
    )
}

fn normalize_line(line: &str) -> String {
    let without_shy = line.replace('\u{00AD}', "");
    let collapsed = RE_SPACES.replace_all(&without_shy, " ");
    collapsed.trim_matches(is_js_ws).to_string()
}

fn join_wrapped_lines(paragraph: &str) -> String {
    let mut result = String::new();
    for line in paragraph
        .split('\n')
        .map(normalize_line)
        .filter(|l| !l.is_empty())
    {
        if result.is_empty() {
            result = line;
        } else if RE_LIST_MARKER.is_match(&line) {
            result.push('\n');
            result.push_str(&line);
        } else if RE_HYPHEN_END.is_match(&result) && RE_LOWER_START.is_match(&line) {
            result.pop();
            result.push_str(&line);
        } else {
            result.push(' ');
            result.push_str(&line);
        }
    }
    result
}

pub(crate) fn normalize_text_flow(value: &str) -> String {
    let lf = RE_CRLF.replace_all(value, "\n");
    let no_trail = RE_TRAIL_WS.replace_all(&lf, "\n");
    let normalized = no_trail.trim_matches(is_js_ws);
    if normalized.is_empty() {
        return String::new();
    }
    RE_PARAGRAPH
        .split(normalized)
        .map(join_wrapped_lines)
        .filter(|p| !p.is_empty())
        .collect::<Vec<_>>()
        .join("\n\n")
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub(crate) struct PasswordValidation {
    pub code: &'static str,
    pub message: &'static str,
}

pub(crate) fn validate_password_change(
    password: &str,
    confirmation: &str,
) -> Option<PasswordValidation> {
    if password.encode_utf16().count() < 8 {
        return Some(PasswordValidation {
            code: "invalid_password",
            message: "A senha precisa ter pelo menos 8 caracteres.",
        });
    }
    if password != confirmation {
        return Some(PasswordValidation {
            code: "password_mismatch",
            message: "As senhas não coincidem.",
        });
    }
    None
}

fn configured_portal_url(configured: Option<&str>) -> Option<Url> {
    let candidate = configured?.trim_matches(is_js_ws);
    if candidate.is_empty() {
        return None;
    }
    let url = Url::parse(candidate).ok()?;
    let host = url.host_str().unwrap_or("");
    let localhost = host == "localhost" || host == "127.0.0.1";
    if url.scheme() != "https" && !(localhost && url.scheme() == "http") {
        return None;
    }
    Some(url)
}

fn is_valid_route_segment(seg: &str) -> bool {
    !seg.is_empty()
        && seg
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'?' | b'=' | b'&' | b'_' | b'-'))
}

pub(crate) fn resolve_web_app_url(configured: Option<&str>) -> String {
    let trimmed = configured.map(|s| s.trim_matches(is_js_ws)).unwrap_or("");
    if trimmed.is_empty() {
        DEFAULT_WEB_APP_URL.to_string()
    } else {
        trimmed.to_string()
    }
}

pub(crate) fn build_web_portal_url(
    configured: Option<&str>,
    route: Option<&str>,
) -> Option<String> {
    let mut url = configured_portal_url(configured)?;
    let normalized = route.unwrap_or("conta").trim_matches('/');
    if normalized.is_empty() || !normalized.split('/').all(is_valid_route_segment) {
        return None;
    }
    url.set_fragment(Some(&format!("/{normalized}")));
    Some(url.to_string())
}

pub(crate) fn build_web_auth_callback_url(configured: Option<&str>) -> Option<String> {
    let mut url = configured_portal_url(configured)?;
    url.set_path("/auth/callback");
    url.set_query(Some("flow=recovery"));
    url.set_fragment(None);
    Some(url.to_string())
}

#[tauri::command]
pub(crate) fn normalize_text_flow_native(
    window: WebviewWindow,
    value: String,
) -> Result<String, String> {
    ensure_window(&window, "main")?;
    Ok(normalize_text_flow(&value))
}

#[tauri::command]
pub(crate) fn validate_password_change_native(
    window: WebviewWindow,
    password: String,
    confirmation: String,
) -> Result<Option<PasswordValidation>, String> {
    ensure_window(&window, "main")?;
    Ok(validate_password_change(&password, &confirmation))
}

#[tauri::command]
pub(crate) fn build_web_portal_url_native(
    window: WebviewWindow,
    configured: Option<String>,
    route: Option<String>,
) -> Result<Option<String>, String> {
    ensure_window(&window, "main")?;
    let resolved = resolve_web_app_url(configured.as_deref());
    Ok(build_web_portal_url(Some(&resolved), route.as_deref()))
}

#[tauri::command]
pub(crate) fn build_web_auth_callback_url_native(
    window: WebviewWindow,
    configured: Option<String>,
) -> Result<Option<String>, String> {
    ensure_window(&window, "main")?;
    let resolved = resolve_web_app_url(configured.as_deref());
    Ok(build_web_auth_callback_url(Some(&resolved)))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn core_ports_match_verified_behavior() {
        assert_eq!(
            normalize_text_flow("Direito consti-\ntucional\n\n- Art. 5º"),
            "Direito constitucional\n\n- Art. 5º"
        );
        assert!(validate_password_change("12345678", "12345678").is_none());
        assert_eq!(
            validate_password_change("123", "123").unwrap().code,
            "invalid_password"
        );
        assert_eq!(
            build_web_portal_url(Some("https://resumoselect.vercel.app"), Some("conta")).as_deref(),
            Some("https://resumoselect.vercel.app/#/conta")
        );
        assert_eq!(
            build_web_auth_callback_url(Some("http://localhost:5173")).as_deref(),
            Some("http://localhost:5173/auth/callback?flow=recovery")
        );
    }
}
