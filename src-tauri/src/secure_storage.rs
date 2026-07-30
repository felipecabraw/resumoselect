use std::fmt::Write as _;

use keyring::{Entry, Error as KeyringError};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use uuid::Uuid;

const SERVICE: &str = "com.resumoselect.desktop";
const AUTH_SESSION_ENTRY: &str = "supabase-auth-session";
const AUTH_SESSION_MANIFEST_ENTRY: &str = "supabase-auth-session-manifest";
const AUTH_SESSION_CHUNK_PREFIX: &str = "supabase-auth-session-chunk";
const LICENSE_CACHE_ENTRY: &str = "commercial-license-cache";
const LICENSE_TRUST_ENTRY: &str = "commercial-license-trust";
const INSTALLATION_SECRET_ENTRY: &str = "installation-secret";
const MAX_AUTH_SESSION_BYTES: usize = 16 * 1024;
const MAX_AUTH_SESSION_CHUNKS: usize = 32;
// Windows Credential Manager accepts at most 2,560 bytes per credential blob.
// keyring stores passwords as UTF-16 on Windows, so 1,000 code units leaves a
// conservative margin while remaining portable across the other backends.
const MAX_AUTH_CHUNK_UTF16_UNITS: usize = 1_000;
const MAX_AUTH_MANIFEST_BYTES: usize = 1_024;
const MAX_LICENSE_BYTES: usize = 16 * 1024;
const AUTH_SESSION_MANIFEST_VERSION: u8 = 1;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InstallationIdentity {
    device_hash: String,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct AuthSessionManifest {
    version: u8,
    generation: String,
    chunks: usize,
    sha256: String,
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
    if session_json.is_empty() || session_json.len() > MAX_AUTH_SESSION_BYTES {
        return Err("secure_value_invalid".into());
    }

    let chunks = split_auth_session(&session_json)?;
    let generation = Uuid::new_v4().simple().to_string();
    let previous_manifest = load(AUTH_SESSION_MANIFEST_ENTRY)?
        .and_then(|serialized| parse_auth_manifest(&serialized).ok());

    for (index, chunk) in chunks.iter().enumerate() {
        if let Err(error) = store(
            &auth_chunk_entry(&generation, index),
            chunk,
            MAX_AUTH_SESSION_BYTES,
        ) {
            clear_auth_chunks(&AuthSessionManifest {
                version: AUTH_SESSION_MANIFEST_VERSION,
                generation,
                chunks: index,
                sha256: String::new(),
            })
            .ok();
            return Err(error);
        }
    }

    let manifest = AuthSessionManifest {
        version: AUTH_SESSION_MANIFEST_VERSION,
        generation,
        chunks: chunks.len(),
        sha256: sha256_hex(session_json.as_bytes()),
    };
    let serialized_manifest = serde_json::to_string(&manifest)
        .map_err(|error| format!("secure_storage_write_failed:{error}"))?;

    if let Err(error) = store(
        AUTH_SESSION_MANIFEST_ENTRY,
        &serialized_manifest,
        MAX_AUTH_MANIFEST_BYTES,
    ) {
        clear_auth_chunks(&manifest).ok();
        return Err(error);
    }

    // The manifest is committed last. Readers therefore observe either the
    // complete previous generation or the complete new generation.
    if let Some(previous) = previous_manifest {
        if previous.generation != manifest.generation {
            clear_auth_chunks(&previous).ok();
        }
    }
    clear(AUTH_SESSION_ENTRY).ok();
    Ok(())
}

#[tauri::command]
pub fn load_auth_session() -> Result<Option<String>, String> {
    let Some(serialized_manifest) = load(AUTH_SESSION_MANIFEST_ENTRY)? else {
        // Backward compatibility for credentials written before chunking.
        return load(AUTH_SESSION_ENTRY);
    };
    let manifest = parse_auth_manifest(&serialized_manifest)?;
    let mut session = String::new();

    for index in 0..manifest.chunks {
        let chunk = load(&auth_chunk_entry(&manifest.generation, index))?
            .ok_or_else(|| "secure_storage_read_failed:auth_session_chunk_missing".to_string())?;
        session.push_str(&chunk);
    }

    if session.is_empty()
        || session.len() > MAX_AUTH_SESSION_BYTES
        || sha256_hex(session.as_bytes()) != manifest.sha256
    {
        return Err("secure_storage_read_failed:auth_session_integrity".into());
    }

    Ok(Some(session))
}

#[tauri::command]
pub fn clear_auth_session() -> Result<(), String> {
    let manifest = load(AUTH_SESSION_MANIFEST_ENTRY)?
        .and_then(|serialized| parse_auth_manifest(&serialized).ok());
    let chunk_result = manifest.as_ref().map(clear_auth_chunks).unwrap_or(Ok(()));
    let manifest_result = clear(AUTH_SESSION_MANIFEST_ENTRY);
    let legacy_result = clear(AUTH_SESSION_ENTRY);

    chunk_result?;
    manifest_result?;
    legacy_result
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

fn split_auth_session(value: &str) -> Result<Vec<String>, String> {
    let mut chunks = Vec::new();
    let mut current = String::new();
    let mut current_utf16_units = 0;

    for character in value.chars() {
        let character_units = character.len_utf16();
        if current_utf16_units + character_units > MAX_AUTH_CHUNK_UTF16_UNITS {
            chunks.push(std::mem::take(&mut current));
            current_utf16_units = 0;
        }
        current.push(character);
        current_utf16_units += character_units;
    }
    if !current.is_empty() {
        chunks.push(current);
    }

    if chunks.is_empty() || chunks.len() > MAX_AUTH_SESSION_CHUNKS {
        return Err("secure_value_invalid".into());
    }
    Ok(chunks)
}

fn auth_chunk_entry(generation: &str, index: usize) -> String {
    format!("{AUTH_SESSION_CHUNK_PREFIX}-{generation}-{index}")
}

fn parse_auth_manifest(serialized: &str) -> Result<AuthSessionManifest, String> {
    let manifest: AuthSessionManifest = serde_json::from_str(serialized)
        .map_err(|error| format!("secure_storage_read_failed:{error}"))?;
    if manifest.version != AUTH_SESSION_MANIFEST_VERSION
        || manifest.chunks == 0
        || manifest.chunks > MAX_AUTH_SESSION_CHUNKS
        || Uuid::parse_str(&manifest.generation).is_err()
        || manifest.sha256.len() != 64
        || !manifest
            .sha256
            .chars()
            .all(|character| character.is_ascii_hexdigit())
    {
        return Err("secure_storage_read_failed:auth_session_manifest".into());
    }
    Ok(manifest)
}

fn clear_auth_chunks(manifest: &AuthSessionManifest) -> Result<(), String> {
    let mut first_error = None;
    for index in 0..manifest.chunks {
        if let Err(error) = clear(&auth_chunk_entry(&manifest.generation, index)) {
            first_error.get_or_insert(error);
        }
    }
    first_error.map_or(Ok(()), Err)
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

    #[test]
    fn splits_large_auth_sessions_below_the_windows_credential_limit() {
        let value = format!(
            "{{\"access_token\":\"{}\",\"user\":\"João 😀\"}}",
            "token".repeat(900)
        );
        let chunks = split_auth_session(&value).expect("session should be chunked");

        assert!(chunks.len() > 1);
        assert!(chunks
            .iter()
            .all(|chunk| chunk.encode_utf16().count() <= MAX_AUTH_CHUNK_UTF16_UNITS));
        assert_eq!(chunks.concat(), value);
    }

    #[test]
    fn validates_versioned_auth_session_manifests() {
        let manifest = AuthSessionManifest {
            version: AUTH_SESSION_MANIFEST_VERSION,
            generation: Uuid::new_v4().simple().to_string(),
            chunks: 3,
            sha256: sha256_hex(b"session"),
        };
        let serialized = serde_json::to_string(&manifest).expect("manifest should serialize");
        let parsed = parse_auth_manifest(&serialized).expect("manifest should parse");

        assert_eq!(parsed.generation, manifest.generation);
        assert_eq!(parsed.chunks, 3);
    }
}
