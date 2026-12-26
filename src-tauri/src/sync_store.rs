use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};

use rusqlite::{params, Connection, OptionalExtension, Transaction, TransactionBehavior};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager, WebviewWindow};

use crate::library::{self, LibraryFolder, LibraryState};
use crate::{
    deserialize_document_compat, ensure_window, license_runtime, open_database, prepare_database,
    save_document_in_transaction, serialize_document, validate_document, SummaryDocument,
};

static ACTIVE_ACCOUNT_ID: OnceLock<Mutex<Option<String>>> = OnceLock::new();

fn active_account_slot() -> &'static Mutex<Option<String>> {
    ACTIVE_ACCOUNT_ID.get_or_init(|| Mutex::new(None))
}

pub(crate) fn validate_account_id(account_id: &str) -> Result<String, String> {
    let trimmed = account_id.trim();
    if trimmed.len() < 8
        || trimmed.len() > 64
        || !trimmed
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || byte == b'-')
    {
        return Err("Identificador de conta inválido para sincronização.".into());
    }
    Ok(trimmed.to_ascii_lowercase())
}

pub(crate) fn current_active_account_id() -> Option<String> {
    active_account_slot()
        .lock()
        .ok()
        .and_then(|guard| guard.clone())
}

pub(crate) fn set_active_account_id_in_memory(
    user_id: Option<&str>,
) -> Result<Option<String>, String> {
    let normalized = match user_id {
        Some(value) if !value.trim().is_empty() => Some(validate_account_id(value)?),
        _ => None,
    };
    let mut guard = active_account_slot()
        .lock()
        .map_err(|_| "Não foi possível atualizar a conta ativa.".to_string())?;
    *guard = normalized.clone();
    Ok(normalized)
}

pub(crate) fn legacy_database_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|error| format!("Não foi possível localizar os dados do aplicativo: {error}"))?;
    std::fs::create_dir_all(&dir)
        .map_err(|error| format!("Não foi possível criar a pasta: {error}"))?;
    Ok(dir.join("resumoselect.sqlite"))
}

pub(crate) fn resolve_database_path(
    app_data_dir: &Path,
    account_id: Option<&str>,
) -> Result<PathBuf, String> {
    match account_id {
        Some(raw) => {
            let safe_id = validate_account_id(raw)?;
            Ok(app_data_dir
                .join("accounts")
                .join(safe_id)
                .join("resumoselect.sqlite"))
        }
        None => Ok(app_data_dir.join("resumoselect.sqlite")),
    }
}

