use std::{
    collections::HashMap,
    time::{SystemTime, UNIX_EPOCH},
};

use serde::{Deserialize, Serialize};
use tauri::WebviewWindow;

use crate::{
    license::{
        embedded_public_keys, validate_claims, verify_license_authenticity, verify_signed_license,
        LicenseClaims, LicenseError, LicenseSource, LicenseValidationContext, LICENSE_PRODUCT,
    },
    secure_storage,
};

const ALLOWED_CLOCK_SKEW_SECONDS: i64 = 300;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct StoredLicense {
    envelope: String,
    last_server_time: i64,
    last_seen_local_time: i64,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct TrustedTimes {
    last_server_time: i64,
    last_seen_local_time: i64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum LicenseStatusState {
    Missing,
    Valid,
    Expired,
    ClockRollback,
    Invalid,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PublicLicenseClaims {
    version: u8,
    key_id: String,
    license_id: String,
    user_id: String,
    device_id: String,
    product: String,
    source: LicenseSource,
    features: Vec<String>,
    issued_at: i64,
    not_before: i64,
    expires_at: i64,
    server_time: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LicenseStatus {
    status: LicenseStatusState,
    #[serde(skip_serializing_if = "Option::is_none")]
    claims: Option<PublicLicenseClaims>,
}

fn ensure_main_window(window: &WebviewWindow) -> Result<(), String> {
    if window.label() == "main" {
        Ok(())
    } else {
        Err("license_window_not_allowed".to_string())
    }
}

fn current_unix_seconds() -> Result<i64, String> {
    let seconds = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|_| "license_system_clock_invalid".to_string())?
        .as_secs();
    i64::try_from(seconds).map_err(|_| "license_system_clock_invalid".to_string())
}

fn parse_stored_license(raw: &str) -> Result<StoredLicense, String> {
    serde_json::from_str(raw).map_err(|_| "license_cache_invalid".to_string())
}

fn load_stored_license() -> Result<Option<StoredLicense>, String> {
    secure_storage::load_license_cache()?
        .map(|raw| parse_stored_license(&raw))
        .transpose()
}

fn load_trusted_times() -> Result<Option<TrustedTimes>, String> {
    secure_storage::load_license_trust()?
        .map(|raw| serde_json::from_str(&raw).map_err(|_| "license_trust_invalid".to_string()))
        .transpose()
}

fn merge_trusted_times(
    stored: Option<&StoredLicense>,
    trust: Option<TrustedTimes>,
) -> Option<TrustedTimes> {
    match (stored, trust) {
        (Some(stored), Some(trust)) => Some(TrustedTimes {
            last_server_time: stored.last_server_time.max(trust.last_server_time),
            last_seen_local_time: stored.last_seen_local_time.max(trust.last_seen_local_time),
        }),
        (Some(stored), None) => Some(TrustedTimes {
            last_server_time: stored.last_server_time,
            last_seen_local_time: stored.last_seen_local_time,
        }),
        (None, trust) => trust,
    }
}

fn validation_context<'a>(
    device_id: &'a str,
    now: i64,
    trust: Option<TrustedTimes>,
) -> LicenseValidationContext<'a> {
    LicenseValidationContext {
        expected_product: LICENSE_PRODUCT,
        expected_device_id: device_id,
        now,
        last_trusted_server_time: trust.map(|record| record.last_server_time),
        last_seen_local_time: trust.map(|record| record.last_seen_local_time),
        allowed_clock_skew_seconds: ALLOWED_CLOCK_SKEW_SECONDS,
    }
}

fn validate_envelope(
    envelope: &str,
    device_id: &str,
    now: i64,
    trust: Option<TrustedTimes>,
    public_keys: &HashMap<String, [u8; 32]>,
) -> Result<LicenseClaims, LicenseError> {
    verify_signed_license(
        envelope,
        public_keys,
        validation_context(device_id, now, trust),
    )
}

fn valid_status(claims: &LicenseClaims) -> LicenseStatus {
    LicenseStatus {
        status: LicenseStatusState::Valid,
        claims: Some(PublicLicenseClaims {
            version: claims.v,
            key_id: claims.kid.clone(),
            license_id: claims.jti.clone(),
            user_id: claims.sub.clone(),
            device_id: claims.device_id.clone(),
            product: claims.product.clone(),
            source: claims.source.clone(),
            features: claims.features.clone(),
            issued_at: claims.iat,
            not_before: claims.nbf,
            expires_at: claims.exp,
            server_time: claims.server_time,
        }),
    }
}

fn error_status(error: LicenseError) -> LicenseStatus {
    let status = match error {
        LicenseError::Expired => LicenseStatusState::Expired,
        LicenseError::ClockRollback => LicenseStatusState::ClockRollback,
        _ => LicenseStatusState::Invalid,
    };
    LicenseStatus {
        status,
        claims: None,
    }
}

fn error_code(error: &LicenseError) -> &'static str {
    match error {
        LicenseError::Expired => "expired",
        LicenseError::NotYetValid => "not_yet_valid",
        LicenseError::ClockRollback => "clock_rollback",
        LicenseError::InvalidEnvelope => "invalid_envelope",
        LicenseError::InvalidPayload => "invalid_payload",
        LicenseError::InvalidSignature => "invalid_signature",
        LicenseError::UnknownKey => "unknown_key",
        LicenseError::UnsupportedVersion => "unsupported_version",
        LicenseError::WrongProduct => "wrong_product",
        LicenseError::WrongDevice => "wrong_device",
        LicenseError::MissingFeature => "missing_feature",
        LicenseError::StaleLicense => "stale_license",
    }
}

