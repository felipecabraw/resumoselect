use std::fmt::Write as _;

use keyring::{Entry, Error as KeyringError};
use serde::Serialize;
use sha2::{Digest, Sha256};
use uuid::Uuid;

const SERVICE: &str = "com.resumoselect.desktop";
const AUTH_SESSION_ENTRY: &str = "supabase-auth-session";
const LICENSE_CACHE_ENTRY: &str = "commercial-license-cache";
const LICENSE_TRUST_ENTRY: &str = "commercial-license-trust";
const INSTALLATION_SECRET_ENTRY: &str = "installation-secret";
const MAX_AUTH_SESSION_BYTES: usize = 16 * 1024;
const MAX_LICENSE_BYTES: usize = 16 * 1024;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InstallationIdentity {
    device_hash: String,
}

fn entry(name: &str) -> Result<Entry, String> {
    Entry::new(SERVICE, name).map_err(|error| format!("secure_storage_unavailable:{error}"))
}

fn store(name: &str, value: &str, max_bytes: usize) -> Result<(), String> {
    if value.is_empty() || value.len() > max_bytes {
        return Err("secure_value_invalid".into());
    }
    entry(name)?
        .set_password(value)
        .map_err(|error| format!("secure_storage_write_failed:{error}"))
}

fn load(name: &str) -> Result<Option<String>, String> {
    match entry(name)?.get_password() {
        Ok(value) => Ok(Some(value)),
        Err(KeyringError::NoEntry) => Ok(None),
        Err(error) => Err(format!("secure_storage_read_failed:{error}")),
    }
}

fn clear(name: &str) -> Result<(), String> {
    match entry(name)?.delete_credential() {
        Ok(()) | Err(KeyringError::NoEntry) => Ok(()),
        Err(error) => Err(format!("secure_storage_delete_failed:{error}")),
    }
}

#[tauri::command]
pub fn store_auth_session(session_json: String) -> Result<(), String> {
    store(AUTH_SESSION_ENTRY, &session_json, MAX_AUTH_SESSION_BYTES)
}

#[tauri::command]
pub fn load_auth_session() -> Result<Option<String>, String> {
    load(AUTH_SESSION_ENTRY)
}

#[tauri::command]
pub fn clear_auth_session() -> Result<(), String> {
    clear(AUTH_SESSION_ENTRY)
}

pub(crate) fn store_license_cache(license_json: &str) -> Result<(), String> {
    store(LICENSE_CACHE_ENTRY, license_json, MAX_LICENSE_BYTES)
}

pub(crate) fn load_license_cache() -> Result<Option<String>, String> {
    load(LICENSE_CACHE_ENTRY)
}

pub(crate) fn clear_license_cache() -> Result<(), String> {
    clear(LICENSE_CACHE_ENTRY)
}

pub(crate) fn store_license_trust(trust_json: &str) -> Result<(), String> {
    store(LICENSE_TRUST_ENTRY, trust_json, MAX_LICENSE_BYTES)
}

pub(crate) fn load_license_trust() -> Result<Option<String>, String> {
    load(LICENSE_TRUST_ENTRY)
}

#[tauri::command]
pub fn get_installation_identity() -> Result<InstallationIdentity, String> {
    Ok(InstallationIdentity {
        device_hash: installation_device_hash()?,
    })
}

pub(crate) fn installation_device_hash() -> Result<String, String> {
    let secret = match load(INSTALLATION_SECRET_ENTRY)? {
        Some(secret) => secret,
        None => {
            let secret = Uuid::new_v4().to_string();
            store(INSTALLATION_SECRET_ENTRY, &secret, 128)?;
            secret
        }
    };

    Ok(sha256_hex(secret.as_bytes()))
}

fn sha256_hex(value: &[u8]) -> String {
    Sha256::digest(value)
        .iter()
        .fold(String::with_capacity(64), |mut output, byte| {
            write!(&mut output, "{byte:02x}").expect("writing to a String cannot fail");
            output
        })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn installation_hash_is_lowercase_sha256() {
        let value = sha256_hex(b"installation-secret");
        assert_eq!(value.len(), 64);
        assert!(value
            .chars()
            .all(|character| character.is_ascii_digit() || ('a'..='f').contains(&character)));
    }

    #[test]
    fn rejects_empty_or_oversized_secrets_before_touching_keyring() {
        assert_eq!(
            store(AUTH_SESSION_ENTRY, "", MAX_AUTH_SESSION_BYTES),
            Err("secure_value_invalid".into())
        );
        let oversized = "x".repeat(MAX_LICENSE_BYTES + 1);
        assert_eq!(
            store(LICENSE_CACHE_ENTRY, &oversized, MAX_LICENSE_BYTES),
            Err("secure_value_invalid".into())
        );
    }
}