pub(crate) fn enqueue_sync_operation(
    transaction: &Transaction<'_>,
    entity_type: &str,
    entity_id: &str,
    operation: &str,
) -> Result<(), String> {
    transaction
        .execute(
            "INSERT INTO sync_outbox (entity_type, entity_id, operation, queued_at, retry_count, last_error, change_seq)
             VALUES (?1, ?2, ?3, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), 0, NULL, 1)
             ON CONFLICT(entity_type, entity_id) DO UPDATE SET
               operation = excluded.operation,
               queued_at = excluded.queued_at,
               retry_count = 0,
               last_error = NULL,
               change_seq = sync_outbox.change_seq + 1",
            params![entity_type, entity_id, operation],
        )
        .map_err(|error| format!("Não foi possível enfileirar alteração para sincronização: {error}"))?;

    if entity_type == "document" {
        transaction
            .execute(
                "INSERT INTO sync_documents_meta (document_id, remote_revision, sync_status)
                 VALUES (?1, 0, 'pending')
                 ON CONFLICT(document_id) DO UPDATE SET
                   sync_status = 'pending',
                   last_error = NULL",
                params![entity_id],
            )
            .map_err(|error| {
                format!("Não foi possível atualizar metadados de sincronização: {error}")
            })?;
    } else if entity_type == "folder" {
        transaction
            .execute(
                "INSERT INTO sync_folders_meta (folder_id, remote_revision, sync_status)
                 VALUES (?1, 0, 'pending')
                 ON CONFLICT(folder_id) DO UPDATE SET
                   sync_status = 'pending'",
                params![entity_id],
            )
            .map_err(|error| format!("Não foi possível atualizar metadados da pasta: {error}"))?;
    }
    Ok(())
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct SyncOutboxItem {
    pub entity_type: String,
    pub entity_id: String,
    pub operation: String,
    pub queued_at: String,
    #[serde(default)]
    pub change_seq: i64,
    pub retry_count: i64,
    pub last_error: Option<String>,
    pub expected_revision: i64,
    pub document: Option<SummaryDocument>,
    pub deleted_at: Option<String>,
    pub folder: Option<LibraryFolder>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct LegacyDocumentSummary {
    pub id: String,
    pub title: String,
    pub updated_at: String,
    pub block_count: usize,
    pub folder_name: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct LocalSyncState {
    pub account_id: Option<String>,
    pub outbox: Vec<SyncOutboxItem>,
    pub document_revisions: HashMap<String, i64>,
    pub folder_revisions: HashMap<String, i64>,
    pub last_pull_at: Option<String>,
    pub legacy_documents: Vec<LegacyDocumentSummary>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct RemoteSyncFolder {
    pub id: String,
    pub name: String,
    pub revision: i64,
    pub deleted_at: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct RemoteSyncDocument {
    pub document: SummaryDocument,
    pub revision: i64,
    pub deleted_at: Option<String>,
    #[serde(default)]
    pub expected_outbox_queued_at: Option<String>,
    #[serde(default)]
    pub expected_outbox_change_seq: Option<i64>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct RemoteSyncBatch {
    pub folders: Vec<RemoteSyncFolder>,
    pub documents: Vec<RemoteSyncDocument>,
    pub conflict_copies: Vec<SummaryDocument>,
    pub synced_at: String,
}

fn read_sync_state_value(connection: &Connection, key: &str) -> Result<Option<String>, String> {
    connection
        .query_row(
            "SELECT value FROM sync_state WHERE key = ?1",
            params![key],
            |row| row.get::<_, String>(0),
        )
        .optional()
        .map_err(|error| format!("Não foi possível ler o estado de sincronização: {error}"))
}

fn write_sync_state_value(
    transaction: &Transaction<'_>,
    key: &str,
    value: &str,
) -> Result<(), String> {
    transaction
        .execute(
            "INSERT INTO sync_state (key, value) VALUES (?1, ?2)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            params![key, value],
        )
        .map_err(|error| format!("Não foi possível salvar o estado de sincronização: {error}"))?;
    Ok(())
}

fn load_migrated_legacy_ids(connection: &Connection) -> Result<HashSet<String>, String> {
    let Some(raw) = read_sync_state_value(connection, "migrated_legacy_ids")? else {
        return Ok(HashSet::new());
    };
    let parsed: Vec<String> = serde_json::from_str(&raw).unwrap_or_default();
    Ok(parsed.into_iter().collect())
}

pub(crate) fn list_legacy_documents_from_paths(
    account_connection: &Connection,
    legacy_path: &Path,
    account_id: Option<&str>,
) -> Result<Vec<LegacyDocumentSummary>, String> {
    if account_id.is_none() || !legacy_path.exists() {
        return Ok(vec![]);
    }
    let legacy_conn = Connection::open(legacy_path)
        .map_err(|error| format!("Não foi possível ler a biblioteca local anterior: {error}"))?;
    prepare_database(&legacy_conn)?;

    let migrated = load_migrated_legacy_ids(account_connection)?;
    let existing_in_account: HashSet<String> = {
        let mut stmt = account_connection
            .prepare("SELECT id FROM documents UNION SELECT id FROM deleted_documents")
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |row| row.get::<_, String>(0))
            .map_err(|e| e.to_string())?;
        rows.filter_map(Result::ok).collect()
    };

    let folder_map: HashMap<String, String> = library::folders(&legacy_conn)?
        .into_iter()
        .map(|folder| (folder.id, folder.name))
        .collect();

    let mut stmt = legacy_conn
        .prepare("SELECT data FROM documents ORDER BY updated_at DESC")
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |row| row.get::<_, String>(0))
        .map_err(|e| e.to_string())?;

    let mut items = vec![];
    for row in rows {
        let data = row.map_err(|e| e.to_string())?;
        let Ok(document) = deserialize_document_compat(&data) else {
            continue;
        };
        if migrated.contains(&document.id) || existing_in_account.contains(&document.id) {
            continue;
        }
        let block_count = document.blocks.as_array().map_or(0, Vec::len);
        let folder_name = document
            .folder_id
            .as_ref()
            .and_then(|id| folder_map.get(id))
            .cloned();
        items.push(LegacyDocumentSummary {
            id: document.id,
            title: document.title,
            updated_at: document.updated_at,
            block_count,
            folder_name,
        });
    }
    Ok(items)
}

pub(crate) fn collect_local_sync_state(
    connection: &Connection,
    account_id: Option<String>,
    legacy_path: Option<&Path>,
) -> Result<LocalSyncState, String> {
    let mut doc_revisions = HashMap::new();
    {
        let mut stmt = connection
            .prepare("SELECT document_id, remote_revision FROM sync_documents_meta")
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |row| {
                Ok((row.get::<_, String>(0)?, row.get::<_, i64>(1)?))
            })
            .map_err(|e| e.to_string())?;
        for row in rows {
            let (id, rev) = row.map_err(|e| e.to_string())?;
            doc_revisions.insert(id, rev);
        }
    }

    let mut folder_revisions = HashMap::new();
    {
        let mut stmt = connection
            .prepare("SELECT folder_id, remote_revision FROM sync_folders_meta")
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |row| {
                Ok((row.get::<_, String>(0)?, row.get::<_, i64>(1)?))
            })
            .map_err(|e| e.to_string())?;
        for row in rows {
            let (id, rev) = row.map_err(|e| e.to_string())?;
            folder_revisions.insert(id, rev);
        }
    }

    let mut outbox = vec![];
    {
        let mut stmt = connection
            .prepare(
                "SELECT entity_type, entity_id, operation, queued_at, change_seq, retry_count, last_error
                 FROM sync_outbox
                 ORDER BY CASE entity_type WHEN 'folder' THEN 0 ELSE 1 END, queued_at ASC",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |row| {
                Ok((
                    row.get::<_, String>(0)?,
                    row.get::<_, String>(1)?,
                    row.get::<_, String>(2)?,
                    row.get::<_, String>(3)?,
                    row.get::<_, i64>(4)?,
                    row.get::<_, i64>(5)?,
                    row.get::<_, Option<String>>(6)?,
                ))
            })
            .map_err(|e| e.to_string())?;

        for row in rows {
            let (entity_type, entity_id, operation, queued_at, change_seq, retry_count, last_error) =
                row.map_err(|e| e.to_string())?;
            if entity_type == "folder" {
                let folder = connection
                    .query_row(
                        "SELECT id, name FROM library_folders WHERE id = ?1",
                        params![entity_id],
                        |r| {
                            Ok(LibraryFolder {
                                id: r.get(0)?,
                                name: r.get(1)?,
                            })
                        },
                    )
                    .optional()
                    .map_err(|e| e.to_string())?;
                let expected_revision = *folder_revisions.get(&entity_id).unwrap_or(&0);
                outbox.push(SyncOutboxItem {
                    entity_type,
                    entity_id,
                    operation,
                    queued_at,
                    change_seq,
                    retry_count,
                    last_error,
                    expected_revision,
                    document: None,
                    deleted_at: None,
                    folder,
                });
            } else {
                let active_data = connection
                    .query_row(
                        "SELECT data FROM documents WHERE id = ?1",
                        params![entity_id],
                        |r| r.get::<_, String>(0),
                    )
                    .optional()
                    .map_err(|e| e.to_string())?;
                let (document, deleted_at) = if let Some(data) = active_data {
                    (deserialize_document_compat(&data).ok(), None)
                } else {
                    let deleted = connection
                        .query_row(
                            "SELECT data, deleted_at FROM deleted_documents WHERE id = ?1",
                            params![entity_id],
                            |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)),
                        )
                        .optional()
                        .map_err(|e| e.to_string())?;
                    match deleted {
                        Some((data, del_at)) => {
                            (deserialize_document_compat(&data).ok(), Some(del_at))
                        }
                        None => (None, None),
                    }
                };
                let expected_revision = *doc_revisions.get(&entity_id).unwrap_or(&0);
                outbox.push(SyncOutboxItem {
                    entity_type,
                    entity_id,
                    operation,
                    queued_at,
                    change_seq,
                    retry_count,
                    last_error,
                    expected_revision,
                    document,
                    deleted_at,
                    folder: None,
                });
            }
        }
    }

    let last_pull_at = read_sync_state_value(connection, "last_pull_at")?;
    let legacy_documents = match legacy_path {
        Some(path) => list_legacy_documents_from_paths(connection, path, account_id.as_deref())?,
        None => vec![],
    };

    Ok(LocalSyncState {
        account_id,
        outbox,
        document_revisions: doc_revisions,
        folder_revisions,
        last_pull_at,
        legacy_documents,
    })
}