fn store_verified_license(
    envelope: &str,
    claims: &LicenseClaims,
    now: i64,
    previous: Option<&StoredLicense>,
    previous_trust: Option<TrustedTimes>,
    reset_local_clock_floor: bool,
) -> Result<(), String> {
    let previous_times = merge_trusted_times(previous, previous_trust);
    let trust = next_trusted_times(
        previous_times,
        claims.server_time,
        now,
        reset_local_clock_floor,
    );
    let stored = StoredLicense {
        envelope: envelope.to_string(),
        last_server_time: trust.last_server_time,
        last_seen_local_time: trust.last_seen_local_time,
    };
    let serialized_trust =
        serde_json::to_string(&trust).map_err(|_| "license_trust_serialize_failed".to_string())?;
    secure_storage::store_license_trust(&serialized_trust)?;
    let serialized =
        serde_json::to_string(&stored).map_err(|_| "license_cache_serialize_failed".to_string())?;
    secure_storage::store_license_cache(&serialized)
}

fn next_trusted_times(
    previous_times: Option<TrustedTimes>,
    server_time: i64,
    now: i64,
    reset_local_clock_floor: bool,
) -> TrustedTimes {
    TrustedTimes {
        last_server_time: previous_times
            .map(|record| record.last_server_time)
            .unwrap_or(server_time)
            .max(server_time),
        last_seen_local_time: if reset_local_clock_floor {
            now.max(server_time)
        } else {
            previous_times
                .map(|record| record.last_seen_local_time)
                .unwrap_or(now)
                .max(now)
                .max(server_time)
        },
    }
}

fn validate_for_install(
    envelope: &str,
    device_id: &str,
    now: i64,
    trust: Option<TrustedTimes>,
    public_keys: &HashMap<String, [u8; 32]>,
) -> Result<(LicenseClaims, bool), LicenseError> {
    let claims = verify_license_authenticity(envelope, public_keys)?;
    let clock_rollback = trust.is_some_and(|trusted| {
        now.saturating_add(ALLOWED_CLOCK_SKEW_SECONDS) < trusted.last_seen_local_time
    });

    if !clock_rollback {
        validate_claims(&claims, validation_context(device_id, now, trust))?;
        return Ok((claims, false));
    }

    let previous_server_time = trust
        .map(|trusted| trusted.last_server_time)
        .unwrap_or_default();
    if claims.server_time <= previous_server_time {
        return Err(LicenseError::ClockRollback);
    }

    validate_claims(
        &claims,
        LicenseValidationContext {
            expected_product: LICENSE_PRODUCT,
            expected_device_id: device_id,
            now: claims.server_time,
            last_trusted_server_time: trust.map(|trusted| trusted.last_server_time),
            last_seen_local_time: None,
            allowed_clock_skew_seconds: ALLOWED_CLOCK_SKEW_SECONDS,
        },
    )?;
    Ok((claims, true))
}

fn evaluate_cached_license(now: i64, update_clock_floor: bool) -> Result<LicenseStatus, String> {
    let Some(mut stored) = load_stored_license()? else {
        return Ok(LicenseStatus {
            status: LicenseStatusState::Missing,
            claims: None,
        });
    };
    let persisted_trust = load_trusted_times()?;
    let trust = merge_trusted_times(Some(&stored), persisted_trust);
    let device_id = secure_storage::installation_device_hash()?;
    match validate_envelope(
        &stored.envelope,
        &device_id,
        now,
        trust,
        &embedded_public_keys(),
    ) {
        Ok(claims) => {
            if update_clock_floor {
                let updated_trust = TrustedTimes {
                    last_server_time: trust
                        .map(|record| record.last_server_time)
                        .unwrap_or(claims.server_time)
                        .max(claims.server_time),
                    last_seen_local_time: trust
                        .map(|record| record.last_seen_local_time)
                        .unwrap_or(now)
                        .max(now),
                };
                stored.last_server_time = updated_trust.last_server_time;
                stored.last_seen_local_time = updated_trust.last_seen_local_time;
                let serialized_trust = serde_json::to_string(&updated_trust)
                    .map_err(|_| "license_trust_serialize_failed".to_string())?;
                secure_storage::store_license_trust(&serialized_trust)?;
                let serialized = serde_json::to_string(&stored)
                    .map_err(|_| "license_cache_serialize_failed".to_string())?;
                secure_storage::store_license_cache(&serialized)?;
            }
            Ok(valid_status(&claims))
        }
        Err(error) => Ok(error_status(error)),
    }
}

