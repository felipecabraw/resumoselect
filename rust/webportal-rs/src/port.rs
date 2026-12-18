//! The Rust port of `src/lib/webPortal.ts`.

#![forbid(unsafe_code)]

use url::Url;

pub const DEFAULT_WEB_APP_URL: &str = "https://resumoselect.vercel.app";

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

/// Port of `resolveWebAppUrl` (`src/lib/webPortal.ts:3`).
pub fn resolve_web_app_url(configured: Option<String>) -> Result<String, String> {
    let trimmed = configured
        .as_deref()
        .map(|s| s.trim_matches(is_js_ws))
        .unwrap_or("");
    Ok(if trimmed.is_empty() {
        DEFAULT_WEB_APP_URL.to_string()
    } else {
        trimmed.to_string()
    })
}

/// Port of `buildWebPortalUrl` (`src/lib/webPortal.ts:21`).
pub fn build_web_portal_url(
    configured: Option<String>,
    route: Option<String>,
) -> Result<Option<String>, String> {
    let Some(mut url) = configured_portal_url(configured.as_deref()) else {
        return Ok(None);
    };
    let route_str = route.as_deref().unwrap_or("conta");
    let normalized = route_str.trim_matches('/');
    if normalized.is_empty() || !normalized.split('/').all(is_valid_route_segment) {
        return Ok(None);
    }
    url.set_fragment(Some(&format!("/{normalized}")));
    Ok(Some(url.to_string()))
}

/// Port of `buildWebAuthCallbackUrl` (`src/lib/webPortal.ts:33`).
pub fn build_web_auth_callback_url(configured: Option<String>) -> Result<Option<String>, String> {
    let Some(mut url) = configured_portal_url(configured.as_deref()) else {
        return Ok(None);
    };
    url.set_path("/auth/callback");
    url.set_query(Some("flow=recovery"));
    url.set_fragment(None);
    Ok(Some(url.to_string()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_https_and_localhost_portal_urls() {
        assert_eq!(
            resolve_web_app_url(None).unwrap(),
            "https://resumoselect.vercel.app"
        );
        assert_eq!(
            build_web_portal_url(
                Some("https://resumoselect.vercel.app".into()),
                Some("/conta/planos/".into())
            )
            .unwrap()
            .as_deref(),
            Some("https://resumoselect.vercel.app/#/conta/planos")
        );
        assert_eq!(
            build_web_auth_callback_url(Some("http://localhost:5173".into()))
                .unwrap()
                .as_deref(),
            Some("http://localhost:5173/auth/callback?flow=recovery")
        );
        assert!(
            build_web_portal_url(Some("http://evil.com".into()), None)
                .unwrap()
                .is_none()
        );
    }
}