pub(crate) fn mark_pushed_in_connection(
    connection: &mut Connection,
    entity_type: &str,
    entity_id: &str,
    revision: i64,
    synced_at: &str,
    expected_queued_at: Option<&str>,
    expected_change_seq: Option<i64>,
) -> Result<(), String> {
    let transaction = connection
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(|e| e.to_string())?;
    transaction
        .execute(
            "DELETE FROM sync_outbox
             WHERE entity_type = ?1
               AND entity_id = ?2
               AND (?3 IS NULL OR queued_at = ?3)
               AND (?4 IS NULL OR change_seq = ?4)",
            params![
                entity_type,
                entity_id,
                expected_queued_at,
                expected_change_seq
            ],
        )
        .map_err(|e| e.to_string())?;
    let still_pending: bool = transaction
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM sync_outbox WHERE entity_type = ?1 AND entity_id = ?2)",
            params![entity_type, entity_id],
            |row| row.get::<_, i64>(0),
        )
        .map_err(|e| e.to_string())?
        != 0;
    let next_status = if still_pending { "pending" } else { "synced" };
    if entity_type == "document" {
        transaction
            .execute(
                "INSERT INTO sync_documents_meta (document_id, remote_revision, sync_status, last_synced_at, last_error)
                 VALUES (?1, ?2, ?4, ?3, NULL)
                 ON CONFLICT(document_id) DO UPDATE SET
                   remote_revision = MAX(sync_documents_meta.remote_revision, excluded.remote_revision),
                   sync_status = excluded.sync_status,
                   last_synced_at = excluded.last_synced_at,
                   last_error = NULL",
                params![entity_id, revision, synced_at, next_status],
            )
            .map_err(|e| e.to_string())?;
    } else if entity_type == "folder" {
        transaction
            .execute(
                "INSERT INTO sync_folders_meta (folder_id, remote_revision, sync_status, last_synced_at)
                 VALUES (?1, ?2, ?4, ?3)
                 ON CONFLICT(folder_id) DO UPDATE SET
                   remote_revision = MAX(sync_folders_meta.remote_revision, excluded.remote_revision),
                   sync_status = excluded.sync_status,
                   last_synced_at = excluded.last_synced_at",
                params![entity_id, revision, synced_at, next_status],
            )
            .map_err(|e| e.to_string())?;
    }
    transaction.commit().map_err(|e| e.to_string())
}