#[cfg(test)]
fn require_valid_status(status: LicenseStatus) -> Result<(), String> {
    match status.status {
        LicenseStatusState::Valid => Ok(()),
        LicenseStatusState::Missing => Err("license_access_denied:missing".to_string()),
        LicenseStatusState::Expired => Err("license_access_denied:expired".to_string()),
        LicenseStatusState::ClockRollback => {
            Err("license_access_denied:clock_rollback".to_string())
        }
        LicenseStatusState::Invalid => Err("license_access_denied:invalid".to_string()),
    }
}

pub(crate) fn require_valid_license() -> Result<(), String> {
    // ResumoSelect is 100% free and open source under the MIT License.
    // All local capture, editing, library, backup, and export capabilities remain unlocked.
    Ok(())
}

#[tauri::command]
pub fn install_signed_license(
    window: WebviewWindow,
    envelope_json: String,
) -> Result<LicenseStatus, String> {
    ensure_main_window(&window)?;
    let now = current_unix_seconds()?;
    let previous = load_stored_license()?;
    let persisted_trust = load_trusted_times()?;
    let trust = merge_trusted_times(previous.as_ref(), persisted_trust);
    let device_id = secure_storage::installation_device_hash()?;
    let (claims, reset_local_clock_floor) = validate_for_install(
        &envelope_json,
        &device_id,
        now,
        trust,
        &embedded_public_keys(),
    )
    .map_err(|error| format!("license_install_rejected:{}", error_code(&error)))?;
    store_verified_license(
        &envelope_json,
        &claims,
        now,
        previous.as_ref(),
        persisted_trust,
        reset_local_clock_floor,
    )?;
    Ok(valid_status(&claims))
}

#[tauri::command]
pub fn verify_license(
    window: WebviewWindow,
    envelope_json: String,
) -> Result<LicenseStatus, String> {
    ensure_main_window(&window)?;
    let now = current_unix_seconds()?;
    let previous = load_stored_license()?;
    let persisted_trust = load_trusted_times()?;
    let trust = merge_trusted_times(previous.as_ref(), persisted_trust);
    let device_id = secure_storage::installation_device_hash()?;
    Ok(
        match validate_envelope(
            &envelope_json,
            &device_id,
            now,
            trust,
            &embedded_public_keys(),
        ) {
            Ok(claims) => valid_status(&claims),
            Err(error) => error_status(error),
        },
    )
}

#[tauri::command]
pub fn get_license_status(window: WebviewWindow) -> Result<LicenseStatus, String> {
    ensure_main_window(&window)?;
    evaluate_cached_license(current_unix_seconds()?, true)
}

#[tauri::command]
pub fn clear_license(window: WebviewWindow) -> Result<(), String> {
    ensure_main_window(&window)?;
    secure_storage::clear_license_cache()
}

