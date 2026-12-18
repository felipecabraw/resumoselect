//! The Rust port of `src/lib/authRecovery.ts`.

#![forbid(unsafe_code)]

use serde_json::json;

/// Port of `validatePasswordChange` (`src/lib/authRecovery.ts:6`).
pub fn validate_password_change(
    password: String,
    confirmation: String,
) -> Result<Option<serde_json::Value>, String> {
    if password.encode_utf16().count() < 8 {
        return Ok(Some(json!({
            "code": "invalid_password",
            "message": "A senha precisa ter pelo menos 8 caracteres."
        })));
    }
    if password != confirmation {
        return Ok(Some(json!({
            "code": "password_mismatch",
            "message": "As senhas não coincidem."
        })));
    }
    Ok(None)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validates_utf16_length_and_confirmation() {
        assert!(
            validate_password_change("1234567".into(), "1234567".into())
                .unwrap()
                .is_some()
        );
        assert!(
            validate_password_change("12345678".into(), "87654321".into())
                .unwrap()
                .is_some()
        );
        assert!(
            validate_password_change("12345678".into(), "12345678".into())
                .unwrap()
                .is_none()
        );
        // 4 emojis = 8 UTF-16 code units in JS
        assert!(
            validate_password_change("😀😀😀😀".into(), "😀😀😀😀".into())
                .unwrap()
                .is_none()
        );
    }
}
