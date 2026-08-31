use std::collections::HashMap;

use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine as _};
use ed25519_dalek::{Signature, VerifyingKey};
use serde::{Deserialize, Serialize};
use thiserror::Error;

pub const LICENSE_VERSION: u8 = 1;
pub const LICENSE_PRODUCT: &str = "resumoselect-pro";
pub const PRO_FEATURE: &str = "pro";
pub const LEGACY_LICENSE_PUBLIC_KEY_ID: &str = "rs-license-2026-01";
pub const LEGACY_LICENSE_PUBLIC_KEY: [u8; 32] = [
    228, 200, 10, 196, 205, 126, 198, 139, 224, 32, 75, 166, 17, 30, 195, 40, 124, 248, 47, 218,
    235, 180, 52, 62, 33, 14, 81, 5, 119, 76, 239, 159,
];
pub const LICENSE_PUBLIC_KEY_ID: &str = "rs-license-2026-hotmail-01";
pub const LICENSE_PUBLIC_KEY: [u8; 32] = [
    81, 215, 10, 15, 81, 150, 211, 99, 29, 137, 99, 200, 202, 212, 101, 178, 197, 250, 26, 205, 51,
    212, 185, 233, 168, 106, 151, 102, 179, 53, 109, 116,
];

pub fn embedded_public_keys() -> HashMap<String, [u8; 32]> {
    HashMap::from([
        (
            LEGACY_LICENSE_PUBLIC_KEY_ID.to_string(),
            LEGACY_LICENSE_PUBLIC_KEY,
        ),
        (LICENSE_PUBLIC_KEY_ID.to_string(), LICENSE_PUBLIC_KEY),
    ])
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum LicenseSource {
    Trial,
    Subscription,
    Founder,
    Launch,
    Owner,
    Support,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct LicenseClaims {
    pub v: u8,
    pub kid: String,
    pub jti: String,
    pub sub: String,
    pub device_id: String,
    pub product: String,
    pub source: LicenseSource,
    pub features: Vec<String>,
    pub iat: i64,
    pub nbf: i64,
    pub exp: i64,
    pub server_time: i64,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct SignedLicense {
    payload: String,
    signature: String,
}

#[derive(Debug, Clone, Copy)]
pub struct LicenseValidationContext<'a> {
    pub expected_product: &'a str,
    pub expected_device_id: &'a str,
    pub now: i64,
    pub last_trusted_server_time: Option<i64>,
    pub last_seen_local_time: Option<i64>,
    pub allowed_clock_skew_seconds: i64,
}

#[derive(Debug, Error, PartialEq, Eq)]
pub enum LicenseError {
    #[error("licença inválida")]
    InvalidEnvelope,
    #[error("payload da licença inválido")]
    InvalidPayload,
    #[error("assinatura da licença inválida")]
    InvalidSignature,
    #[error("chave de licença desconhecida")]
    UnknownKey,
    #[error("versão de licença não suportada")]
    UnsupportedVersion,
    #[error("produto da licença não corresponde ao aplicativo")]
    WrongProduct,
    #[error("licença pertence a outro dispositivo")]
    WrongDevice,
    #[error("licença não concede o recurso Pro")]
    MissingFeature,
    #[error("licença ainda não é válida")]
    NotYetValid,
    #[error("licença expirada")]
    Expired,
    #[error("relógio local foi retrocedido")]
    ClockRollback,
    #[error("licença recebida é anterior ao último estado confiável")]
    StaleLicense,
}

pub fn verify_signed_license(
    envelope_json: &str,
    public_keys: &HashMap<String, [u8; 32]>,
    context: LicenseValidationContext<'_>,
) -> Result<LicenseClaims, LicenseError> {
    let claims = verify_license_authenticity(envelope_json, public_keys)?;
    validate_claims(&claims, context)?;
    Ok(claims)
}

pub(crate) fn verify_license_authenticity(
    envelope_json: &str,
    public_keys: &HashMap<String, [u8; 32]>,
) -> Result<LicenseClaims, LicenseError> {
    let envelope: SignedLicense =
        serde_json::from_str(envelope_json).map_err(|_| LicenseError::InvalidEnvelope)?;
    let payload = URL_SAFE_NO_PAD
        .decode(envelope.payload)
        .map_err(|_| LicenseError::InvalidPayload)?;
    let claims: LicenseClaims =
        serde_json::from_slice(&payload).map_err(|_| LicenseError::InvalidPayload)?;

    let public_key = public_keys
        .get(&claims.kid)
        .ok_or(LicenseError::UnknownKey)?;
    let verifying_key =
        VerifyingKey::from_bytes(public_key).map_err(|_| LicenseError::InvalidSignature)?;
    let signature_bytes = URL_SAFE_NO_PAD
        .decode(envelope.signature)
        .map_err(|_| LicenseError::InvalidSignature)?;
    let signature =
        Signature::from_slice(&signature_bytes).map_err(|_| LicenseError::InvalidSignature)?;
    verifying_key
        .verify_strict(&payload, &signature)
        .map_err(|_| LicenseError::InvalidSignature)?;
    Ok(claims)
}

pub(crate) fn validate_claims(
    claims: &LicenseClaims,
    context: LicenseValidationContext<'_>,
) -> Result<(), LicenseError> {
    let skew = context.allowed_clock_skew_seconds.max(0);

    if claims.v != LICENSE_VERSION {
        return Err(LicenseError::UnsupportedVersion);
    }
    if claims.product != context.expected_product {
        return Err(LicenseError::WrongProduct);
    }
    if claims.device_id != context.expected_device_id {
        return Err(LicenseError::WrongDevice);
    }
    if !claims.features.iter().any(|feature| feature == PRO_FEATURE) {
        return Err(LicenseError::MissingFeature);
    }
    if claims.jti.trim().is_empty()
        || claims.sub.trim().is_empty()
        || claims.kid.trim().is_empty()
        || claims.exp <= claims.nbf
        || claims.server_time < claims.iat
    {
        return Err(LicenseError::InvalidPayload);
    }
    if context.now.saturating_add(skew) < claims.nbf {
        return Err(LicenseError::NotYetValid);
    }
    if context.now > claims.exp.saturating_add(skew) {
        return Err(LicenseError::Expired);
    }

    if let Some(last_seen) = context.last_seen_local_time {
        if context.now.saturating_add(skew) < last_seen {
            return Err(LicenseError::ClockRollback);
        }
    }
    if let Some(last_trusted) = context.last_trusted_server_time {
        if claims.server_time.saturating_add(skew) < last_trusted {
            return Err(LicenseError::StaleLicense);
        }
    }

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use ed25519_dalek::{Signer, SigningKey};

    const KEY_ID: &str = "license-test-01";
    const DEVICE_ID: &str = "device-01";

    fn claims() -> LicenseClaims {
        LicenseClaims {
            v: LICENSE_VERSION,
            kid: KEY_ID.into(),
            jti: "license-01".into(),
            sub: "user-01".into(),
            device_id: DEVICE_ID.into(),
            product: LICENSE_PRODUCT.into(),
            source: LicenseSource::Trial,
            features: vec![PRO_FEATURE.into()],
            iat: 1_000,
            nbf: 1_000,
            exp: 2_000,
            server_time: 1_000,
        }
    }

    fn signing_key() -> SigningKey {
        SigningKey::from_bytes(&[7_u8; 32])
    }

    fn envelope(claims: &LicenseClaims, signing_key: &SigningKey) -> String {
        let payload = serde_json::to_vec(claims).unwrap();
        let signature = signing_key.sign(&payload);
        serde_json::json!({
            "payload": URL_SAFE_NO_PAD.encode(payload),
            "signature": URL_SAFE_NO_PAD.encode(signature.to_bytes()),
        })
        .to_string()
    }

    fn keys(signing_key: &SigningKey) -> HashMap<String, [u8; 32]> {
        HashMap::from([(KEY_ID.into(), signing_key.verifying_key().to_bytes())])
    }

    fn context(now: i64) -> LicenseValidationContext<'static> {
        LicenseValidationContext {
            expected_product: LICENSE_PRODUCT,
            expected_device_id: DEVICE_ID,
            now,
            last_trusted_server_time: None,
            last_seen_local_time: None,
            allowed_clock_skew_seconds: 30,
        }
    }

    #[test]
    fn verifies_a_valid_signed_license() {
        let signing_key = signing_key();
        let expected = claims();
        let verified = verify_signed_license(
            &envelope(&expected, &signing_key),
            &keys(&signing_key),
            context(1_500),
        )
        .unwrap();
        assert_eq!(verified, expected);
    }

    #[test]
    fn rejects_a_tampered_payload() {
        let signing_key = signing_key();
        let raw = envelope(&claims(), &signing_key);
        let mut parsed: serde_json::Value = serde_json::from_str(&raw).unwrap();
        parsed["payload"] = serde_json::Value::String(URL_SAFE_NO_PAD.encode(b"{}"));
        assert_eq!(
            verify_signed_license(&parsed.to_string(), &keys(&signing_key), context(1_500)),
            Err(LicenseError::InvalidPayload)
        );
    }

    #[test]
    fn rejects_wrong_product_device_or_missing_feature() {
        let signing_key = signing_key();
        let public_keys = keys(&signing_key);

        let mut wrong_product = claims();
        wrong_product.product = "other-product".into();
        assert_eq!(
            verify_signed_license(
                &envelope(&wrong_product, &signing_key),
                &public_keys,
                context(1_500)
            ),
            Err(LicenseError::WrongProduct)
        );

        let mut wrong_device = claims();
        wrong_device.device_id = "device-02".into();
        assert_eq!(
            verify_signed_license(
                &envelope(&wrong_device, &signing_key),
                &public_keys,
                context(1_500)
            ),
            Err(LicenseError::WrongDevice)
        );

        let mut missing_feature = claims();
        missing_feature.features.clear();
        assert_eq!(
            verify_signed_license(
                &envelope(&missing_feature, &signing_key),
                &public_keys,
                context(1_500)
            ),
            Err(LicenseError::MissingFeature)
        );
    }

    #[test]
    fn enforces_validity_window_and_clock_rollback() {
        let signing_key = signing_key();
        let public_keys = keys(&signing_key);
        let signed = envelope(&claims(), &signing_key);

        assert_eq!(
            verify_signed_license(&signed, &public_keys, context(900)),
            Err(LicenseError::NotYetValid)
        );
        assert_eq!(
            verify_signed_license(&signed, &public_keys, context(2_031)),
            Err(LicenseError::Expired)
        );

        let mut rollback_context = context(1_500);
        rollback_context.last_seen_local_time = Some(1_600);
        assert_eq!(
            verify_signed_license(&signed, &public_keys, rollback_context),
            Err(LicenseError::ClockRollback)
        );
    }

    #[test]
    fn rejects_unknown_or_stale_signing_key_state() {
        let signing_key = signing_key();
        let signed = envelope(&claims(), &signing_key);
        assert_eq!(
            verify_signed_license(&signed, &HashMap::new(), context(1_500)),
            Err(LicenseError::UnknownKey)
        );

        let mut stale_context = context(1_700);
        stale_context.last_trusted_server_time = Some(1_100);
        assert_eq!(
            verify_signed_license(&signed, &keys(&signing_key), stale_context),
            Err(LicenseError::StaleLicense)
        );
    }

    #[test]
    fn separates_server_freshness_from_the_local_clock_floor() {
        let signing_key = signing_key();
        let signed = envelope(&claims(), &signing_key);

        let mut valid_offline_context = context(1_700);
        valid_offline_context.last_trusted_server_time = Some(1_000);
        valid_offline_context.last_seen_local_time = Some(1_650);
        assert!(verify_signed_license(&signed, &keys(&signing_key), valid_offline_context).is_ok());

        let mut rollback_context = context(1_600);
        rollback_context.last_trusted_server_time = Some(1_000);
        rollback_context.last_seen_local_time = Some(1_700);
        assert_eq!(
            verify_signed_license(&signed, &keys(&signing_key), rollback_context),
            Err(LicenseError::ClockRollback)
        );
    }

    #[test]
    fn exposes_the_expected_embedded_public_key() {
        let keys = embedded_public_keys();
        assert_eq!(keys.len(), 2);
        assert_eq!(
            keys.get(LEGACY_LICENSE_PUBLIC_KEY_ID),
            Some(&LEGACY_LICENSE_PUBLIC_KEY)
        );
        assert_eq!(keys.get(LICENSE_PUBLIC_KEY_ID), Some(&LICENSE_PUBLIC_KEY));
    }
}