#[cfg(test)]
mod tests {
    use super::*;
    use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine as _};
    use ed25519_dalek::{Signer, SigningKey};

    fn signed_envelope(signing_key: &SigningKey, claims: &LicenseClaims) -> String {
        let payload = serde_json::to_vec(claims).unwrap();
        serde_json::json!({
            "payload": URL_SAFE_NO_PAD.encode(&payload),
            "signature": URL_SAFE_NO_PAD.encode(signing_key.sign(&payload).to_bytes()),
        })
        .to_string()
    }

    fn claims(key_id: &str) -> LicenseClaims {
        LicenseClaims {
            v: 1,
            kid: key_id.to_string(),
            jti: "license-01".to_string(),
            sub: "user-01".to_string(),
            device_id: "device-01".to_string(),
            product: LICENSE_PRODUCT.to_string(),
            source: LicenseSource::Trial,
            features: vec!["pro".to_string()],
            iat: 1_000,
            nbf: 1_000,
            exp: 700_000,
            server_time: 1_000,
        }
    }

    #[test]
    fn validates_and_builds_a_monotonic_cache_record() {
        let signing_key = SigningKey::from_bytes(&[9_u8; 32]);
        let key_id = "test-key";
        let keys = HashMap::from([(key_id.to_string(), signing_key.verifying_key().to_bytes())]);
        let envelope = signed_envelope(&signing_key, &claims(key_id));
        let previous = StoredLicense {
            envelope: envelope.clone(),
            last_server_time: 900,
            last_seen_local_time: 1_200,
        };
        let verified = validate_envelope(
            &envelope,
            "device-01",
            1_300,
            merge_trusted_times(Some(&previous), None),
            &keys,
        )
        .unwrap();
        let next = StoredLicense {
            envelope,
            last_server_time: previous.last_server_time.max(verified.server_time),
            last_seen_local_time: previous
                .last_seen_local_time
                .max(1_300)
                .max(verified.server_time),
        };
        assert_eq!(next.last_server_time, 1_000);
        assert_eq!(next.last_seen_local_time, 1_300);
    }

    #[test]
    fn maps_normal_license_failures_to_non_throwing_statuses() {
        let expired = error_status(LicenseError::Expired);
        assert_eq!(expired.status, LicenseStatusState::Expired);

        let invalid = error_status(LicenseError::InvalidSignature);
        assert_eq!(invalid.status, LicenseStatusState::Invalid);
        assert_eq!(
            error_code(&LicenseError::InvalidSignature),
            "invalid_signature"
        );
    }

    #[test]
    fn rejects_a_clock_rollback_without_marking_the_cached_license_stale() {
        let signing_key = SigningKey::from_bytes(&[11_u8; 32]);
        let key_id = "test-key";
        let keys = HashMap::from([(key_id.to_string(), signing_key.verifying_key().to_bytes())]);
        let envelope = signed_envelope(&signing_key, &claims(key_id));
        let stored = StoredLicense {
            envelope: envelope.clone(),
            last_server_time: 1_000,
            last_seen_local_time: 2_000,
        };
        assert_eq!(
            validate_envelope(
                &envelope,
                "device-01",
                1_000,
                merge_trusted_times(Some(&stored), None),
                &keys,
            ),
            Err(LicenseError::ClockRollback)
        );
    }

    #[test]
    fn a_newer_server_signed_license_repairs_clock_rollback() {
        let signing_key = SigningKey::from_bytes(&[13_u8; 32]);
        let key_id = "test-key";
        let keys = HashMap::from([(key_id.to_string(), signing_key.verifying_key().to_bytes())]);
        let trust = TrustedTimes {
            last_server_time: 1_000,
            last_seen_local_time: 5_000,
        };

        let old_envelope = signed_envelope(&signing_key, &claims(key_id));
        assert_eq!(
            validate_for_install(&old_envelope, "device-01", 1_000, Some(trust), &keys),
            Err(LicenseError::ClockRollback)
        );

        let mut newer_claims = claims(key_id);
        newer_claims.jti = "license-02".to_string();
        newer_claims.server_time = 3_000;
        let newer_envelope = signed_envelope(&signing_key, &newer_claims);
        let (verified, reset_floor) =
            validate_for_install(&newer_envelope, "device-01", 1_000, Some(trust), &keys).unwrap();
        assert_eq!(verified.jti, "license-02");
        assert!(reset_floor);

        let repaired = next_trusted_times(Some(trust), verified.server_time, 1_000, reset_floor);
        assert_eq!(repaired.last_server_time, 3_000);
        assert_eq!(repaired.last_seen_local_time, 3_000);
    }

    #[test]
    fn a_separate_trust_anchor_survives_license_cache_removal() {
        let trust = TrustedTimes {
            last_server_time: 5_000,
            last_seen_local_time: 6_000,
        };
        assert_eq!(
            merge_trusted_times(None, Some(trust))
                .unwrap()
                .last_server_time,
            5_000
        );
        assert_eq!(
            merge_trusted_times(None, Some(trust))
                .unwrap()
                .last_seen_local_time,
            6_000
        );
    }

    #[test]
    fn privileged_operations_require_a_current_valid_status() {
        let valid = LicenseStatus {
            status: LicenseStatusState::Valid,
            claims: None,
        };
        assert!(require_valid_status(valid).is_ok());

        for (status, expected) in [
            (LicenseStatusState::Missing, "license_access_denied:missing"),
            (LicenseStatusState::Expired, "license_access_denied:expired"),
            (
                LicenseStatusState::ClockRollback,
                "license_access_denied:clock_rollback",
            ),
            (LicenseStatusState::Invalid, "license_access_denied:invalid"),
        ] {
            assert_eq!(
                require_valid_status(LicenseStatus {
                    status,
                    claims: None
                }),
                Err(expected.to_string())
            );
        }
    }
}