pub(crate) fn mark_error_in_connection(
    connection: &mut Connection,
    entity_type: &str,
    entity_id: &str,
    error_message: &str,
) -> Result<(), String> {
    let transaction = connection
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(|e| e.to_string())?;
    transaction
        .execute(
            "UPDATE sync_outbox SET retry_count = retry_count + 1, last_error = ?3
             WHERE entity_type = ?1 AND entity_id = ?2",
            params![entity_type, entity_id, error_message],
        )
        .map_err(|e| e.to_string())?;
    if entity_type == "document" {
        transaction
            .execute(
                "UPDATE sync_documents_meta SET sync_status = 'error', last_error = ?2
                 WHERE document_id = ?1",
                params![entity_id, error_message],
            )
            .map_err(|e| e.to_string())?;
    }
    transaction.commit().map_err(|e| e.to_string())
}

fn save_remote_document_without_enqueue(
    transaction: &Transaction<'_>,
    document: &SummaryDocument,
) -> Result<(), String> {
    validate_document(document)?;
    let data = serialize_document(document)?;
    let next_version: i64 = transaction
        .query_row(
            "SELECT COALESCE(MAX(version), 0) + 1 FROM document_versions WHERE document_id = ?1",
            params![document.id],
            |row| row.get(0),
        )
        .map_err(|e| e.to_string())?;
    transaction
        .execute(
            "INSERT INTO documents (id, title, created_at, updated_at, data)
             VALUES (?1, ?2, ?3, ?4, ?5)
             ON CONFLICT(id) DO UPDATE SET
               title = excluded.title,
               created_at = excluded.created_at,
               updated_at = excluded.updated_at,
               data = excluded.data",
            params![
                document.id,
                document.title,
                document.created_at,
                document.updated_at,
                data
            ],
        )
        .map_err(|e| e.to_string())?;
    transaction
        .execute(
            "INSERT INTO document_versions (document_id, version, saved_at, updated_at, data)
             VALUES (?1, ?2, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), ?3, ?4)",
            params![document.id, next_version, document.updated_at, data],
        )
        .map_err(|e| e.to_string())?;
    transaction
        .execute(
            "DELETE FROM deleted_documents WHERE id = ?1",
            params![document.id],
        )
        .map_err(|e| e.to_string())?;
    Ok(())
}

fn can_apply_remote_entity(
    transaction: &Transaction<'_>,
    entity_type: &str,
    entity_id: &str,
    expected_outbox_queued_at: Option<&str>,
    expected_outbox_change_seq: Option<i64>,
) -> Result<bool, String> {
    let pending = transaction
        .query_row(
            "SELECT queued_at, change_seq FROM sync_outbox WHERE entity_type = ?1 AND entity_id = ?2",
            params![entity_type, entity_id],
            |row| Ok((row.get::<_, String>(0)?, row.get::<_, i64>(1)?)),
        )
        .optional()
        .map_err(|e| e.to_string())?;

    match pending {
        None => Ok(true),
        Some((queued_at, change_seq)) => {
            if expected_outbox_queued_at.is_none() && expected_outbox_change_seq.is_none() {
                return Ok(false);
            }
            let queued_matches =
                expected_outbox_queued_at.is_none_or(|expected| expected == queued_at);
            let seq_matches =
                expected_outbox_change_seq.is_none_or(|expected| expected == change_seq);
            Ok(queued_matches && seq_matches)
        }
    }
}

