//! The Rust port of `src/lib/textNormalization.ts`.

#![forbid(unsafe_code)]

use std::sync::LazyLock;

use regex::Regex;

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

/// Pure Rust implementation of `normalizeTextFlow`.
pub fn normalize_text_flow_str(value: &str) -> String {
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

/// Port of `normalizeTextFlow` (`src/lib/textNormalization.ts:40`).
pub fn normalize_text_flow(value: String) -> Result<serde_json::Value, String> {
    Ok(serde_json::Value::String(normalize_text_flow_str(&value)))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn joins_hyphenated_words_and_preserves_lists_and_paragraphs() {
        let input = "Texto jurí-\ndico em duas\nlinhas.\n\n- item um\n- item dois";
        assert_eq!(
            normalize_text_flow_str(input),
            "Texto jurídico em duas linhas.\n\n- item um\n- item dois"
        );
    }

    #[test]
    fn handles_empty_and_whitespace_only() {
        assert_eq!(normalize_text_flow_str("  \t\r\n  "), "");
    }
}