pub(crate) fn apply_remote_batch_in_connection(
    connection: &mut Connection,
    batch: RemoteSyncBatch,
) -> Result<(), String> {
    let transaction = connection
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(|e| e.to_string())?;

    for folder in batch.folders {
        if !can_apply_remote_entity(&transaction, "folder", &folder.id, None, None)? {
            continue;
        }
        if folder.deleted_at.is_some() {
            transaction
                .execute(
                    "DELETE FROM library_folders WHERE id = ?1",
                    params![folder.id],
                )
                .map_err(|e| e.to_string())?;
        } else {
            let trimmed = folder.name.trim();
            if !trimmed.is_empty() && trimmed.chars().count() <= 80 {
                transaction
                    .execute(
                        "INSERT INTO library_folders (id, name) VALUES (?1, ?2)
                         ON CONFLICT(id) DO UPDATE SET name = excluded.name",
                        params![folder.id, trimmed],
                    )
                    .map_err(|e| e.to_string())?;
            }
        }
        transaction
            .execute(
                "INSERT INTO sync_folders_meta (folder_id, remote_revision, sync_status, last_synced_at)
                 VALUES (?1, ?2, 'synced', ?3)
                 ON CONFLICT(folder_id) DO UPDATE SET
                   remote_revision = MAX(sync_folders_meta.remote_revision, excluded.remote_revision),
                   sync_status = 'synced',
                   last_synced_at = excluded.last_synced_at",
                params![folder.id, folder.revision, batch.synced_at],
            )
            .map_err(|e| e.to_string())?;
    }

    for item in batch.documents {
        if !can_apply_remote_entity(
            &transaction,
            "document",
            &item.document.id,
            item.expected_outbox_queued_at.as_deref(),
            item.expected_outbox_change_seq,
        )? {
            continue;
        }
        if let Some(deleted_at) = item.deleted_at {
            validate_document(&item.document)?;
            let data = serialize_document(&item.document)?;
            transaction
                .execute(
                    "INSERT INTO deleted_documents (id, title, deleted_at, data)
                     VALUES (?1, ?2, ?3, ?4)
                     ON CONFLICT(id) DO UPDATE SET
                       title = excluded.title,
                       deleted_at = excluded.deleted_at,
                       data = excluded.data",
                    params![item.document.id, item.document.title, deleted_at, data],
                )
                .map_err(|e| e.to_string())?;
            transaction
                .execute(
                    "DELETE FROM documents WHERE id = ?1",
                    params![item.document.id],
                )
                .map_err(|e| e.to_string())?;
        } else {
            save_remote_document_without_enqueue(&transaction, &item.document)?;
        }

        transaction
            .execute(
                "INSERT INTO sync_documents_meta (document_id, remote_revision, sync_status, last_synced_at, last_error)
                 VALUES (?1, ?2, 'synced', ?3, NULL)
                 ON CONFLICT(document_id) DO UPDATE SET
                   remote_revision = MAX(sync_documents_meta.remote_revision, excluded.remote_revision),
                   sync_status = 'synced',
                   last_synced_at = excluded.last_synced_at,
                   last_error = NULL",
                params![item.document.id, item.revision, batch.synced_at],
            )
            .map_err(|e| e.to_string())?;
        if item.expected_outbox_queued_at.is_some() || item.expected_outbox_change_seq.is_some() {
            transaction
                .execute(
                    "DELETE FROM sync_outbox
                     WHERE entity_type = 'document'
                       AND entity_id = ?1
                       AND (?2 IS NULL OR queued_at = ?2)
                       AND (?3 IS NULL OR change_seq = ?3)",
                    params![
                        item.document.id,
                        item.expected_outbox_queued_at.as_deref(),
                        item.expected_outbox_change_seq
                    ],
                )
                .map_err(|e| e.to_string())?;
        }
    }

    // Conflict copies are saved AND enqueued so they sync safely as independent documents.
    for copy in batch.conflict_copies {
        validate_document(&copy)?;
        save_document_in_transaction(&transaction, &copy)?;
    }

    write_sync_state_value(&transaction, "last_pull_at", &batch.synced_at)?;
    transaction.commit().map_err(|e| e.to_string())
}

pub(crate) fn migrate_legacy_documents_between_paths(
    account_connection: &mut Connection,
    legacy_path: &Path,
    ids: &[String],
) -> Result<usize, String> {
    if ids.is_empty() || !legacy_path.exists() {
        return Ok(0);
    }
    let legacy_conn = Connection::open(legacy_path)
        .map_err(|error| format!("Não foi possível abrir a biblioteca local anterior: {error}"))?;
    prepare_database(&legacy_conn)?;

    let legacy_folders: HashMap<String, LibraryFolder> = library::folders(&legacy_conn)?
        .into_iter()
        .map(|folder| (folder.id.clone(), folder))
        .collect();

    let mut migrated = load_migrated_legacy_ids(account_connection)?;
    let transaction = account_connection
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(|e| e.to_string())?;

    let mut copied = 0usize;
    for id in ids {
        let data = legacy_conn
            .query_row(
                "SELECT data FROM documents WHERE id = ?1",
                params![id],
                |row| row.get::<_, String>(0),
            )
            .optional()
            .map_err(|e| e.to_string())?;
        let Some(data) = data else {
            continue;
        };
        let document = deserialize_document_compat(&data)?;
        validate_document(&document)?;
        if let Some(folder_id) = document.folder_id.as_ref() {
            if let Some(folder) = legacy_folders.get(folder_id) {
                transaction
                    .execute(
                        "INSERT OR IGNORE INTO library_folders (id, name) VALUES (?1, ?2)",
                        params![folder.id, folder.name],
                    )
                    .map_err(|e| e.to_string())?;
                enqueue_sync_operation(&transaction, "folder", &folder.id, "upsert")?;
            }
        }
        save_document_in_transaction(&transaction, &document)?;
        migrated.insert(document.id.clone());
        copied += 1;
    }

    let migrated_vec: Vec<String> = migrated.into_iter().collect();
    let migrated_json = serde_json::to_string(&migrated_vec).map_err(|e| e.to_string())?;
    write_sync_state_value(&transaction, "migrated_legacy_ids", &migrated_json)?;
    transaction.commit().map_err(|e| e.to_string())?;
    Ok(copied)
}

#[tauri::command]
pub(crate) fn set_active_sync_account(
    app: AppHandle,
    window: WebviewWindow,
    user_id: Option<String>,
) -> Result<LocalSyncState, String> {
    ensure_window(&window, "main")?;
    let active = set_active_account_id_in_memory(user_id.as_deref())?;
    let connection = open_database(&app)?;
    let legacy = legacy_database_path(&app)?;
    collect_local_sync_state(&connection, active, Some(&legacy))
}

#[tauri::command]
pub(crate) fn get_sync_local_state(
    app: AppHandle,
    window: WebviewWindow,
) -> Result<LocalSyncState, String> {
    ensure_window(&window, "main")?;
    let active = current_active_account_id();
    let connection = open_database(&app)?;
    let legacy = legacy_database_path(&app)?;
    collect_local_sync_state(&connection, active, Some(&legacy))
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub(crate) fn mark_sync_pushed(
    app: AppHandle,
    window: WebviewWindow,
    entity_type: String,
    entity_id: String,
    revision: i64,
    synced_at: String,
    expected_queued_at: Option<String>,
    expected_change_seq: Option<i64>,
) -> Result<(), String> {
    ensure_window(&window, "main")?;
    let mut connection = open_database(&app)?;
    mark_pushed_in_connection(
        &mut connection,
        &entity_type,
        &entity_id,
        revision,
        &synced_at,
        expected_queued_at.as_deref(),
        expected_change_seq,
    )
}

#[tauri::command]
pub(crate) fn mark_sync_error(
    app: AppHandle,
    window: WebviewWindow,
    entity_type: String,
    entity_id: String,
    error_message: String,
) -> Result<(), String> {
    ensure_window(&window, "main")?;
    let mut connection = open_database(&app)?;
    mark_error_in_connection(&mut connection, &entity_type, &entity_id, &error_message)
}

#[tauri::command]
pub(crate) fn apply_remote_sync_batch(
    app: AppHandle,
    window: WebviewWindow,
    batch: RemoteSyncBatch,
) -> Result<LibraryState, String> {
    ensure_window(&window, "main")?;
    let mut connection = open_database(&app)?;
    apply_remote_batch_in_connection(&mut connection, batch)?;
    library::library_state_from_connection(&connection)
}

#[tauri::command]
pub(crate) fn migrate_legacy_documents(
    app: AppHandle,
    window: WebviewWindow,
    ids: Vec<String>,
) -> Result<LibraryState, String> {
    ensure_window(&window, "main")?;
    license_runtime::require_valid_license()?;
    if current_active_account_id().is_none() {
        return Err("Entre na sua conta antes de migrar resumos locais.".into());
    }
    let mut connection = open_database(&app)?;
    let legacy = legacy_database_path(&app)?;
    migrate_legacy_documents_between_paths(&mut connection, &legacy, &ids)?;
    library::library_state_from_connection(&connection)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_support_document;

    #[test]
    fn account_database_paths_are_isolated_and_reject_path_traversal() {
        let base = Path::new("C:/AppData/ResumoSelect");
        let local = resolve_database_path(base, None).unwrap();
        assert_eq!(local, base.join("resumoselect.sqlite"));

        let user_a =
            resolve_database_path(base, Some("550e8400-e29b-41d4-a716-446655440000")).unwrap();
        let user_b =
            resolve_database_path(base, Some("550e8400-e29b-41d4-a716-446655440001")).unwrap();
        assert_ne!(user_a, user_b);
        assert!(
            user_a.ends_with("accounts\\550e8400-e29b-41d4-a716-446655440000\\resumoselect.sqlite")
                || user_a
                    .ends_with("accounts/550e8400-e29b-41d4-a716-446655440000/resumoselect.sqlite")
        );

        assert!(resolve_database_path(base, Some("../escape")).is_err());
        assert!(resolve_database_path(base, Some("short")).is_err());
        assert!(resolve_database_path(base, Some("bad/path/id")).is_err());
    }

    #[test]
    fn saving_document_enqueues_outbox_and_mark_pushed_clears_it() {
        let mut conn = Connection::open_in_memory().unwrap();
        prepare_database(&conn).unwrap();

        let doc = test_support_document("doc-1", "Resumo Sync");
        let tx = conn
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .unwrap();
        save_document_in_transaction(&tx, &doc).unwrap();
        tx.commit().unwrap();

        let state = collect_local_sync_state(
            &conn,
            Some("550e8400-e29b-41d4-a716-446655440000".into()),
            None,
        )
        .unwrap();
        assert_eq!(state.outbox.len(), 1);
        assert_eq!(state.outbox[0].entity_id, "doc-1");
        assert_eq!(state.outbox[0].expected_revision, 0);

        let queued_at = state.outbox[0].queued_at.clone();
        let change_seq = state.outbox[0].change_seq;
        mark_pushed_in_connection(
            &mut conn,
            "document",
            "doc-1",
            1,
            "2026-12-09T12:00:00.000Z",
            Some(&queued_at),
            Some(change_seq),
        )
        .unwrap();
        let after = collect_local_sync_state(
            &conn,
            Some("550e8400-e29b-41d4-a716-446655440000".into()),
            None,
        )
        .unwrap();
        assert!(after.outbox.is_empty());
        assert_eq!(after.document_revisions.get("doc-1"), Some(&1));
    }

    #[test]
    fn apply_remote_batch_updates_without_reenqueuing_but_enqueues_conflict_copies() {
        let mut conn = Connection::open_in_memory().unwrap();
        prepare_database(&conn).unwrap();

        let remote_doc = test_support_document("doc-remote", "Versão Servidor");
        let conflict_copy =
            test_support_document("doc-conflict-copy", "Versão Local (Cópia de conflito)");

        apply_remote_batch_in_connection(
            &mut conn,
            RemoteSyncBatch {
                folders: vec![RemoteSyncFolder {
                    id: "folder-1".into(),
                    name: "Direito Civil".into(),
                    revision: 2,
                    deleted_at: None,
                }],
                documents: vec![RemoteSyncDocument {
                    document: remote_doc,
                    revision: 4,
                    deleted_at: None,
                    expected_outbox_queued_at: None,
                    expected_outbox_change_seq: None,
                }],
                conflict_copies: vec![conflict_copy],
                synced_at: "2026-12-09T12:05:00.000Z".into(),
            },
        )
        .unwrap();

        let state = collect_local_sync_state(&conn, None, None).unwrap();
        assert_eq!(state.document_revisions.get("doc-remote"), Some(&4));
        assert_eq!(state.folder_revisions.get("folder-1"), Some(&2));
        // Only the conflict copy should be in the outbox!
        assert_eq!(state.outbox.len(), 1);
        assert_eq!(state.outbox[0].entity_id, "doc-conflict-copy");
        assert_eq!(
            state.last_pull_at.as_deref(),
            Some("2026-12-09T12:05:00.000Z")
        );
    }

    #[test]
    fn legacy_migration_copies_selected_documents_without_modifying_legacy_db() {
        let temp_dir =
            std::env::temp_dir().join(format!("resumoselect-sync-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&temp_dir);
        std::fs::create_dir_all(&temp_dir).unwrap();
        let legacy_path = temp_dir.join("resumoselect.sqlite");

        {
            let mut legacy = Connection::open(&legacy_path).unwrap();
            prepare_database(&legacy).unwrap();
            let tx = legacy
                .transaction_with_behavior(TransactionBehavior::Immediate)
                .unwrap();
            tx.execute(
                "INSERT INTO library_folders (id, name) VALUES ('f1', 'Biologia')",
                [],
            )
            .unwrap();
            let mut doc_a = test_support_document("legacy-a", "Genética");
            doc_a.folder_id = Some("f1".into());
            let doc_b = test_support_document("legacy-b", "História");
            save_document_in_transaction(&tx, &doc_a).unwrap();
            save_document_in_transaction(&tx, &doc_b).unwrap();
            tx.commit().unwrap();
        }

        let mut account_conn = Connection::open_in_memory().unwrap();
        prepare_database(&account_conn).unwrap();

        let available = list_legacy_documents_from_paths(
            &account_conn,
            &legacy_path,
            Some("550e8400-e29b-41d4-a716-446655440000"),
        )
        .unwrap();
        assert_eq!(available.len(), 2);

        let migrated = migrate_legacy_documents_between_paths(
            &mut account_conn,
            &legacy_path,
            &["legacy-a".into()],
        )
        .unwrap();
        assert_eq!(migrated, 1);

        // Only legacy-b remains unmigrated; legacy-a and folder f1 are queued in outbox.
        let remaining = list_legacy_documents_from_paths(
            &account_conn,
            &legacy_path,
            Some("550e8400-e29b-41d4-a716-446655440000"),
        )
        .unwrap();
        assert_eq!(remaining.len(), 1);
        assert_eq!(remaining[0].id, "legacy-b");

        let sync_state = collect_local_sync_state(&account_conn, None, None).unwrap();
        assert_eq!(sync_state.outbox.len(), 2); // folder f1 + document legacy-a

        let _ = std::fs::remove_dir_all(&temp_dir);
    }

    #[test]
    fn apply_remote_batch_preserves_document_with_pending_local_outbox_edit() {
        let mut conn = Connection::open_in_memory().unwrap();
        prepare_database(&conn).unwrap();

        let local_doc = test_support_document("doc-live", "Versão Local Mais Nova");
        let tx = conn
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .unwrap();
        save_document_in_transaction(&tx, &local_doc).unwrap();
        tx.commit().unwrap();

        let stale_remote_doc = test_support_document("doc-live", "Versão Remota Antiga");
        apply_remote_batch_in_connection(
            &mut conn,
            RemoteSyncBatch {
                folders: vec![],
                documents: vec![RemoteSyncDocument {
                    document: stale_remote_doc,
                    revision: 2,
                    deleted_at: None,
                    expected_outbox_queued_at: None,
                    expected_outbox_change_seq: None,
                }],
                conflict_copies: vec![],
                synced_at: "2026-12-09T12:10:00.000Z".into(),
            },
        )
        .unwrap();

        let library = library::library_state_from_connection(&conn).unwrap();
        assert_eq!(library.documents.len(), 1);
        assert_eq!(library.documents[0].title, "Versão Local Mais Nova");

        let state = collect_local_sync_state(&conn, None, None).unwrap();
        assert_eq!(state.outbox.len(), 1);
        assert_eq!(state.outbox[0].entity_id, "doc-live");
    }

    #[test]
    fn mark_pushed_preserves_outbox_when_newer_edit_arrives_mid_push() {
        let mut conn = Connection::open_in_memory().unwrap();
        prepare_database(&conn).unwrap();

        let doc_v1 = test_support_document("doc-live", "Captura 1");
        let tx = conn
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .unwrap();
        save_document_in_transaction(&tx, &doc_v1).unwrap();
        tx.commit().unwrap();

        let before_push = collect_local_sync_state(&conn, None, None).unwrap();
        assert_eq!(before_push.outbox.len(), 1);
        let v1_queued_at = before_push.outbox[0].queued_at.clone();
        let v1_change_seq = before_push.outbox[0].change_seq;

        // Simulate a newer capture saved locally while v1 is still uploading (even in the same millisecond!).
        let doc_v2 = test_support_document("doc-live", "Captura 1 + Captura 2");
        let tx2 = conn
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .unwrap();
        save_document_in_transaction(&tx2, &doc_v2).unwrap();
        tx2.commit().unwrap();

        // Push for v1 finishes and reports revision 1.
        mark_pushed_in_connection(
            &mut conn,
            "document",
            "doc-live",
            1,
            "2026-12-09T12:05:00.000Z",
            Some(&v1_queued_at),
            Some(v1_change_seq),
        )
        .unwrap();

        let after_v1_push = collect_local_sync_state(&conn, None, None).unwrap();
        // Remote revision advances to 1 so the follow-up push uses expected_revision = 1,
        // while v2 stays safely queued in sync_outbox!
        assert_eq!(after_v1_push.document_revisions.get("doc-live"), Some(&1));
        assert_eq!(after_v1_push.outbox.len(), 1);
        assert_eq!(after_v1_push.outbox[0].expected_revision, 1);
        assert!(after_v1_push.outbox[0].change_seq > v1_change_seq);
        assert_eq!(
            after_v1_push.outbox[0]
                .document
                .as_ref()
                .map(|doc| doc.title.as_str()),
            Some("Captura 1 + Captura 2")
        );
    }

    #[test]
    fn apply_remote_batch_allows_conflict_overwrite_only_when_no_newer_edit_arrived() {
        let mut conn = Connection::open_in_memory().unwrap();
        prepare_database(&conn).unwrap();

        let doc_v1 = test_support_document("doc-conflict", "Edit 1 local");
        let tx = conn
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .unwrap();
        save_document_in_transaction(&tx, &doc_v1).unwrap();
        tx.commit().unwrap();

        let snap_v1 = collect_local_sync_state(&conn, None, None).unwrap();
        let v1_queued_at = snap_v1.outbox[0].queued_at.clone();
        let v1_change_seq = snap_v1.outbox[0].change_seq;

        // A newer Edit 2 arrives before the conflict batch is applied!
        let doc_v2 = test_support_document("doc-conflict", "Edit 2 local mais novo");
        let tx2 = conn
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .unwrap();
        save_document_in_transaction(&tx2, &doc_v2).unwrap();
        tx2.commit().unwrap();

        let server_doc = test_support_document("doc-conflict", "Versão do servidor");
        apply_remote_batch_in_connection(
            &mut conn,
            RemoteSyncBatch {
                folders: vec![],
                documents: vec![RemoteSyncDocument {
                    document: server_doc.clone(),
                    revision: 3,
                    deleted_at: None,
                    expected_outbox_queued_at: Some(v1_queued_at),
                    expected_outbox_change_seq: Some(v1_change_seq),
                }],
                conflict_copies: vec![],
                synced_at: "2026-12-09T12:15:00.000Z".into(),
            },
        )
        .unwrap();

        // Must preserve Edit 2 because change_seq advanced!
        let library = library::library_state_from_connection(&conn).unwrap();
        assert_eq!(library.documents[0].title, "Edit 2 local mais novo");

        // Now apply conflict resolution matching the current Edit 2 token -> allowed!
        let snap_v2 = collect_local_sync_state(&conn, None, None).unwrap();
        let v2_queued_at = snap_v2.outbox[0].queued_at.clone();
        let v2_change_seq = snap_v2.outbox[0].change_seq;
        apply_remote_batch_in_connection(
            &mut conn,
            RemoteSyncBatch {
                folders: vec![],
                documents: vec![RemoteSyncDocument {
                    document: server_doc,
                    revision: 3,
                    deleted_at: None,
                    expected_outbox_queued_at: Some(v2_queued_at),
                    expected_outbox_change_seq: Some(v2_change_seq),
                }],
                conflict_copies: vec![test_support_document(
                    "doc-conflict-copy",
                    "Edit 2 local mais novo (Cópia de conflito)",
                )],
                synced_at: "2026-12-09T12:16:00.000Z".into(),
            },
        )
        .unwrap();

        let library_after = library::library_state_from_connection(&conn).unwrap();
        assert_eq!(library_after.documents.len(), 2);
        assert!(library_after
            .documents
            .iter()
            .any(|doc| doc.id == "doc-conflict" && doc.title == "Versão do servidor"));
        assert!(library_after
            .documents
            .iter()
            .any(|doc| doc.id == "doc-conflict-copy"));
    }
}
