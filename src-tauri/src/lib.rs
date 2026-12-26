mod audio_runtime;
mod core_port;
mod drive;
pub mod extensions;
mod library;
pub mod license;
mod license_runtime;
mod secure_storage;
mod sync_store;
use library::LibraryFolder;

use std::{
    collections::HashSet,
    ffi::c_void,
    fs,
    io::Write,
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicBool, AtomicIsize, AtomicU32, Ordering},
        mpsc, Mutex, OnceLock,
    },
    thread,
    time::{Duration, SystemTime, UNIX_EPOCH},
};

#[cfg(windows)]
use windows::core::PCWSTR;
#[cfg(windows)]
use windows::Win32::Foundation::{HWND, LPARAM, LRESULT, WPARAM};
#[cfg(windows)]
use windows::Win32::Graphics::Dwm::DwmFlush;
#[cfg(windows)]
use windows::Win32::Graphics::Gdi::{
    BitBlt, CreateCompatibleBitmap, CreateCompatibleDC, DeleteDC, DeleteObject, GetDC, GetDIBits,
    ReleaseDC, SelectObject, BITMAPINFO, BITMAPINFOHEADER, BI_RGB, CAPTUREBLT, DIB_RGB_COLORS,
    SRCCOPY,
};
#[cfg(windows)]
use windows::Win32::Media::Audio::{PlaySoundW, SND_MEMORY, SND_NODEFAULT, SND_SYNC};
#[cfg(windows)]
use windows::Win32::Storage::FileSystem::{
    MoveFileExW, MOVEFILE_REPLACE_EXISTING, MOVEFILE_WRITE_THROUGH,
};
#[cfg(windows)]
use windows::Win32::UI::Input::KeyboardAndMouse::{
    GetAsyncKeyState, SendInput, INPUT, INPUT_0, INPUT_KEYBOARD, KEYBDINPUT, KEYEVENTF_KEYUP, VK_C,
    VK_CONTROL, VK_LWIN, VK_MENU, VK_RWIN, VK_SHIFT,
};
#[cfg(windows)]
use windows::Win32::UI::WindowsAndMessaging::{
    CallNextHookEx, DispatchMessageW, GetForegroundWindow, GetMessageW, SetForegroundWindow,
    SetWindowsHookExW, TranslateMessage, UnhookWindowsHookEx, MSG, MSLLHOOKSTRUCT, WH_MOUSE_LL,
    WM_MBUTTONDOWN, WM_MBUTTONUP, WM_XBUTTONDOWN, WM_XBUTTONUP, XBUTTON1, XBUTTON2,
};

use arboard::Clipboard;
#[cfg(windows)]
use audio_runtime::sound_profile;
#[cfg(any(windows, test))]
use audio_runtime::CaptureSoundKind;
use base64::{engine::general_purpose, Engine as _};
use image::{DynamicImage, ImageBuffer, ImageFormat, Rgba};
use rusqlite::{params, Connection, OptionalExtension, Transaction, TransactionBehavior};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager, State, WebviewUrl, WebviewWindow, WebviewWindowBuilder};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};

struct AppState {
    shortcuts_enabled: Mutex<bool>,
    capture_background: Mutex<Option<CapturedImage>>,
    main_hidden_for_capture: Mutex<bool>,
    text_capture_window: Mutex<Option<isize>>,
    text_capture_in_progress: Mutex<bool>,
    shortcut_settings: Mutex<ShortcutConfig>,
    audio_runtime: audio_runtime::AudioRuntime,
}

trait AudioControl {
    fn start(&self, timeout: Duration) -> Result<(), String>;
    fn stop(&self) -> Result<(), String>;
}

trait ShortcutControl {
    fn unregister_previous(&self) -> Result<(), String>;
    fn register_next(&self) -> Result<(), String>;
    fn restore_previous(&self) -> Result<(), String>;
}

#[cfg(any(windows, test))]
trait CaptureSoundQueue {
    fn enqueue(&self, kind: CaptureSoundKind) -> Result<(), String>;
}

#[cfg(any(windows, test))]
#[derive(Debug, Eq, PartialEq)]
enum CaptureSoundRoute {
    Native,
    Queued,
    Unavailable,
}

impl AudioControl for audio_runtime::AudioRuntime {
    fn start(&self, timeout: Duration) -> Result<(), String> {
        audio_runtime::AudioRuntime::start(self, timeout)
    }

    fn stop(&self) -> Result<(), String> {
        audio_runtime::AudioRuntime::stop(self)
    }
}

#[cfg(any(windows, test))]
impl CaptureSoundQueue for audio_runtime::AudioRuntime {
    fn enqueue(&self, kind: CaptureSoundKind) -> Result<(), String> {
        audio_runtime::AudioRuntime::enqueue(self, kind)
    }
}

const MAX_CAPTURE_DIMENSION: u32 = 16_384;
const MAX_CAPTURE_PIXELS: u64 = 36_000_000;
const MAX_DOCUMENT_BYTES: usize = 256 * 1024 * 1024;
const MAX_BINARY_FILE_BYTES: usize = 512 * 1024 * 1024;
const MAX_DOCUMENT_HISTORY: i64 = 50;
const BACKUP_SCHEMA_VERSION: u32 = 2;
const AUTOMATIC_BACKUP_RETENTION: usize = 10;
const AUTOMATIC_BACKUP_PREFIX: &str = "resumoselect-backup-";
const RECOVERY_BACKUP_PREFIX: &str = "resumoselect-recovery-";
const MAX_RECOVERY_DOCUMENTS: usize = 10_000;

#[cfg(windows)]
static MOUSE_CAPTURE_ENABLED: AtomicBool = AtomicBool::new(false);
#[cfg(windows)]
static MOUSE_TARGET_WINDOWS: [AtomicIsize; 3] = [
    AtomicIsize::new(0),
    AtomicIsize::new(0),
    AtomicIsize::new(0),
];
#[cfg(windows)]
static MOUSE_TARGET_MODIFIERS: [AtomicU32; 3] =
    [AtomicU32::new(0), AtomicU32::new(0), AtomicU32::new(0)];
#[cfg(windows)]
static MOUSE_TARGET_ACTIVE: [AtomicBool; 3] = [
    AtomicBool::new(false),
    AtomicBool::new(false),
    AtomicBool::new(false),
];
#[cfg(windows)]
static MOUSE_CAPTURE_BINDINGS: OnceLock<Mutex<Vec<MouseBinding>>> = OnceLock::new();
#[cfg(windows)]
static MOUSE_CAPTURE_SENDER: OnceLock<mpsc::Sender<MouseShortcutEvent>> = OnceLock::new();
#[cfg(windows)]
static CAPTURE_SOUND_PLAYBACK_LOCK: Mutex<()> = Mutex::new(());

impl Default for AppState {
    fn default() -> Self {
        Self {
            shortcuts_enabled: Mutex::new(false),
            capture_background: Mutex::new(None),
            main_hidden_for_capture: Mutex::new(false),
            text_capture_window: Mutex::new(None),
            text_capture_in_progress: Mutex::new(false),
            shortcut_settings: Mutex::new(ShortcutConfig::default()),
            audio_runtime: audio_runtime::AudioRuntime::new(),
        }
    }
}

#[derive(Debug, Clone, Deserialize)]
struct ShortcutConfig {
    text: String,
    image: String,
    topic: String,
    undo: String,
    #[serde(default)]
    alternatives: ShortcutAlternatives,
}

#[derive(Debug, Clone, Default, Deserialize)]
struct ShortcutAlternatives {
    #[serde(default)]
    text: Option<String>,
    #[serde(default)]
    image: Option<String>,
    #[serde(default)]
    topic: Option<String>,
    #[serde(default)]
    undo: Option<String>,
}

impl Default for ShortcutConfig {
    fn default() -> Self {
        Self {
            text: "Alt + A".to_string(),
            image: "Alt + S".to_string(),
            topic: "Alt + Q".to_string(),
            undo: "Alt + Z".to_string(),
            alternatives: ShortcutAlternatives {
                text: Some("Mouse: Middle".to_string()),
                ..ShortcutAlternatives::default()
            },
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
enum MouseButton {
    Middle,
    Button4,
    Button5,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
struct MouseBinding {
    button: MouseButton,
    modifiers: Modifiers,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum ShortcutBinding {
    Keyboard(Shortcut),
    Mouse(MouseBinding),
}

#[derive(Debug, Clone)]
struct ParsedShortcutConfig {
    primary: [ShortcutBinding; 4],
    alternatives: [Option<ShortcutBinding>; 4],
}

#[cfg(windows)]
#[derive(Debug, Clone, Copy)]
struct MouseShortcutEvent {
    button: MouseButton,
    modifiers: Modifiers,
    target_window: Option<isize>,
}

#[derive(Debug, Clone, Copy, Deserialize)]
struct CaptureRegion {
    x: i32,
    y: i32,
    width: u32,
    height: u32,
}

#[derive(Debug, Clone, Serialize)]
struct CapturedImage {
    #[serde(rename = "dataUrl")]
    data_url: String,
    width: u32,
    height: u32,
}

#[derive(Debug, Clone, Serialize)]
struct CapturedText {
    text: String,
    html: Option<String>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
struct SummaryDocument {
    id: String,
    title: String,
    #[serde(rename = "createdAt")]
    created_at: String,
    #[serde(rename = "updatedAt")]
    updated_at: String,
    blocks: serde_json::Value,
    #[serde(default, rename = "folderId", skip_serializing_if = "Option::is_none")]
    folder_id: Option<String>,
}

#[derive(Debug, Deserialize, Serialize)]
struct EditableBackup {
    #[serde(rename = "schemaVersion")]
    schema_version: u32,
    #[serde(rename = "exportedAt")]
    exported_at: String,
    documents: Vec<SummaryDocument>,
    #[serde(default)]
    folders: Vec<LibraryFolder>,
}

#[derive(Debug, Serialize)]
struct AutomaticBackupResult {
    #[serde(rename = "createdAt")]
    created_at: String,
    #[serde(rename = "fileName")]
    file_name: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
enum RecoverySnapshotStatus {
    Created,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct RecoverySnapshotResult {
    status: RecoverySnapshotStatus,
    #[serde(rename = "createdAt")]
    created_at: String,
    #[serde(rename = "fileName")]
    file_name: String,
    #[serde(rename = "filePath")]
    file_path: String,
    #[serde(rename = "documentCount")]
    document_count: usize,
    #[serde(rename = "sizeBytes")]
    size_bytes: usize,
}

#[derive(Debug, Serialize)]
struct DeletedDocumentMetadata {
    id: String,
    title: String,
    #[serde(rename = "deletedAt")]
    deleted_at: String,
    #[serde(rename = "sizeBytes")]
    size_bytes: u64,
}

#[derive(Debug, Serialize)]
struct DiagnosticApplication {
    name: &'static str,
    version: &'static str,
}

#[derive(Debug, Serialize)]
struct DiagnosticRuntime {
    os: &'static str,
    arch: &'static str,
}

#[derive(Debug, Serialize)]
struct DiagnosticStorage {
    #[serde(rename = "databaseFile")]
    database_file: String,
    #[serde(rename = "databaseBytes")]
    database_bytes: u64,
    #[serde(rename = "walBytes")]
    wal_bytes: u64,
    #[serde(rename = "documentCount")]
    document_count: i64,
    #[serde(rename = "versionCount")]
    version_count: i64,
    #[serde(rename = "deletedDocumentCount")]
    deleted_document_count: i64,
    #[serde(rename = "journalMode")]
    journal_mode: String,
    #[serde(rename = "schemaVersion")]
    schema_version: i64,
}

#[derive(Debug, Serialize)]
struct DiagnosticAudio {
    state: audio_runtime::AudioRuntimeState,
    backend: &'static str,
    #[serde(rename = "reconnectCount")]
    reconnect_count: u32,
    #[serde(rename = "lastError")]
    last_error: Option<audio_runtime::AudioRuntimeErrorCode>,
}

#[derive(Debug, Serialize)]
struct DiagnosticReport {
    #[serde(rename = "reportSchemaVersion")]
    report_schema_version: u32,
    #[serde(rename = "generatedAt")]
    generated_at: String,
    application: DiagnosticApplication,
    runtime: DiagnosticRuntime,
    storage: DiagnosticStorage,
    audio: DiagnosticAudio,
}

fn database_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|error| format!("Não foi possível localizar os dados do aplicativo: {error}"))?;
    let path = sync_store::resolve_database_path(
        &dir,
        sync_store::current_active_account_id().as_deref(),
    )?;
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)
            .map_err(|error| format!("Não foi possível criar a pasta: {error}"))?;
    }
    Ok(path)
}

fn open_database(app: &AppHandle) -> Result<Connection, String> {
    let connection = Connection::open(database_path(app)?)
        .map_err(|error| format!("Não foi possível abrir o SQLite: {error}"))?;
    prepare_database(&connection)?;
    Ok(connection)
}

fn prepare_database(connection: &Connection) -> Result<(), String> {
    let version: i64 = connection
        .query_row("PRAGMA user_version", [], |row| row.get(0))
        .map_err(|e| e.to_string())?;
    if version > 4 {
        return Err("Esta biblioteca exige uma versão mais recente do ResumoSelect.".into());
    }
    connection
        .busy_timeout(Duration::from_secs(5))
        .map_err(|error| format!("Não foi possível configurar a espera do SQLite: {error}"))?;
    connection
        .execute_batch(
            "PRAGMA foreign_keys = ON;
             PRAGMA journal_mode = WAL;
             PRAGMA synchronous = FULL;
             PRAGMA wal_autocheckpoint = 1000;
             BEGIN IMMEDIATE;

             CREATE TABLE IF NOT EXISTS documents (
                id TEXT PRIMARY KEY,
                title TEXT NOT NULL,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                data TEXT NOT NULL
             );

             CREATE TABLE IF NOT EXISTS document_versions (
                document_id TEXT NOT NULL,
                version INTEGER NOT NULL,
                saved_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                data TEXT NOT NULL,
                PRIMARY KEY (document_id, version)
             );
             CREATE INDEX IF NOT EXISTS idx_document_versions_latest
                ON document_versions(document_id, version DESC);

             CREATE TABLE IF NOT EXISTS deleted_documents (
                id TEXT PRIMARY KEY,
                title TEXT NOT NULL,
                deleted_at TEXT NOT NULL,
                data TEXT NOT NULL
             );

             CREATE TABLE IF NOT EXISTS library_folders (id TEXT PRIMARY KEY, name TEXT NOT NULL);

             CREATE TABLE IF NOT EXISTS sync_documents_meta (
                document_id TEXT PRIMARY KEY,
                remote_revision INTEGER NOT NULL DEFAULT 0,
                sync_status TEXT NOT NULL DEFAULT 'pending',
                last_synced_at TEXT,
                last_error TEXT
             );

             CREATE TABLE IF NOT EXISTS sync_folders_meta (
                folder_id TEXT PRIMARY KEY,
                remote_revision INTEGER NOT NULL DEFAULT 0,
                sync_status TEXT NOT NULL DEFAULT 'pending',
                last_synced_at TEXT
             );

             CREATE TABLE IF NOT EXISTS sync_outbox (
                entity_type TEXT NOT NULL,
                entity_id TEXT NOT NULL,
                operation TEXT NOT NULL,
                queued_at TEXT NOT NULL,
                retry_count INTEGER NOT NULL DEFAULT 0,
                last_error TEXT,
                change_seq INTEGER NOT NULL DEFAULT 1,
                PRIMARY KEY (entity_type, entity_id)
             );

             CREATE TABLE IF NOT EXISTS sync_state (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
             );

             PRAGMA user_version = 4;
             COMMIT;",
        )
        .map_err(|error| format!("Não foi possível preparar o SQLite: {error}"))?;
    let has_change_seq = connection
        .prepare("PRAGMA table_info(sync_outbox)")
        .map_err(|error| format!("Não foi possível verificar a tabela sync_outbox: {error}"))?
        .query_map([], |row| row.get::<_, String>(1))
        .map_err(|error| format!("Não foi possível ler colunas da sync_outbox: {error}"))?
        .filter_map(Result::ok)
        .any(|name| name == "change_seq");
    if !has_change_seq {
        connection
            .execute(
                "ALTER TABLE sync_outbox ADD COLUMN change_seq INTEGER NOT NULL DEFAULT 1",
                [],
            )
            .map_err(|error| format!("Não foi possível atualizar a tabela sync_outbox: {error}"))?;
    }
    Ok(())
}

fn ensure_window(window: &WebviewWindow, expected: &str) -> Result<(), String> {
    if window.label() == expected {
        Ok(())
    } else {
        Err("Esta operação não é permitida nesta janela".to_string())
    }
}

fn validate_document(document: &SummaryDocument) -> Result<(), String> {
    if document
        .folder_id
        .as_ref()
        .is_some_and(|id| id.is_empty() || id.len() > 128)
    {
        return Err("A pasta do documento é inválida".into());
    }
    if document.id.trim().is_empty() || document.id.len() > 128 {
        return Err("O identificador do documento é inválido".to_string());
    }
    if document.title.trim().is_empty() || document.title.chars().count() > 240 {
        return Err("O título do documento é inválido".to_string());
    }
    if !document.blocks.is_array() {
        return Err("O conteúdo do documento deve ser uma lista de blocos".to_string());
    }
    validate_content_items(
        document.blocks.as_array().expect("blocks checked as array"),
        false,
    )?;
    Ok(())
}

fn normalize_legacy_document_json(value: &mut serde_json::Value) {
    let Some(blocks) = value
        .get_mut("blocks")
        .and_then(serde_json::Value::as_array_mut)
    else {
        return;
    };

    for block in blocks {
        let Some(items) = block
            .get_mut("items")
            .and_then(serde_json::Value::as_array_mut)
        else {
            continue;
        };

        for item in items {
            let Some(object) = item.as_object_mut() else {
                continue;
            };
            if !object.contains_key("kind")
                && object
                    .get("content")
                    .is_some_and(serde_json::Value::is_string)
            {
                object.insert(
                    "kind".to_string(),
                    serde_json::Value::String("text".to_string()),
                );
            }
        }
    }
}

fn deserialize_document_compat(data: &str) -> Result<SummaryDocument, String> {
    let mut value =
        serde_json::from_str::<serde_json::Value>(data).map_err(|error| error.to_string())?;
    normalize_legacy_document_json(&mut value);
    serde_json::from_value(value).map_err(|error| error.to_string())
}

fn validate_document_id(id: &str) -> Result<(), String> {
    if id.trim().is_empty() || id.len() > 128 {
        Err("O identificador do documento é inválido".to_string())
    } else {
        Ok(())
    }
}

fn validate_content_items(items: &[serde_json::Value], nested: bool) -> Result<(), String> {
    for item in items {
        let object = item
            .as_object()
            .ok_or_else(|| "Um bloco do documento não é um objeto válido".to_string())?;
        let id = object
            .get("id")
            .and_then(serde_json::Value::as_str)
            .ok_or_else(|| "Um bloco não possui identificador".to_string())?;
        if id.trim().is_empty() || id.len() > 128 {
            return Err("Um bloco possui identificador inválido".to_string());
        }
        if object
            .get("createdAt")
            .and_then(serde_json::Value::as_str)
            .is_none()
        {
            return Err("Um bloco não possui data de criação".to_string());
        }
        match object.get("kind").and_then(serde_json::Value::as_str) {
            Some("text") => {
                if object
                    .get("content")
                    .and_then(serde_json::Value::as_str)
                    .is_none()
                {
                    return Err("Um bloco de texto não possui conteúdo válido".to_string());
                }
                if nested && object.contains_key("items") {
                    return Err("Itens de tópico não podem conter outros itens".to_string());
                }
                if let Some(html) = object.get("html") {
                    if !html.is_string() {
                        return Err("A formatação HTML de um bloco é inválida".to_string());
                    }
                }
                if let Some(children) = object.get("items") {
                    let children = children.as_array().ok_or_else(|| {
                        "Os itens de um tópico devem formar uma lista".to_string()
                    })?;
                    validate_content_items(children, true)?;
                }
            }
            Some("image") => {
                let source = object
                    .get("src")
                    .and_then(serde_json::Value::as_str)
                    .ok_or_else(|| "Um bloco de imagem não possui dados válidos".to_string())?;
                let is_safe_data_image = source.starts_with("data:image/png;base64,")
                    || source.starts_with("data:image/jpeg;base64,")
                    || source.starts_with("data:image/webp;base64,")
                    || source.starts_with("data:image/gif;base64,");
                if !is_safe_data_image {
                    return Err(
                        "A imagem deve ser PNG, JPEG, WebP ou GIF incorporado ao documento"
                            .to_string(),
                    );
                }
                let width = object
                    .get("width")
                    .and_then(serde_json::Value::as_u64)
                    .ok_or_else(|| "A largura de uma imagem é inválida".to_string())?;
                let height = object
                    .get("height")
                    .and_then(serde_json::Value::as_u64)
                    .ok_or_else(|| "A altura de uma imagem é inválida".to_string())?;
                if width == 0
                    || height == 0
                    || width > u64::from(MAX_CAPTURE_DIMENSION)
                    || height > u64::from(MAX_CAPTURE_DIMENSION)
                    || width.saturating_mul(height) > MAX_CAPTURE_PIXELS
                {
                    return Err("As dimensões de uma imagem excedem os limites seguros".to_string());
                }
            }
            _ => return Err("Um bloco possui tipo desconhecido".to_string()),
        }
    }
    Ok(())
}

fn serialize_document(document: &SummaryDocument) -> Result<String, String> {
    validate_document(document)?;
    let data = serde_json::to_string(document)
        .map_err(|error| format!("Não foi possível serializar o documento: {error}"))?;
    if data.len() > MAX_DOCUMENT_BYTES {
        return Err("O documento excede o limite de 256 MB".to_string());
    }
    Ok(data)
}

fn save_document_in_transaction(
    transaction: &Transaction<'_>,
    document: &SummaryDocument,
) -> Result<(), String> {
    let data = serialize_document(document)?;
    let next_version: i64 = transaction
        .query_row(
            "SELECT COALESCE(MAX(version), 0) + 1 FROM document_versions WHERE document_id = ?1",
            params![document.id],
            |row| row.get(0),
        )
        .map_err(|error| format!("Não foi possível calcular a versão do documento: {error}"))?;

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
        .map_err(|error| format!("Não foi possível salvar o documento: {error}"))?;
    transaction
        .execute(
            "INSERT INTO document_versions (document_id, version, saved_at, updated_at, data)
             VALUES (?1, ?2, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), ?3, ?4)",
            params![document.id, next_version, document.updated_at, data],
        )
        .map_err(|error| format!("Não foi possível registrar o histórico do documento: {error}"))?;
    transaction
        .execute(
            "DELETE FROM document_versions
             WHERE document_id = ?1 AND version <= ?2",
            params![document.id, next_version - MAX_DOCUMENT_HISTORY],
        )
        .map_err(|error| format!("Não foi possível compactar o histórico do documento: {error}"))?;
    transaction
        .execute(
            "DELETE FROM deleted_documents WHERE id = ?1",
            params![document.id],
        )
        .map_err(|error| {
            format!("Não foi possível concluir a restauração do documento: {error}")
        })?;
    sync_store::enqueue_sync_operation(transaction, "document", &document.id, "upsert")?;
    Ok(())
}

fn current_timestamp() -> String {
    let millis = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis();
    millis.to_string()
}

fn database_timestamp(connection: &Connection) -> Result<String, String> {
    connection
        .query_row("SELECT strftime('%Y-%m-%dT%H:%M:%fZ', 'now')", [], |row| {
            row.get(0)
        })
        .map_err(|error| format!("Não foi possível obter a data do sistema: {error}"))
}

fn safe_timestamp(timestamp: &str) -> String {
    timestamp
        .chars()
        .filter(|character| character.is_ascii_alphanumeric())
        .collect()
}

fn backup_directory(app: &AppHandle) -> Result<PathBuf, String> {
    let documents = app
        .path()
        .document_dir()
        .map_err(|error| format!("Não foi possível localizar a pasta Documentos: {error}"))?;
    backup_directory_from_documents(&documents)
}

fn backup_directory_from_documents(documents: &Path) -> Result<PathBuf, String> {
    let directory = documents.join("ResumoSelect Backups");
    fs::create_dir_all(&directory)
        .map_err(|error| format!("Não foi possível criar a pasta de backups: {error}"))?;
    Ok(directory)
}

fn automatic_backup_files(directory: &Path) -> Result<Vec<PathBuf>, String> {
    let mut files = Vec::new();
    for entry in fs::read_dir(directory)
        .map_err(|error| format!("Não foi possível listar os backups automáticos: {error}"))?
    {
        let entry = entry
            .map_err(|error| format!("Não foi possível consultar um backup automático: {error}"))?;
        let file_type = entry
            .file_type()
            .map_err(|error| format!("Não foi possível validar um backup automático: {error}"))?;
        let name = entry.file_name();
        let name = name.to_string_lossy();
        if file_type.is_file()
            && name.starts_with(AUTOMATIC_BACKUP_PREFIX)
            && name.ends_with(".json")
        {
            files.push(entry.path());
        }
    }
    files.sort_by(|left, right| left.file_name().cmp(&right.file_name()));
    Ok(files)
}

fn prune_automatic_backups(directory: &Path, retention: usize) -> Vec<String> {
    let files = match automatic_backup_files(directory) {
        Ok(files) => files,
        Err(error) => return vec![error],
    };
    let remove_count = files.len().saturating_sub(retention);
    let mut warnings = Vec::new();
    for path in files.into_iter().take(remove_count) {
        if let Err(error) = fs::remove_file(&path) {
            warnings.push(format!(
                "Não foi possível remover o backup automático antigo {}: {error}",
                path.file_name()
                    .and_then(|name| name.to_str())
                    .unwrap_or("desconhecido")
            ));
        }
    }
    warnings
}

fn cleanup_stale_backup_temps(directory: &Path) -> Vec<String> {
    let mut warnings = Vec::new();
    let entries = match fs::read_dir(directory) {
        Ok(entries) => entries,
        Err(error) => {
            return vec![format!(
                "Não foi possível verificar arquivos temporários de backup: {error}"
            )]
        }
    };
    for entry in entries {
        let entry = match entry {
            Ok(entry) => entry,
            Err(error) => {
                warnings.push(format!(
                    "Não foi possível consultar um arquivo temporário de backup: {error}"
                ));
                continue;
            }
        };
        let name = entry.file_name();
        let name = name.to_string_lossy();
        if !name.starts_with(&format!(".{AUTOMATIC_BACKUP_PREFIX}")) || !name.ends_with(".tmp") {
            continue;
        }
        let is_stale = entry
            .metadata()
            .and_then(|metadata| metadata.modified())
            .and_then(|modified| modified.elapsed().map_err(std::io::Error::other))
            .map(|age| age >= Duration::from_secs(24 * 60 * 60))
            .unwrap_or(false);
        if is_stale {
            if let Err(error) = fs::remove_file(entry.path()) {
                warnings.push(format!(
                    "Não foi possível remover um arquivo temporário de backup antigo: {error}"
                ));
            }
        }
    }
    warnings
}

fn table_count(connection: &Connection, table: &str) -> Result<i64, String> {
    let query = match table {
        "documents" => "SELECT COUNT(*) FROM documents",
        "document_versions" => "SELECT COUNT(*) FROM document_versions",
        "deleted_documents" => "SELECT COUNT(*) FROM deleted_documents",
        _ => return Err("Tabela de diagnóstico desconhecida".to_string()),
    };
    connection
        .query_row(query, [], |row| row.get(0))
        .map_err(|error| format!("Não foi possível obter as estatísticas locais: {error}"))
}

fn build_diagnostic_report(
    connection: &Connection,
    database: &Path,
    audio: audio_runtime::AudioRuntimeSnapshot,
) -> Result<DiagnosticReport, String> {
    let database_bytes = fs::metadata(database)
        .map(|metadata| metadata.len())
        .unwrap_or(0);
    let wal_bytes = fs::metadata(database.with_extension("sqlite-wal"))
        .map(|metadata| metadata.len())
        .unwrap_or(0);
    let journal_mode = connection
        .query_row("PRAGMA journal_mode", [], |row| row.get(0))
        .map_err(|error| format!("Não foi possível consultar o modo do SQLite: {error}"))?;
    let schema_version = connection
        .query_row("PRAGMA user_version", [], |row| row.get(0))
        .map_err(|error| format!("Não foi possível consultar a versão do SQLite: {error}"))?;

    Ok(DiagnosticReport {
        report_schema_version: 2,
        generated_at: database_timestamp(connection)?,
        application: DiagnosticApplication {
            name: "ResumoSelect",
            version: env!("CARGO_PKG_VERSION"),
        },
        runtime: DiagnosticRuntime {
            os: std::env::consts::OS,
            arch: std::env::consts::ARCH,
        },
        storage: DiagnosticStorage {
            database_file: database
                .file_name()
                .and_then(|name| name.to_str())
                .unwrap_or("resumoselect.sqlite")
                .to_string(),
            database_bytes,
            wal_bytes,
            document_count: table_count(connection, "documents")?,
            version_count: table_count(connection, "document_versions")?,
            deleted_document_count: table_count(connection, "deleted_documents")?,
            journal_mode,
            schema_version,
        },
        audio: DiagnosticAudio {
            state: audio.state,
            backend: audio.backend,
            reconnect_count: audio.reconnect_count,
            last_error: audio.last_error,
        },
    })
}

fn temporary_path(destination: &Path) -> Result<PathBuf, String> {
    let file_name = destination
        .file_name()
        .and_then(|name| name.to_str())
        .ok_or_else(|| "Nome de arquivo inválido".to_string())?;
    Ok(destination.with_file_name(format!(
        ".{file_name}.{}.{}.tmp",
        std::process::id(),
        current_timestamp()
    )))
}

#[cfg(windows)]
fn replace_file(source: &Path, destination: &Path) -> Result<(), String> {
    use std::os::windows::ffi::OsStrExt;

    let source_wide: Vec<u16> = source.as_os_str().encode_wide().chain(Some(0)).collect();
    let destination_wide: Vec<u16> = destination
        .as_os_str()
        .encode_wide()
        .chain(Some(0))
        .collect();
    unsafe {
        MoveFileExW(
            windows::core::PCWSTR(source_wide.as_ptr()),
            windows::core::PCWSTR(destination_wide.as_ptr()),
            MOVEFILE_REPLACE_EXISTING | MOVEFILE_WRITE_THROUGH,
        )
        .map_err(|error| format!("Não foi possível substituir o arquivo com segurança: {error}"))
    }
}

#[cfg(not(windows))]
fn replace_file(source: &Path, destination: &Path) -> Result<(), String> {
    fs::rename(source, destination)
        .map_err(|error| format!("Não foi possível substituir o arquivo com segurança: {error}"))
}

fn write_file_atomically(destination: &Path, bytes: &[u8]) -> Result<(), String> {
    let temp = temporary_path(destination)?;
    let result = (|| {
        let mut file = fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&temp)
            .map_err(|error| format!("Não foi possível criar o arquivo temporário: {error}"))?;
        file.write_all(bytes)
            .map_err(|error| format!("Não foi possível gravar o arquivo temporário: {error}"))?;
        file.sync_all().map_err(|error| {
            format!("Não foi possível confirmar a gravação do arquivo: {error}")
        })?;
        drop(file);
        replace_file(&temp, destination)
    })();
    if result.is_err() {
        let _ = fs::remove_file(&temp);
    }
    result
}

fn code_from_token(token: &str) -> Option<Code> {
    match token.to_ascii_uppercase().as_str() {
        "A" => Some(Code::KeyA),
        "B" => Some(Code::KeyB),
        "C" => Some(Code::KeyC),
        "D" => Some(Code::KeyD),
        "E" => Some(Code::KeyE),
        "F" => Some(Code::KeyF),
        "G" => Some(Code::KeyG),
        "H" => Some(Code::KeyH),
        "I" => Some(Code::KeyI),
        "J" => Some(Code::KeyJ),
        "K" => Some(Code::KeyK),
        "L" => Some(Code::KeyL),
        "M" => Some(Code::KeyM),
        "N" => Some(Code::KeyN),
        "O" => Some(Code::KeyO),
        "P" => Some(Code::KeyP),
        "Q" => Some(Code::KeyQ),
        "R" => Some(Code::KeyR),
        "S" => Some(Code::KeyS),
        "T" => Some(Code::KeyT),
        "U" => Some(Code::KeyU),
        "V" => Some(Code::KeyV),
        "W" => Some(Code::KeyW),
        "X" => Some(Code::KeyX),
        "Y" => Some(Code::KeyY),
        "Z" => Some(Code::KeyZ),
        "0" => Some(Code::Digit0),
        "1" => Some(Code::Digit1),
        "2" => Some(Code::Digit2),
        "3" => Some(Code::Digit3),
        "4" => Some(Code::Digit4),
        "5" => Some(Code::Digit5),
        "6" => Some(Code::Digit6),
        "7" => Some(Code::Digit7),
        "8" => Some(Code::Digit8),
        "9" => Some(Code::Digit9),
        "F1" => Some(Code::F1),
        "F2" => Some(Code::F2),
        "F3" => Some(Code::F3),
        "F4" => Some(Code::F4),
        "F5" => Some(Code::F5),
        "F6" => Some(Code::F6),
        "F7" => Some(Code::F7),
        "F8" => Some(Code::F8),
        "F9" => Some(Code::F9),
        "F10" => Some(Code::F10),
        "F11" => Some(Code::F11),
        "F12" => Some(Code::F12),
        "F13" => Some(Code::F13),
        "F14" => Some(Code::F14),
        "F15" => Some(Code::F15),
        "F16" => Some(Code::F16),
        "F17" => Some(Code::F17),
        "F18" => Some(Code::F18),
        "F19" => Some(Code::F19),
        "F20" => Some(Code::F20),
        "F21" => Some(Code::F21),
        "F22" => Some(Code::F22),
        "F23" => Some(Code::F23),
        "F24" => Some(Code::F24),
        "BACKQUOTE" | "`" => Some(Code::Backquote),
        "BACKSLASH" | "\\" => Some(Code::Backslash),
        "BRACKETLEFT" | "[" => Some(Code::BracketLeft),
        "BRACKETRIGHT" | "]" => Some(Code::BracketRight),
        "COMMA" | "," => Some(Code::Comma),
        "EQUAL" | "=" => Some(Code::Equal),
        "MINUS" | "-" => Some(Code::Minus),
        "PERIOD" | "." => Some(Code::Period),
        "QUOTE" | "'" => Some(Code::Quote),
        "SEMICOLON" | ";" => Some(Code::Semicolon),
        "SLASH" | "/" => Some(Code::Slash),
        "BACKSPACE" => Some(Code::Backspace),
        "ENTER" | "RETURN" => Some(Code::Enter),
        "ESC" | "ESCAPE" => Some(Code::Escape),
        "SPACE" | "ESPACO" => Some(Code::Space),
        "TAB" => Some(Code::Tab),
        "ARROWDOWN" | "DOWN" | "↓" => Some(Code::ArrowDown),
        "ARROWLEFT" | "LEFT" | "←" => Some(Code::ArrowLeft),
        "ARROWRIGHT" | "RIGHT" | "→" => Some(Code::ArrowRight),
        "ARROWUP" | "UP" | "↑" => Some(Code::ArrowUp),
        "DELETE" => Some(Code::Delete),
        "INSERT" => Some(Code::Insert),
        "HOME" => Some(Code::Home),
        "END" => Some(Code::End),
        "PAGEUP" => Some(Code::PageUp),
        "PAGEDOWN" => Some(Code::PageDown),
        _ => None,
    }
}

fn parse_shortcut(value: &str) -> Result<Shortcut, String> {
    let mut modifiers = Modifiers::empty();
    let mut code = None;

    for raw in value.split('+') {
        let token = raw.trim();
        match token.to_ascii_uppercase().as_str() {
            "ALT" | "OPTION" => modifiers |= Modifiers::ALT,
            "CTRL" | "CONTROL" => modifiers |= Modifiers::CONTROL,
            "SHIFT" => modifiers |= Modifiers::SHIFT,
            "CMD" | "COMMAND" | "META" | "WIN" | "WINDOWS" => modifiers |= Modifiers::SUPER,
            _ => code = code_from_token(token),
        }
    }

    code.map(|code| Shortcut::new(Some(modifiers), code))
        .ok_or_else(|| format!("Atalho inválido: {value}"))
}

fn parse_mouse_binding(value: &str) -> Result<Option<MouseBinding>, String> {
    let upper = value.trim().to_ascii_uppercase();
    let looks_like_mouse = upper.contains("MOUSE")
        || upper.contains("RODINHA")
        || upper.contains("BUTTON 4")
        || upper.contains("BUTTON 5");
    if !looks_like_mouse {
        return Ok(None);
    }

    let mut modifiers = Modifiers::empty();
    let mut button = None;
    for raw in value.split('+') {
        let token = raw.trim();
        let normalized = token.to_ascii_uppercase();
        match normalized.as_str() {
            "ALT" | "OPTION" => modifiers |= Modifiers::ALT,
            "CTRL" | "CONTROL" => modifiers |= Modifiers::CONTROL,
            "SHIFT" => modifiers |= Modifiers::SHIFT,
            "CMD" | "COMMAND" | "META" | "WIN" | "WINDOWS" => modifiers |= Modifiers::SUPER,
            token if token.contains("MIDDLE") || token.contains("RODINHA") => {
                button = Some(MouseButton::Middle)
            }
            token if token.contains("BUTTON 4") || token.contains("XBUTTON1") => {
                button = Some(MouseButton::Button4)
            }
            token if token.contains("BUTTON 5") || token.contains("XBUTTON2") => {
                button = Some(MouseButton::Button5)
            }
            _ if normalized.contains("MOUSE") => {}
            _ => {
                return Err(format!("Botão do mouse inválido: {value}"));
            }
        }
    }

    button
        .map(|button| Ok(Some(MouseBinding { button, modifiers })))
        .unwrap_or_else(|| Err(format!("Botão do mouse inválido: {value}")))
}

fn parse_binding(value: &str) -> Result<ShortcutBinding, String> {
    if value.trim().is_empty() {
        return Err("Atalho vazio: escolha uma tecla ou botão do mouse".to_string());
    }
    if let Some(mouse) = parse_mouse_binding(value)? {
        return Ok(ShortcutBinding::Mouse(mouse));
    }
    Ok(ShortcutBinding::Keyboard(parse_shortcut(value)?))
}

fn parse_optional_binding(value: Option<&String>) -> Result<Option<ShortcutBinding>, String> {
    match value.map(String::as_str).map(str::trim) {
        None | Some("") => Ok(None),
        Some(value) => parse_binding(value).map(Some),
    }
}

fn configured_shortcuts(config: &ShortcutConfig) -> Result<ParsedShortcutConfig, String> {
    Ok(ParsedShortcutConfig {
        primary: [
            parse_binding(&config.text)?,
            parse_binding(&config.image)?,
            parse_binding(&config.topic)?,
            parse_binding(&config.undo)?,
        ],
        alternatives: [
            parse_optional_binding(config.alternatives.text.as_ref())?,
            parse_optional_binding(config.alternatives.image.as_ref())?,
            parse_optional_binding(config.alternatives.topic.as_ref())?,
            parse_optional_binding(config.alternatives.undo.as_ref())?,
        ],
    })
}

fn validated_shortcuts(config: &ShortcutConfig) -> Result<ParsedShortcutConfig, String> {
    let shortcuts = configured_shortcuts(config)?;
    let labels = ["texto", "imagem", "topico", "desfazer"];
    let mut entries = Vec::with_capacity(8);

    for (index, binding) in shortcuts.primary.iter().enumerate() {
        entries.push((binding, labels[index].to_string()));
    }
    for (index, binding) in shortcuts.alternatives.iter().enumerate() {
        if let Some(binding) = binding {
            entries.push((binding, format!("{} (segundo atalho)", labels[index])));
        }
    }

    for left in 0..entries.len() {
        for right in (left + 1)..entries.len() {
            if entries[left].0 == entries[right].0 {
                return Err(format!(
                    "Atalho duplicado entre {} e {}: escolha combinações diferentes",
                    entries[left].1, entries[right].1
                ));
            }
        }
    }

    Ok(shortcuts)
}

fn keyboard_shortcuts(config: &ParsedShortcutConfig) -> Vec<Shortcut> {
    config
        .primary
        .iter()
        .chain(config.alternatives.iter().flatten())
        .filter_map(|binding| match binding {
            ShortcutBinding::Keyboard(shortcut) => Some(*shortcut),
            ShortcutBinding::Mouse(_) => None,
        })
        .collect()
}

fn mouse_bindings(config: &ParsedShortcutConfig) -> Vec<MouseBinding> {
    config
        .primary
        .iter()
        .chain(config.alternatives.iter().flatten())
        .filter_map(|binding| match binding {
            ShortcutBinding::Keyboard(_) => None,
            ShortcutBinding::Mouse(binding) => Some(*binding),
        })
        .collect()
}

fn register_shortcuts(app: &AppHandle, config: &ShortcutConfig) -> Result<(), String> {
    let shortcuts = validated_shortcuts(config)?;
    let keyboard_shortcuts = keyboard_shortcuts(&shortcuts);
    let mut registered_now = Vec::new();

    for shortcut in keyboard_shortcuts {
        if !app.global_shortcut().is_registered(shortcut) {
            if let Err(error) = app.global_shortcut().register(shortcut) {
                for registered in registered_now {
                    let _ = app.global_shortcut().unregister(registered);
                }
                return Err(format!(
                    "Atalho indisponivel: {error}. Feche outro aplicativo usando o mesmo atalho ou escolha outra combinacao."
                ));
            }
            registered_now.push(shortcut);
        }
    }
    Ok(())
}

fn unregister_shortcuts(app: &AppHandle, config: &ShortcutConfig) -> Result<(), String> {
    let shortcuts = validated_shortcuts(config)?;
    let keyboard_shortcuts = keyboard_shortcuts(&shortcuts);
    for shortcut in keyboard_shortcuts {
        if app.global_shortcut().is_registered(shortcut) {
            app.global_shortcut()
                .unregister(shortcut)
                .map_err(|error| format!("Não foi possível remover o atalho: {error}"))?;
        }
    }
    Ok(())
}

fn validate_capture_region(region: CaptureRegion) -> Result<(), String> {
    if region.width == 0 || region.height == 0 {
        return Err("Area de captura vazia".to_string());
    }
    if region.width > MAX_CAPTURE_DIMENSION || region.height > MAX_CAPTURE_DIMENSION {
        return Err("A captura excede o limite de 16384 pixels por dimensão".to_string());
    }
    let pixels = u64::from(region.width) * u64::from(region.height);
    if pixels > MAX_CAPTURE_PIXELS {
        return Err("A captura excede o limite seguro de 36 megapixels".to_string());
    }
    Ok(())
}

fn convert_gdi_bgrx_to_rgba(pixels: &mut [u8]) {
    for pixel in pixels.as_chunks_mut::<4>().0 {
        pixel.swap(0, 2);
        pixel[3] = 255;
    }
}

#[cfg(windows)]
fn capture_region_pixels(region: CaptureRegion) -> Result<Vec<u8>, String> {
    let width =
        i32::try_from(region.width).map_err(|_| "Largura de captura invalida".to_string())?;
    let height =
        i32::try_from(region.height).map_err(|_| "Altura de captura invalida".to_string())?;
    let byte_count = region
        .width
        .checked_mul(region.height)
        .and_then(|pixels| pixels.checked_mul(4))
        .ok_or_else(|| "Area de captura muito grande".to_string())? as usize;

    unsafe {
        let screen_dc = GetDC(None);
        if screen_dc.is_invalid() {
            return Err("Nao foi possivel acessar a tela do Windows".to_string());
        }

        let memory_dc = CreateCompatibleDC(Some(screen_dc));
        if memory_dc.is_invalid() {
            let _ = ReleaseDC(None, screen_dc);
            return Err("Nao foi possivel preparar a captura de tela".to_string());
        }

        let bitmap = CreateCompatibleBitmap(screen_dc, width, height);
        if bitmap.is_invalid() {
            let _ = DeleteDC(memory_dc);
            let _ = ReleaseDC(None, screen_dc);
            return Err("Nao foi possivel reservar a imagem da captura".to_string());
        }

        let previous = SelectObject(memory_dc, bitmap.into());
        let copied = BitBlt(
            memory_dc,
            0,
            0,
            width,
            height,
            Some(screen_dc),
            region.x,
            region.y,
            windows::Win32::Graphics::Gdi::ROP_CODE(SRCCOPY.0 | CAPTUREBLT.0),
        );
        let _ = SelectObject(memory_dc, previous);

        let mut bitmap_info = BITMAPINFO {
            bmiHeader: BITMAPINFOHEADER {
                biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
                biWidth: width,
                // Negative height returns pixels from top to bottom.
                biHeight: -height,
                biPlanes: 1,
                biBitCount: 32,
                biCompression: BI_RGB.0,
                ..Default::default()
            },
            ..Default::default()
        };
        let mut pixels = vec![0u8; byte_count];
        let read_lines = if copied.is_ok() {
            GetDIBits(
                screen_dc,
                bitmap,
                0,
                region.height,
                Some(pixels.as_mut_ptr().cast()),
                &mut bitmap_info,
                DIB_RGB_COLORS,
            )
        } else {
            0
        };

        let _ = DeleteObject(bitmap.into());
        let _ = DeleteDC(memory_dc);
        let _ = ReleaseDC(None, screen_dc);

        copied.map_err(|error| format!("Nao foi possivel copiar a tela: {error}"))?;
        if read_lines != height {
            return Err("O Windows nao retornou toda a area selecionada".to_string());
        }

        // GDI returns BGRX; PNG requires RGBA. No color filter or selection
        // overlay is applied to these source pixels.
        convert_gdi_bgrx_to_rgba(&mut pixels);
        Ok(pixels)
    }
}

#[cfg(not(windows))]
fn capture_region_pixels(_region: CaptureRegion) -> Result<Vec<u8>, String> {
    Err("A captura de imagem esta disponivel apenas no Windows".to_string())
}

fn capture_region(region: CaptureRegion) -> Result<CapturedImage, String> {
    license_runtime::require_valid_license()?;
    validate_capture_region(region)?;

    let png = std::panic::catch_unwind(|| {
        let pixels = capture_region_pixels(region)?;
        let image = ImageBuffer::<Rgba<u8>, Vec<u8>>::from_raw(region.width, region.height, pixels)
            .ok_or_else(|| "A imagem capturada possui dimensoes invalidas".to_string())?;
        let mut png = Vec::new();
        DynamicImage::ImageRgba8(image)
            .write_to(&mut std::io::Cursor::new(&mut png), ImageFormat::Png)
            .map_err(|error| format!("Nao foi possivel codificar a imagem: {error}"))?;
        Ok::<Vec<u8>, String>(png)
    })
    .map_err(|_| {
        "A captura de tela falhou nesta janela. Tente novamente ou selecione outra area."
            .to_string()
    })??;

    Ok(CapturedImage {
        data_url: format!(
            "data:image/png;base64,{}",
            general_purpose::STANDARD.encode(png)
        ),
        width: region.width,
        height: region.height,
    })
}

fn capture_region_with_timeout(
    region: CaptureRegion,
    timeout: Duration,
) -> Result<CapturedImage, String> {
    let (sender, receiver) = mpsc::channel();
    thread::spawn(move || {
        let _ = sender.send(capture_region(region));
    });

    receiver
        .recv_timeout(timeout)
        .map_err(|_| "A captura de tela demorou demais. O capturador do Windows pode estar em conflito; tente novamente.".to_string())?
}

#[cfg(windows)]
fn send_ctrl_c() -> Result<(), String> {
    fn keyboard_input(
        key: windows::Win32::UI::Input::KeyboardAndMouse::VIRTUAL_KEY,
        key_up: bool,
    ) -> INPUT {
        INPUT {
            r#type: INPUT_KEYBOARD,
            Anonymous: INPUT_0 {
                ki: KEYBDINPUT {
                    wVk: key,
                    wScan: 0,
                    dwFlags: if key_up {
                        KEYEVENTF_KEYUP
                    } else {
                        Default::default()
                    },
                    time: 0,
                    dwExtraInfo: 0,
                },
            },
        }
    }

    let inputs = [
        keyboard_input(VK_CONTROL, false),
        keyboard_input(VK_C, false),
        keyboard_input(VK_C, true),
        keyboard_input(VK_CONTROL, true),
    ];
    let sent = unsafe { SendInput(&inputs, std::mem::size_of::<INPUT>() as i32) };

    if sent == inputs.len() as u32 {
        Ok(())
    } else {
        Err("O Windows não aceitou o comando Ctrl+C".to_string())
    }
}

#[cfg(not(windows))]
fn send_ctrl_c() -> Result<(), String> {
    Err("A captura global de texto está disponível apenas no Windows".to_string())
}

#[cfg(windows)]
fn wait_for_alt_release() {
    for _ in 0..25 {
        let alt_is_down = unsafe { GetAsyncKeyState(VK_MENU.0 as i32) } < 0;
        if !alt_is_down {
            return;
        }
        thread::sleep(Duration::from_millis(12));
    }
}

#[cfg(not(windows))]
fn wait_for_alt_release() {}

#[cfg(windows)]
fn foreground_window_handle() -> Option<isize> {
    let window = unsafe { GetForegroundWindow() };
    if window.0.is_null() {
        None
    } else {
        Some(window.0 as isize)
    }
}

#[cfg(not(windows))]
fn foreground_window_handle() -> Option<isize> {
    None
}

#[cfg(windows)]
fn focus_capture_window(handle: Option<isize>) {
    if let Some(handle) = handle {
        let window = HWND(handle as *mut c_void);
        let _ = unsafe { SetForegroundWindow(window) };
        thread::sleep(Duration::from_millis(45));
    }
}

#[cfg(not(windows))]
fn focus_capture_window(_handle: Option<isize>) {}

fn begin_text_capture(app: &AppHandle) -> bool {
    app.try_state::<AppState>()
        .and_then(|state| {
            state
                .text_capture_in_progress
                .lock()
                .ok()
                .map(|mut active| {
                    if *active {
                        false
                    } else {
                        *active = true;
                        true
                    }
                })
        })
        .unwrap_or(false)
}

fn finish_text_capture(app: &AppHandle) {
    if let Some(state) = app.try_state::<AppState>() {
        if let Ok(mut active) = state.text_capture_in_progress.lock() {
            *active = false;
        }
    }
}

fn spawn_selected_text_capture(app: AppHandle, target_window: Option<isize>) {
    spawn_selected_capture(app, target_window, "text-captured");
}

fn spawn_selected_topic_capture(app: AppHandle, target_window: Option<isize>) {
    spawn_selected_capture(app, target_window, "topic-captured");
}

fn spawn_selected_capture(
    app: AppHandle,
    target_window: Option<isize>,
    success_event: &'static str,
) {
    if !begin_text_capture(&app) {
        let _ = app.emit(
            "text-capture-failed",
            "Captura de texto ja esta em andamento".to_string(),
        );
        return;
    }

    thread::spawn(move || {
        let result = capture_selected_text_value(target_window);
        finish_text_capture(&app);
        match result {
            Ok(text) => {
                let _ = app.emit(success_event, text);
            }
            Err(error) => {
                if error.starts_with("license_access_denied:") {
                    emit_license_access_denied(&app, error);
                } else {
                    let _ = app.emit("text-capture-failed", error);
                }
            }
        }
    });
}

#[cfg(windows)]
fn mouse_button_from_event(wparam: WPARAM, lparam: LPARAM) -> Option<MouseButton> {
    match wparam.0 as u32 {
        WM_MBUTTONDOWN | WM_MBUTTONUP => Some(MouseButton::Middle),
        WM_XBUTTONDOWN | WM_XBUTTONUP => {
            let hook_data = unsafe { *(lparam.0 as *const MSLLHOOKSTRUCT) };
            match ((hook_data.mouseData >> 16) & 0xffff) as u16 {
                XBUTTON1 => Some(MouseButton::Button4),
                XBUTTON2 => Some(MouseButton::Button5),
                _ => None,
            }
        }
        _ => None,
    }
}

#[cfg(windows)]
fn mouse_button_index(button: MouseButton) -> usize {
    match button {
        MouseButton::Middle => 0,
        MouseButton::Button4 => 1,
        MouseButton::Button5 => 2,
    }
}

#[cfg(windows)]
fn current_mouse_modifiers() -> Modifiers {
    let mut modifiers = Modifiers::empty();
    let is_down = |key: u16| unsafe { GetAsyncKeyState(i32::from(key)) < 0 };
    if is_down(VK_CONTROL.0) {
        modifiers |= Modifiers::CONTROL;
    }
    if is_down(VK_MENU.0) {
        modifiers |= Modifiers::ALT;
    }
    if is_down(VK_SHIFT.0) {
        modifiers |= Modifiers::SHIFT;
    }
    if is_down(VK_LWIN.0) || is_down(VK_RWIN.0) {
        modifiers |= Modifiers::SUPER;
    }
    modifiers
}

#[cfg(windows)]
fn is_mouse_binding_active(button: MouseButton, modifiers: Modifiers) -> bool {
    MOUSE_CAPTURE_BINDINGS
        .get()
        .and_then(|bindings| bindings.lock().ok())
        .is_some_and(|bindings| {
            bindings
                .iter()
                .any(|binding| binding.button == button && binding.modifiers == modifiers)
        })
}

#[cfg(windows)]
unsafe extern "system" fn mouse_shortcut_hook(
    code: i32,
    wparam: WPARAM,
    lparam: LPARAM,
) -> LRESULT {
    if code >= 0 && MOUSE_CAPTURE_ENABLED.load(Ordering::Relaxed) {
        if let Some(button) = mouse_button_from_event(wparam, lparam) {
            let index = mouse_button_index(button);
            match wparam.0 as u32 {
                WM_MBUTTONDOWN | WM_XBUTTONDOWN => {
                    let modifiers = current_mouse_modifiers();
                    if is_mouse_binding_active(button, modifiers) {
                        let foreground = unsafe { GetForegroundWindow() };
                        MOUSE_TARGET_WINDOWS[index].store(foreground.0 as isize, Ordering::Relaxed);
                        MOUSE_TARGET_MODIFIERS[index].store(modifiers.bits(), Ordering::Relaxed);
                        MOUSE_TARGET_ACTIVE[index].store(true, Ordering::Relaxed);
                        return LRESULT(1);
                    }
                }
                WM_MBUTTONUP | WM_XBUTTONUP => {
                    let target = MOUSE_TARGET_WINDOWS[index].swap(0, Ordering::Relaxed);
                    let modifier_bits = MOUSE_TARGET_MODIFIERS[index].swap(0, Ordering::Relaxed);
                    let was_active = MOUSE_TARGET_ACTIVE[index].swap(false, Ordering::Relaxed);
                    if was_active {
                        if let Some(sender) = MOUSE_CAPTURE_SENDER.get() {
                            let _ = sender.send(MouseShortcutEvent {
                                button,
                                modifiers: Modifiers::from_bits_retain(modifier_bits),
                                target_window: (target != 0).then_some(target),
                            });
                        }
                        return LRESULT(1);
                    }
                }
                _ => {}
            }
        }
    }

    unsafe { CallNextHookEx(None, code, wparam, lparam) }
}

#[cfg(windows)]
fn set_mouse_bindings(bindings: &[MouseBinding]) {
    let storage = MOUSE_CAPTURE_BINDINGS.get_or_init(|| Mutex::new(Vec::new()));
    if let Ok(mut current) = storage.lock() {
        current.clear();
        current.extend_from_slice(bindings);
    }
    for index in 0..MOUSE_TARGET_WINDOWS.len() {
        MOUSE_TARGET_WINDOWS[index].store(0, Ordering::Relaxed);
        MOUSE_TARGET_MODIFIERS[index].store(0, Ordering::Relaxed);
        MOUSE_TARGET_ACTIVE[index].store(false, Ordering::Relaxed);
    }
}

#[cfg(not(windows))]
fn set_mouse_bindings(_bindings: &[MouseBinding]) {}

#[cfg(windows)]
fn start_mouse_shortcut_capture(app: AppHandle) {
    MOUSE_CAPTURE_BINDINGS.get_or_init(|| Mutex::new(Vec::new()));
    let (sender, receiver) = mpsc::channel::<MouseShortcutEvent>();
    if MOUSE_CAPTURE_SENDER.set(sender).is_err() {
        return;
    }

    let capture_app = app.clone();
    thread::spawn(move || {
        while let Ok(event) = receiver.recv() {
            if !MOUSE_CAPTURE_ENABLED.load(Ordering::Relaxed) {
                continue;
            }
            let action = capture_app
                .try_state::<AppState>()
                .and_then(|state| {
                    state
                        .shortcut_settings
                        .lock()
                        .ok()
                        .map(|config| config.clone())
                })
                .and_then(|config| configured_shortcuts(&config).ok())
                .and_then(|config| {
                    config
                        .primary
                        .iter()
                        .enumerate()
                        .find_map(|(index, binding)| {
                            let binding = match binding {
                                ShortcutBinding::Mouse(binding) => binding,
                                ShortcutBinding::Keyboard(_) => return None,
                            };
                            (binding.button == event.button && binding.modifiers == event.modifiers)
                                .then_some(index)
                        })
                        .or_else(|| {
                            config
                                .alternatives
                                .iter()
                                .enumerate()
                                .filter_map(|(index, binding)| {
                                    binding.as_ref().map(|binding| (index, binding))
                                })
                                .find_map(|(index, binding)| {
                                    let binding = match binding {
                                        ShortcutBinding::Mouse(binding) => binding,
                                        ShortcutBinding::Keyboard(_) => return None,
                                    };
                                    (binding.button == event.button
                                        && binding.modifiers == event.modifiers)
                                        .then_some(index)
                                })
                        })
                });
            let Some(action) = action else {
                continue;
            };
            if action != 0 && action != 2 {
                if let Err(error) = license_runtime::require_valid_license() {
                    emit_license_access_denied(&capture_app, error);
                    continue;
                }
            }
            match action {
                0 => spawn_selected_text_capture(capture_app.clone(), event.target_window),
                1 => {
                    let _ = open_capture_overlay_internal(capture_app.clone());
                }
                2 => spawn_selected_topic_capture(capture_app.clone(), event.target_window),
                3 => {
                    let _ = capture_app.emit("undo-request", ());
                }
                _ => {}
            }
        }
    });

    thread::spawn(move || {
        let hook =
            match unsafe { SetWindowsHookExW(WH_MOUSE_LL, Some(mouse_shortcut_hook), None, 0) } {
                Ok(hook) => hook,
                Err(error) => {
                    let _ = app.emit(
                        "mouse-shortcut-capture-failed",
                        format!("Não foi possível ativar os atalhos do mouse: {error}"),
                    );
                    return;
                }
            };

        let mut message = MSG::default();
        while unsafe { GetMessageW(&mut message, None, 0, 0) }.as_bool() {
            unsafe {
                let _ = TranslateMessage(&message);
                let _ = DispatchMessageW(&message);
            }
        }
        let _ = unsafe { UnhookWindowsHookEx(hook) };
    });
}

#[cfg(not(windows))]
fn start_mouse_shortcut_capture(_app: AppHandle) {}

fn emit_license_access_denied(app: &AppHandle, error: String) {
    let _ = app.emit("license-access-denied", error);
}

fn handle_text_shortcut_event(app: &AppHandle, action: usize, state: ShortcutState) {
    match state {
        ShortcutState::Pressed => {
            if let Some(state) = app.try_state::<AppState>() {
                if let Ok(mut target) = state.text_capture_window.lock() {
                    *target = foreground_window_handle();
                }
            }
        }
        ShortcutState::Released => {
            let target_window = app.try_state::<AppState>().and_then(|state| {
                state
                    .text_capture_window
                    .lock()
                    .ok()
                    .and_then(|mut target| target.take())
            });
            if action == 0 {
                spawn_selected_text_capture(app.clone(), target_window);
            } else if action == 2 {
                spawn_selected_topic_capture(app.clone(), target_window);
            }
        }
    }
}

fn prepare_shortcut_audio(
    audio: &impl AudioControl,
    enabled: bool,
    was_enabled: bool,
) -> Result<(), String> {
    match (enabled, was_enabled) {
        (true, false) => audio.start(Duration::from_secs(2)),
        (false, true) => audio.stop(),
        _ => Ok(()),
    }
}

fn transition_error(
    primary_error: String,
    rollback_action: &str,
    rollback: Result<(), String>,
) -> String {
    match rollback {
        Ok(()) => primary_error,
        Err(rollback_error) => {
            format!("{primary_error} Falha ao {rollback_action}: {rollback_error}")
        }
    }
}

fn apply_shortcut_transition(
    audio: &impl AudioControl,
    shortcuts: &impl ShortcutControl,
    enabled: bool,
    was_enabled: bool,
) -> Result<(), String> {
    if enabled {
        prepare_shortcut_audio(audio, enabled, was_enabled)?;
    }

    if was_enabled {
        shortcuts.unregister_previous()?;
    }

    if enabled {
        if let Err(error) = shortcuts.register_next() {
            let (rollback_action, rollback) = if was_enabled {
                (
                    "restaurar os atalhos anteriores",
                    shortcuts.restore_previous(),
                )
            } else {
                ("encerrar o audio iniciado para os atalhos", audio.stop())
            };
            return Err(transition_error(error, rollback_action, rollback));
        }
        return Ok(());
    }

    if was_enabled {
        if let Err(error) = audio.stop() {
            return Err(transition_error(
                error,
                "restaurar os atalhos anteriores",
                shortcuts.restore_previous(),
            ));
        }
    }

    Ok(())
}

struct AppShortcutControl<'a> {
    app: &'a AppHandle,
    previous: &'a ShortcutConfig,
    next: &'a ShortcutConfig,
}

impl ShortcutControl for AppShortcutControl<'_> {
    fn unregister_previous(&self) -> Result<(), String> {
        unregister_shortcuts(self.app, self.previous)
    }

    fn register_next(&self) -> Result<(), String> {
        register_shortcuts(self.app, self.next)
    }

    fn restore_previous(&self) -> Result<(), String> {
        register_shortcuts(self.app, self.previous)
    }
}

#[tauri::command]
fn set_shortcuts_enabled(
    app: AppHandle,
    window: WebviewWindow,
    state: State<'_, AppState>,
    enabled: bool,
    shortcuts: Option<ShortcutConfig>,
) -> Result<(), String> {
    ensure_window(&window, "main")?;
    if enabled {
        license_runtime::require_valid_license()?;
    }
    let previous = state
        .shortcut_settings
        .lock()
        .map_err(|_| "Configuracao dos atalhos indisponivel".to_string())?
        .clone();
    let was_enabled = *state
        .shortcuts_enabled
        .lock()
        .map_err(|_| "Estado dos atalhos indisponivel".to_string())?;
    let next_config = shortcuts.unwrap_or(previous.clone());

    let parsed_next = validated_shortcuts(&next_config)?;

    let shortcut_control = AppShortcutControl {
        app: &app,
        previous: &previous,
        next: &next_config,
    };
    apply_shortcut_transition(
        &state.audio_runtime,
        &shortcut_control,
        enabled,
        was_enabled,
    )?;

    let next_mouse_bindings = if enabled {
        mouse_bindings(&parsed_next)
    } else {
        Vec::new()
    };
    set_mouse_bindings(&next_mouse_bindings);

    *state
        .shortcut_settings
        .lock()
        .map_err(|_| "Configuracao dos atalhos indisponivel".to_string())? = next_config.clone();
    *state
        .shortcuts_enabled
        .lock()
        .map_err(|_| "Estado dos atalhos indisponivel".to_string())? = enabled;
    #[cfg(windows)]
    MOUSE_CAPTURE_ENABLED.store(enabled, Ordering::Relaxed);
    Ok(())
}
#[tauri::command]
fn capture_selected_text(window: WebviewWindow) -> Result<CapturedText, String> {
    ensure_window(&window, "main")?;
    capture_selected_text_value(None)
}

fn capture_selected_text_value(target_window: Option<isize>) -> Result<CapturedText, String> {
    const CLIPBOARD_POLL_ATTEMPTS: usize = 38;
    const CLIPBOARD_POLL_INTERVAL: Duration = Duration::from_millis(15);

    license_runtime::require_valid_license()?;
    let mut clipboard =
        Clipboard::new().map_err(|error| format!("Área de transferência indisponível: {error}"))?;
    let previous_text = clipboard.get_text().ok();
    let previous_html = clipboard.get().html().ok();
    // Reading a large image from the clipboard can take hundreds of
    // milliseconds. Text and HTML are restored first, so only image-only
    // clipboard contents need the expensive read.
    let previous_image = if previous_text.is_none() && previous_html.is_none() {
        clipboard.get_image().ok()
    } else {
        None
    };
    let marker = format!(
        "__RESUMOSELECT_COPY_MARKER_{}__",
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|duration| duration.as_nanos())
            .unwrap_or_default()
    );

    clipboard
        .set_text(marker.clone())
        .map_err(|error| format!("Não foi possível preparar a área de transferência: {error}"))?;

    wait_for_alt_release();
    focus_capture_window(target_window);
    send_ctrl_c()?;

    let mut copied = false;
    let mut captured_text = String::new();
    let mut captured_html = None;
    for _ in 0..CLIPBOARD_POLL_ATTEMPTS {
        thread::sleep(CLIPBOARD_POLL_INTERVAL);
        let mut current_clipboard = match Clipboard::new() {
            Ok(clipboard) => clipboard,
            Err(_) => continue,
        };
        let current = current_clipboard.get_text().unwrap_or_default();

        if current != marker {
            copied = true;
            captured_text = current;
            captured_html = current_clipboard.get().html().ok();
            break;
        }
    }

    if let Some(previous_html) = previous_html {
        let _ = clipboard.set_html(previous_html, previous_text);
    } else if let Some(previous) = previous_text {
        let _ = clipboard.set_text(previous);
    } else if let Some(previous) = previous_image {
        let _ = clipboard.set_image(previous);
    }

    if !copied || captured_text.trim().is_empty() {
        return Err("Nenhum texto foi copiado pelo atalho".to_string());
    }

    Ok(CapturedText {
        text: captured_text,
        html: captured_html,
    })
}

#[tauri::command]
fn capture_screenshot_region(
    window: WebviewWindow,
    region: CaptureRegion,
) -> Result<CapturedImage, String> {
    ensure_window(&window, "main")?;
    capture_region(region)
}

#[cfg(windows)]
fn append_wave_header(wav: &mut Vec<u8>, sample_count: usize, sample_rate: u32) {
    let data_bytes = (sample_count * 2) as u32;
    wav.extend_from_slice(b"RIFF");
    wav.extend_from_slice(&(36 + data_bytes).to_le_bytes());
    wav.extend_from_slice(b"WAVEfmt ");
    wav.extend_from_slice(&16u32.to_le_bytes());
    wav.extend_from_slice(&1u16.to_le_bytes());
    wav.extend_from_slice(&1u16.to_le_bytes());
    wav.extend_from_slice(&sample_rate.to_le_bytes());
    wav.extend_from_slice(&(sample_rate * 2).to_le_bytes());
    wav.extend_from_slice(&2u16.to_le_bytes());
    wav.extend_from_slice(&16u16.to_le_bytes());
    wav.extend_from_slice(b"data");
    wav.extend_from_slice(&data_bytes.to_le_bytes());
}

#[cfg(windows)]
fn build_capture_sound(kind: &str) -> Vec<u8> {
    build_capture_sound_with_preroll(kind, 320)
}

#[cfg(windows)]
fn build_capture_sound_without_preroll(kind: &str) -> Vec<u8> {
    build_capture_sound_with_preroll(kind, 0)
}

#[cfg(windows)]
fn build_capture_sound_with_preroll(kind: &str, preroll_milliseconds: usize) -> Vec<u8> {
    let sample_rate = 44_100u32;
    // Some Windows audio drivers take up to 300 ms to resume from their idle
    // D3 state. Keep the stream inaudible during that transition so the
    // existing confirmation starts only after the endpoint is ready.
    let wake_preroll_samples = (sample_rate as usize * preroll_milliseconds) / 1_000;
    let kind = CaptureSoundKind::try_from(kind).unwrap_or(CaptureSoundKind::Text);
    let tones = sound_profile(kind);
    let gap_samples = (sample_rate as f32 * 0.015) as usize;
    let sample_count: usize = wake_preroll_samples
        + tones
            .iter()
            .map(|tone| (sample_rate as f32 * tone.duration_seconds) as usize + gap_samples)
            .sum::<usize>();
    let mut wav = Vec::with_capacity(44 + sample_count * 2);

    append_wave_header(&mut wav, sample_count, sample_rate);

    for _ in 0..wake_preroll_samples {
        wav.extend_from_slice(&0i16.to_le_bytes());
    }

    for tone in tones {
        let tone_samples = (sample_rate as f32 * tone.duration_seconds) as usize;
        for index in 0..tone_samples {
            let t = index as f32 / sample_rate as f32;
            let fade_in = (index as f32 / (sample_rate as f32 * 0.006)).min(1.0);
            let fade_out = ((tone_samples - index) as f32 / (sample_rate as f32 * 0.012)).min(1.0);
            let envelope = fade_in.min(fade_out);
            let value =
                (t * tone.frequency_hz * std::f32::consts::TAU).sin() * tone.gain * envelope;
            wav.extend_from_slice(&((value * i16::MAX as f32) as i16).to_le_bytes());
        }
        for _ in 0..gap_samples {
            wav.extend_from_slice(&0i16.to_le_bytes());
        }
    }

    wav
}

#[cfg(windows)]
fn play_capture_sound_blocking(kind: &str, endpoint_ready: bool) -> Result<(), String> {
    let _playback_guard = CAPTURE_SOUND_PLAYBACK_LOCK
        .lock()
        .map_err(|_| "Fila de sons de captura indisponivel".to_string())?;
    let play_wav = |wav: &[u8]| unsafe {
        PlaySoundW(
            PCWSTR(wav.as_ptr() as *const u16),
            None,
            SND_MEMORY | SND_SYNC | SND_NODEFAULT,
        )
    };

    // The persistent endpoint is already active while shortcuts are enabled,
    // so the normal path starts immediately. If it is unavailable, start with
    // the longer wake-up version for devices that were put into an idle state.
    let primary = if endpoint_ready {
        build_capture_sound_without_preroll(kind)
    } else {
        build_capture_sound(kind)
    };
    let retry = if endpoint_ready {
        build_capture_sound(kind)
    } else {
        build_capture_sound_without_preroll(kind)
    };
    if play_wav(&primary).as_bool() || play_wav(&retry).as_bool() {
        Ok(())
    } else {
        Err("Windows nao conseguiu reproduzir o som de captura".to_string())
    }
}

#[tauri::command]
async fn play_capture_sound(window: WebviewWindow, kind: String) -> Result<(), String> {
    ensure_window(&window, "main")?;
    #[cfg(windows)]
    {
        let sound_kind = CaptureSoundKind::try_from(kind.as_str())
            .map_err(|_| format!("Tipo de som de captura invalido: {kind}"))?;
        let endpoint_ready = window.try_state::<AppState>().is_some_and(|state| {
            state.audio_runtime.snapshot().state == audio_runtime::AudioRuntimeState::Ready
        });
        let native_result = match tauri::async_runtime::spawn_blocking(move || {
            play_capture_sound_blocking(sound_kind.as_str(), endpoint_ready)
        })
        .await
        {
            Ok(result) => result,
            Err(error) => Err(format!("Falha ao executar o som de captura: {error}")),
        };
        let route = if let Some(state) = window.try_state::<AppState>() {
            capture_sound_route(
                native_result.is_ok(),
                Some(&state.audio_runtime),
                sound_kind,
            )
        } else {
            capture_sound_route(native_result.is_ok(), None, sound_kind)
        };
        match route {
            CaptureSoundRoute::Native | CaptureSoundRoute::Queued => Ok(()),
            CaptureSoundRoute::Unavailable => native_result,
        }
    }

    #[cfg(not(windows))]
    {
        let _ = kind;
        Err("Som nativo indisponivel nesta plataforma".to_string())
    }
}

#[cfg(any(windows, test))]
fn capture_sound_route(
    native_playback_succeeded: bool,
    queue: Option<&dyn CaptureSoundQueue>,
    kind: CaptureSoundKind,
) -> CaptureSoundRoute {
    if native_playback_succeeded {
        CaptureSoundRoute::Native
    } else if queue.is_some_and(|queue| queue.enqueue(kind).is_ok()) {
        CaptureSoundRoute::Queued
    } else {
        CaptureSoundRoute::Unavailable
    }
}

#[tauri::command]
fn open_capture_overlay_internal(app: AppHandle) -> Result<(), String> {
    license_runtime::require_valid_license()?;
    if let Some(existing) = app.get_webview_window("capture") {
        let _ = existing.close();
    }

    let result: Result<(), String> = (|| {
        let cursor = app
            .cursor_position()
            .map_err(|error| format!("Nao foi possivel localizar o cursor: {error}"))?;
        let monitor = app
            .monitor_from_point(cursor.x, cursor.y)
            .map_err(|error| format!("Nao foi possivel localizar o monitor ativo: {error}"))?
            .or_else(|| app.primary_monitor().ok().flatten())
            .ok_or_else(|| "Nenhum monitor disponivel para captura".to_string())?;

        let position = monitor.position();
        let size = monitor.size();
        let scale = monitor.scale_factor();

        if let Some(state) = app.try_state::<AppState>() {
            *state
                .capture_background
                .lock()
                .map_err(|_| "Estado da captura indisponivel".to_string())? = None;
        }

        let window = WebviewWindowBuilder::new(
            &app,
            "capture",
            WebviewUrl::App("index.html?capture=1".into()),
        )
        .title("Selecionar area")
        .decorations(false)
        .resizable(false)
        .transparent(true)
        .always_on_top(true)
        .skip_taskbar(true)
        .position(position.x as f64 / scale, position.y as f64 / scale)
        .inner_size(size.width as f64 / scale, size.height as f64 / scale)
        .focused(true)
        .devtools(cfg!(debug_assertions))
        .build()
        .map_err(|error| format!("Nao foi possivel abrir a captura de imagem: {error}"))?;

        window
            .set_focus()
            .map_err(|error| format!("Nao foi possivel focar a captura de imagem: {error}"))?;

        let app_for_watchdog = app.clone();
        thread::spawn(move || {
            thread::sleep(Duration::from_secs(45));
            if app_for_watchdog.get_webview_window("capture").is_some() {
                let _ = app_for_watchdog.emit(
                    "image-capture-failed",
                    "Captura encerrada por tempo limite".to_string(),
                );
                let _ = cancel_image_capture_internal(app_for_watchdog);
            }
        });

        Ok(())
    })();

    if let Err(error) = &result {
        restore_main_window(&app);
        let _ = app.emit("image-capture-failed", error.clone());
    }

    result
}

#[tauri::command]
fn open_capture_overlay(app: AppHandle, window: WebviewWindow) -> Result<(), String> {
    ensure_window(&window, "main")?;
    open_capture_overlay_internal(app)
}
#[tauri::command]
fn get_capture_background(
    window: WebviewWindow,
    state: State<'_, AppState>,
) -> Result<Option<CapturedImage>, String> {
    ensure_window(&window, "capture")?;
    Ok(state
        .capture_background
        .lock()
        .map_err(|_| "Estado da captura indisponível".to_string())?
        .clone())
}

fn restore_main_window(app: &AppHandle) {
    let should_restore = app
        .try_state::<AppState>()
        .and_then(|state| {
            state
                .main_hidden_for_capture
                .lock()
                .ok()
                .map(|hidden| *hidden)
        })
        .unwrap_or(false);

    if should_restore {
        if let Some(main) = app.get_webview_window("main") {
            let _ = main.show();
            let _ = main.set_focus();
        }
        if let Some(state) = app.try_state::<AppState>() {
            if let Ok(mut hidden) = state.main_hidden_for_capture.lock() {
                *hidden = false;
            }
        }
    }
}

fn cancel_image_capture_internal(app: AppHandle) -> Result<(), String> {
    if let Some(window) = app.get_webview_window("capture") {
        let _ = window.close();
    }
    if let Some(state) = app.try_state::<AppState>() {
        if let Ok(mut background) = state.capture_background.lock() {
            *background = None;
        }
    }
    restore_main_window(&app);
    let _ = app.emit("image-capture-cancelled", ());
    Ok(())
}

#[tauri::command]
fn cancel_image_capture(app: AppHandle, window: WebviewWindow) -> Result<(), String> {
    ensure_window(&window, "capture")?;
    cancel_image_capture_internal(app)
}

#[tauri::command]
fn finish_image_capture(
    app: AppHandle,
    window: WebviewWindow,
    region: CaptureRegion,
) -> Result<(), String> {
    ensure_window(&window, "capture")?;
    if let Err(error) = license_runtime::require_valid_license() {
        let _ = cancel_image_capture_internal(app);
        return Err(error);
    }
    // Hide first, then wait for DWM to present the screen without our
    // translucent selector. Closing alone is asynchronous and could leave the
    // green selection layer in the next GDI frame.
    window
        .hide()
        .map_err(|error| format!("Nao foi possivel ocultar a selecao: {error}"))?;
    #[cfg(windows)]
    unsafe {
        let _ = DwmFlush();
    }
    thread::sleep(Duration::from_millis(50));
    let _ = window.close();

    let image = capture_region_with_timeout(region, Duration::from_millis(2200));
    if let Some(state) = app.try_state::<AppState>() {
        if let Ok(mut background) = state.capture_background.lock() {
            *background = None;
        }
    }
    restore_main_window(&app);
    let image = image?;
    app.emit("image-captured", image)
        .map_err(|error| format!("Não foi possível enviar a imagem capturada: {error}"))?;
    Ok(())
}

#[tauri::command]
fn save_binary_file(
    app: AppHandle,
    window: WebviewWindow,
    bytes: Vec<u8>,
    default_name: String,
    filters: Vec<String>,
) -> Result<bool, String> {
    ensure_window(&window, "main")?;
    if bytes.len() > MAX_BINARY_FILE_BYTES {
        return Err("O arquivo excede o limite de 512 MB".to_string());
    }
    let mut dialog = app.dialog().file().set_file_name(&default_name);
    for filter in filters {
        dialog = dialog.add_filter(filter.to_uppercase(), &[filter.as_str()]);
    }

    let Some(path) = dialog.blocking_save_file() else {
        return Ok(false);
    };

    write_file_atomically(
        path.as_path()
            .ok_or_else(|| "Caminho de salvamento inválido".to_string())?,
        &bytes,
    )?;
    Ok(true)
}

#[tauri::command]
fn save_document_state(
    app: AppHandle,
    window: WebviewWindow,
    document: SummaryDocument,
) -> Result<(), String> {
    ensure_window(&window, "main")?;
    license_runtime::require_valid_license()?;
    let mut connection = open_database(&app)?;
    let transaction = connection
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(|error| format!("Não foi possível iniciar a gravação do documento: {error}"))?;
    save_document_in_transaction(&transaction, &document)?;
    transaction
        .commit()
        .map_err(|error| format!("Não foi possível confirmar a gravação do documento: {error}"))?;
    Ok(())
}

#[tauri::command]
fn delete_document(app: AppHandle, window: WebviewWindow, id: String) -> Result<(), String> {
    ensure_window(&window, "main")?;
    license_runtime::require_valid_license()?;
    if id.trim().is_empty() || id.len() > 128 {
        return Err("O identificador do documento é inválido".to_string());
    }
    let mut connection = open_database(&app)?;
    let transaction = connection
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(|error| format!("Não foi possível iniciar a exclusão do documento: {error}"))?;
    let archived = transaction
        .execute(
            "INSERT INTO deleted_documents (id, title, deleted_at, data)
             SELECT id, title, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), data
             FROM documents WHERE id = ?1
             ON CONFLICT(id) DO UPDATE SET
                title = excluded.title,
                deleted_at = excluded.deleted_at,
                data = excluded.data",
            params![id],
        )
        .map_err(|error| format!("Não foi possível preservar o documento excluído: {error}"))?;
    if archived == 0 {
        return Err("O documento não foi encontrado; nada foi excluído".to_string());
    }
    transaction
        .execute("DELETE FROM documents WHERE id = ?1", params![id])
        .map_err(|error| format!("Não foi possível apagar o documento: {error}"))?;
    sync_store::enqueue_sync_operation(&transaction, "document", &id, "trash")?;
    transaction
        .commit()
        .map_err(|error| format!("Não foi possível confirmar a exclusão do documento: {error}"))?;
    Ok(())
}

fn load_documents_from_connection(connection: &Connection) -> Result<Vec<SummaryDocument>, String> {
    let mut statement = connection
        .prepare("SELECT id, data FROM documents ORDER BY updated_at DESC")
        .map_err(|error| format!("Não foi possível ler os documentos: {error}"))?;
    let rows = statement
        .query_map([], |row| {
            Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
        })
        .map_err(|error| format!("Não foi possível consultar os documentos: {error}"))?;

    let mut documents = Vec::new();
    for row in rows {
        let (id, data) = row.map_err(|error| format!("Documento inválido no SQLite: {error}"))?;
        let document = deserialize_document_compat(&data)
            .map_err(|error| format!("O documento {id} está corrompido: {error}"))?;
        validate_document(&document)?;
        documents.push(document);
    }
    Ok(documents)
}

fn list_deleted_documents_from_connection(
    connection: &Connection,
) -> Result<Vec<DeletedDocumentMetadata>, String> {
    let mut statement = connection
        .prepare(
            "SELECT id, title, deleted_at, length(CAST(data AS BLOB))
             FROM deleted_documents ORDER BY deleted_at DESC, id ASC",
        )
        .map_err(|error| format!("Não foi possível ler a lixeira: {error}"))?;
    let rows = statement
        .query_map([], |row| {
            let size: i64 = row.get(3)?;
            Ok(DeletedDocumentMetadata {
                id: row.get(0)?,
                title: row.get(1)?,
                deleted_at: row.get(2)?,
                size_bytes: u64::try_from(size).unwrap_or(0),
            })
        })
        .map_err(|error| format!("Não foi possível consultar a lixeira: {error}"))?;
    let mut documents = Vec::new();
    for row in rows {
        let metadata = row.map_err(|error| format!("Item inválido na lixeira: {error}"))?;
        validate_document_id(&metadata.id)?;
        if metadata.title.trim().is_empty() || metadata.title.chars().count() > 240 {
            return Err(format!(
                "O documento {} possui título inválido na lixeira",
                metadata.id
            ));
        }
        documents.push(metadata);
    }
    Ok(documents)
}

fn restore_deleted_document_in_transaction(
    transaction: &Transaction<'_>,
    id: &str,
) -> Result<SummaryDocument, String> {
    validate_document_id(id)?;
    let active: bool = transaction
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM documents WHERE id=?1)",
            params![id],
            |row| row.get(0),
        )
        .map_err(|e| e.to_string())?;
    if active {
        return Err(
            "Um documento com este identificador já está ativo; nenhum documento foi substituído."
                .into(),
        );
    }
    let data = transaction
        .query_row(
            "SELECT data FROM deleted_documents WHERE id = ?1",
            params![id],
            |row| row.get::<_, String>(0),
        )
        .optional()
        .map_err(|error| format!("Não foi possível ler o documento excluído: {error}"))?
        .ok_or_else(|| "O documento não foi encontrado na lixeira".to_string())?;
    if data.len() > MAX_DOCUMENT_BYTES {
        return Err("O documento na lixeira excede o limite de 256 MB".to_string());
    }
    let document = deserialize_document_compat(&data)
        .map_err(|error| format!("O documento na lixeira está corrompido: {error}"))?;
    if document.id != id {
        return Err("O documento na lixeira possui identificador inconsistente".to_string());
    }
    validate_document(&document)?;
    save_document_in_transaction(transaction, &document)?;
    Ok(document)
}

fn permanently_delete_document_in_transaction(
    transaction: &Transaction<'_>,
    id: &str,
) -> Result<(), String> {
    validate_document_id(id)?;
    let removed = transaction
        .execute("DELETE FROM deleted_documents WHERE id = ?1", params![id])
        .map_err(|error| format!("Não foi possível excluir o documento da lixeira: {error}"))?;
    if removed == 0 {
        return Err("O documento não foi encontrado na lixeira".to_string());
    }
    transaction
        .execute(
            "DELETE FROM document_versions WHERE document_id = ?1",
            params![id],
        )
        .map_err(|error| format!("Não foi possível excluir o histórico do documento: {error}"))?;
    Ok(())
}

fn build_automatic_backup(connection: &Connection) -> Result<EditableBackup, String> {
    let documents = load_documents_from_connection(connection)?;
    if documents.is_empty() {
        return Err("Não há documentos para incluir no backup automático".to_string());
    }
    Ok(EditableBackup {
        schema_version: BACKUP_SCHEMA_VERSION,
        exported_at: database_timestamp(connection)?,
        documents,
        folders: library::folders(connection)?,
    })
}

fn build_recovery_backup(
    documents: Vec<SummaryDocument>,
    generated_at: String,
) -> Result<(EditableBackup, Vec<u8>), String> {
    if documents.is_empty() {
        return Err("recovery_snapshot_empty".to_string());
    }
    if documents.len() > MAX_RECOVERY_DOCUMENTS {
        return Err("recovery_snapshot_document_limit".to_string());
    }

    let mut ids = HashSet::with_capacity(documents.len());
    let mut estimated_bytes = 0_usize;
    for document in &documents {
        if !ids.insert(document.id.clone()) {
            return Err("recovery_snapshot_duplicate_document".to_string());
        }
        estimated_bytes = estimated_bytes
            .checked_add(serialize_document(document)?.len())
            .ok_or_else(|| "recovery_snapshot_too_large".to_string())?;
        if estimated_bytes > MAX_BINARY_FILE_BYTES {
            return Err("recovery_snapshot_too_large".to_string());
        }
    }

    let backup = EditableBackup {
        schema_version: BACKUP_SCHEMA_VERSION,
        exported_at: generated_at,
        documents,
        folders: vec![],
    };
    let bytes = serde_json::to_vec_pretty(&backup)
        .map_err(|error| format!("recovery_snapshot_serialize_failed:{error}"))?;
    if bytes.len() > MAX_BINARY_FILE_BYTES {
        return Err("recovery_snapshot_too_large".to_string());
    }
    Ok((backup, bytes))
}

#[cfg(test)]
fn write_recovery_snapshot(
    directory: &Path,
    documents: Vec<SummaryDocument>,
    generated_at: String,
) -> Result<RecoverySnapshotResult, String> {
    write_recovery_snapshot_with_folders(directory, documents, generated_at, vec![])
}

fn write_recovery_snapshot_with_folders(
    directory: &Path,
    documents: Vec<SummaryDocument>,
    generated_at: String,
    folders: Vec<LibraryFolder>,
) -> Result<RecoverySnapshotResult, String> {
    fs::create_dir_all(directory)
        .map_err(|error| format!("recovery_snapshot_directory_failed:{error}"))?;
    let (mut backup, _) = build_recovery_backup(documents, generated_at)?;
    backup.folders = folders;
    let bytes = serde_json::to_vec_pretty(&backup).map_err(|e| e.to_string())?;
    if bytes.len() > MAX_BINARY_FILE_BYTES {
        return Err("recovery_snapshot_too_large".into());
    }
    let file_name = format!(
        "{RECOVERY_BACKUP_PREFIX}{}.json",
        safe_timestamp(&backup.exported_at)
    );
    let path = directory.join(&file_name);
    write_file_atomically(&path, &bytes)
        .map_err(|error| format!("recovery_snapshot_write_failed:{error}"))?;
    for warning in cleanup_stale_backup_temps(directory) {
        eprintln!("ResumoSelect recovery snapshot warning: {warning}");
    }
    Ok(RecoverySnapshotResult {
        status: RecoverySnapshotStatus::Created,
        created_at: backup.exported_at,
        file_name,
        file_path: path.to_string_lossy().into_owned(),
        document_count: backup.documents.len(),
        size_bytes: bytes.len(),
    })
}

#[tauri::command]
fn load_documents(app: AppHandle, window: WebviewWindow) -> Result<Vec<SummaryDocument>, String> {
    ensure_window(&window, "main")?;
    let connection = open_database(&app)?;
    load_documents_from_connection(&connection)
}

#[tauri::command]
fn list_deleted_documents(
    app: AppHandle,
    window: WebviewWindow,
) -> Result<Vec<DeletedDocumentMetadata>, String> {
    ensure_window(&window, "main")?;
    let connection = open_database(&app)?;
    list_deleted_documents_from_connection(&connection)
}

#[tauri::command]
fn restore_deleted_document(
    app: AppHandle,
    window: WebviewWindow,
    id: String,
) -> Result<SummaryDocument, String> {
    ensure_window(&window, "main")?;
    license_runtime::require_valid_license()?;
    validate_document_id(&id)?;
    let mut connection = open_database(&app)?;
    let transaction = connection
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(|error| format!("Não foi possível iniciar a restauração da lixeira: {error}"))?;
    let document = restore_deleted_document_in_transaction(&transaction, &id)?;
    transaction
        .commit()
        .map_err(|error| format!("Não foi possível confirmar a restauração da lixeira: {error}"))?;
    Ok(document)
}

#[tauri::command]
fn permanently_delete_document(
    app: AppHandle,
    window: WebviewWindow,
    id: String,
) -> Result<(), String> {
    ensure_window(&window, "main")?;
    license_runtime::require_valid_license()?;
    validate_document_id(&id)?;
    let mut connection = open_database(&app)?;
    let transaction = connection
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(|error| format!("Não foi possível iniciar a exclusão permanente: {error}"))?;
    permanently_delete_document_in_transaction(&transaction, &id)?;
    transaction
        .commit()
        .map_err(|error| format!("Não foi possível confirmar a exclusão permanente: {error}"))?;
    Ok(())
}

#[tauri::command]
fn export_documents_backup(app: AppHandle, window: WebviewWindow) -> Result<bool, String> {
    ensure_window(&window, "main")?;
    let connection = open_database(&app)?;
    let state = library::library_state_from_connection(&connection)?;
    let backup = EditableBackup {
        schema_version: BACKUP_SCHEMA_VERSION,
        exported_at: current_timestamp(),
        documents: state.documents,
        folders: state.folders,
    };
    let bytes = serde_json::to_vec_pretty(&backup)
        .map_err(|error| format!("Não foi possível preparar o backup: {error}"))?;
    let Some(path) = app
        .dialog()
        .file()
        .set_file_name("ResumoSelect-backup.json")
        .add_filter("Backup editável do ResumoSelect", &["json"])
        .blocking_save_file()
    else {
        return Ok(false);
    };
    write_file_atomically(
        path.as_path()
            .ok_or_else(|| "Caminho de backup inválido".to_string())?,
        &bytes,
    )?;
    Ok(true)
}

#[tauri::command]
fn run_automatic_backup(
    app: AppHandle,
    window: WebviewWindow,
) -> Result<AutomaticBackupResult, String> {
    ensure_window(&window, "main")?;
    let connection = open_database(&app)?;
    let backup = build_automatic_backup(&connection)?;
    let generated_at = backup.exported_at.clone();
    let bytes = serde_json::to_vec_pretty(&backup)
        .map_err(|error| format!("Não foi possível preparar o backup automático: {error}"))?;
    if bytes.len() > MAX_BINARY_FILE_BYTES {
        return Err("O backup automático excede o limite de 512 MB".to_string());
    }
    let directory = backup_directory(&app)?;
    let file_name = format!(
        "{AUTOMATIC_BACKUP_PREFIX}{}.json",
        safe_timestamp(&generated_at)
    );
    write_file_atomically(&directory.join(&file_name), &bytes)?;
    let warnings = cleanup_stale_backup_temps(&directory)
        .into_iter()
        .chain(prune_automatic_backups(
            &directory,
            AUTOMATIC_BACKUP_RETENTION,
        ))
        .collect::<Vec<_>>();
    for warning in warnings {
        eprintln!("ResumoSelect backup warning: {warning}");
    }
    Ok(AutomaticBackupResult {
        created_at: generated_at,
        file_name,
    })
}

#[tauri::command]
fn create_recovery_snapshot(
    app: AppHandle,
    window: WebviewWindow,
    documents: Vec<SummaryDocument>,
    folders: Option<Vec<LibraryFolder>>,
) -> Result<RecoverySnapshotResult, String> {
    ensure_window(&window, "main")?;
    let directory = backup_directory(&app)?;
    write_recovery_snapshot_with_folders(
        &directory,
        documents,
        current_timestamp(),
        folders.unwrap_or_default(),
    )
}

#[tauri::command]
fn export_diagnostic_report(app: AppHandle, window: WebviewWindow) -> Result<bool, String> {
    ensure_window(&window, "main")?;
    let database = database_path(&app)?;
    let connection = open_database(&app)?;
    let audio = app.state::<AppState>().audio_runtime.snapshot();
    let report = build_diagnostic_report(&connection, &database, audio)?;
    let bytes = serde_json::to_vec_pretty(&report)
        .map_err(|error| format!("Não foi possível preparar o diagnóstico: {error}"))?;
    let Some(path) = app
        .dialog()
        .file()
        .set_file_name(format!(
            "ResumoSelect-diagnostico-{}.json",
            safe_timestamp(&report.generated_at)
        ))
        .add_filter("Relatório de diagnóstico JSON", &["json"])
        .add_filter("Relatório de diagnóstico TXT", &["txt"])
        .blocking_save_file()
    else {
        return Ok(false);
    };
    write_file_atomically(
        path.as_path()
            .ok_or_else(|| "Caminho do relatório inválido".to_string())?,
        &bytes,
    )?;
    Ok(true)
}

#[tauri::command]
fn load_document_history(
    app: AppHandle,
    window: WebviewWindow,
    document_id: String,
) -> Result<Vec<SummaryDocument>, String> {
    ensure_window(&window, "main")?;
    if document_id.trim().is_empty() || document_id.len() > 128 {
        return Err("O identificador do documento é inválido".to_string());
    }
    let connection = open_database(&app)?;
    let mut statement = connection
        .prepare(
            "SELECT version, data FROM document_versions
             WHERE document_id = ?1 ORDER BY version DESC LIMIT ?2",
        )
        .map_err(|error| format!("Não foi possível ler o histórico: {error}"))?;
    let rows = statement
        .query_map(params![document_id, MAX_DOCUMENT_HISTORY], |row| {
            Ok((row.get::<_, i64>(0)?, row.get::<_, String>(1)?))
        })
        .map_err(|error| format!("Não foi possível consultar o histórico: {error}"))?;
    let mut history = Vec::new();
    for row in rows {
        let (version, data) = row.map_err(|error| format!("Versão inválida: {error}"))?;
        let document = deserialize_document_compat(&data)
            .map_err(|error| format!("A versão {version} do documento está corrompida: {error}"))?;
        validate_document(&document)?;
        history.push(document);
    }
    Ok(history)
}

#[tauri::command]
fn restore_document_history(
    app: AppHandle,
    window: WebviewWindow,
    document_id: String,
    snapshot: SummaryDocument,
) -> Result<(), String> {
    ensure_window(&window, "main")?;
    license_runtime::require_valid_license()?;
    if snapshot.id != document_id {
        return Err("A versão selecionada pertence a outro documento".to_string());
    }
    let connection = open_database(&app)?;
    let exists = connection
        .query_row(
            "SELECT 1 FROM document_versions WHERE document_id = ?1 AND data = ?2 LIMIT 1",
            params![document_id, serialize_document(&snapshot)?],
            |_| Ok(()),
        )
        .optional()
        .map_err(|error| format!("Não foi possível validar a versão selecionada: {error}"))?
        .is_some();
    if !exists {
        return Err("A versão selecionada não existe no histórico local".to_string());
    }
    drop(connection);
    let mut connection = open_database(&app)?;
    let transaction = connection
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(|error| format!("Não foi possível iniciar a restauração da versão: {error}"))?;
    save_document_in_transaction(&transaction, &snapshot)?;
    transaction
        .commit()
        .map_err(|error| format!("Não foi possível confirmar a versão restaurada: {error}"))?;
    Ok(())
}

pub fn run() {
    drive::configure_crypto();
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .manage(AppState::default())
        .setup(|app| {
            start_mouse_shortcut_capture(app.handle().clone());
            Ok(())
        })
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, shortcut, event| {
                    let shortcuts = app
                        .try_state::<AppState>()
                        .and_then(|state| {
                            state
                                .shortcut_settings
                                .lock()
                                .ok()
                                .map(|config| config.clone())
                        })
                        .and_then(|config| configured_shortcuts(&config).ok())
                        .unwrap_or_else(|| {
                            configured_shortcuts(&ShortcutConfig::default()).unwrap()
                        });
                    let action = shortcuts
                        .primary
                        .iter()
                        .enumerate()
                        .find_map(|(index, binding)| match binding {
                            ShortcutBinding::Keyboard(configured) if *configured == *shortcut => {
                                Some(index)
                            }
                            _ => None,
                        })
                        .or_else(|| {
                            shortcuts
                                .alternatives
                                .iter()
                                .enumerate()
                                .filter_map(|(index, binding)| {
                                    binding.as_ref().map(|binding| (index, binding))
                                })
                                .find_map(|(index, binding)| match binding {
                                    ShortcutBinding::Keyboard(configured)
                                        if *configured == *shortcut =>
                                    {
                                        Some(index)
                                    }
                                    _ => None,
                                })
                        });
                    let Some(action) = action else {
                        return;
                    };

                    if action == 0 || action == 2 {
                        // Text capture validates the license only when it starts;
                        // checking the press as well slows every gesture down.
                        handle_text_shortcut_event(app, action, event.state);
                        return;
                    }
                    if event.state != ShortcutState::Pressed {
                        return;
                    }
                    if let Err(error) = license_runtime::require_valid_license() {
                        emit_license_access_denied(app, error);
                        return;
                    }
                    if action == 1 {
                        let _ = open_capture_overlay_internal(app.clone());
                    } else if action == 3 {
                        let _ = app.emit("undo-request", ());
                    }
                })
                .build(),
        )
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .invoke_handler(tauri::generate_handler![
            library::load_library,
            library::change_library,
            library::read_backup,
            library::restore_backup,
            library::add_imported_document,
            sync_store::set_active_sync_account,
            sync_store::get_sync_local_state,
            sync_store::mark_sync_pushed,
            sync_store::mark_sync_error,
            sync_store::apply_remote_sync_batch,
            sync_store::migrate_legacy_documents,
            core_port::normalize_text_flow_native,
            core_port::validate_password_change_native,
            core_port::build_web_portal_url_native,
            core_port::build_web_auth_callback_url_native,
            drive::drive_status,
            drive::drive_choose,
            drive::drive_cancel,
            drive::drive_disconnect,
            drive::drive_download,
            drive::drive_upload,
            cancel_image_capture,
            capture_selected_text,
            capture_screenshot_region,
            create_recovery_snapshot,
            delete_document,
            export_diagnostic_report,
            export_documents_backup,
            finish_image_capture,
            get_capture_background,
            load_document_history,
            load_documents,
            list_deleted_documents,
            open_capture_overlay,
            permanently_delete_document,
            play_capture_sound,
            save_binary_file,
            save_document_state,
            set_shortcuts_enabled,
            restore_document_history,
            restore_deleted_document,
            run_automatic_backup,
            secure_storage::clear_auth_session,
            secure_storage::get_installation_identity,
            secure_storage::load_auth_session,
            secure_storage::store_auth_session,
            license_runtime::clear_license,
            license_runtime::get_license_status,
            license_runtime::install_signed_license,
            license_runtime::verify_license,
        ])
        .run(tauri::generate_context!())
        .expect("erro ao executar ResumoSelect");
}

#[cfg(test)]
pub(crate) fn test_support_document(id: &str, title: &str) -> SummaryDocument {
    SummaryDocument {
        id: id.to_string(),
        title: title.to_string(),
        created_at: "2026-12-09T10:00:00.000Z".to_string(),
        updated_at: "2026-12-09T10:00:00.000Z".to_string(),
        blocks: serde_json::json!([]),
        folder_id: None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{
        cell::{Cell, RefCell},
        rc::Rc,
    };

    struct FakeAudioControl {
        start_error: Option<String>,
        start_calls: Cell<usize>,
        start_timeout: Cell<Option<Duration>>,
        stop_calls: Cell<usize>,
    }

    impl FakeAudioControl {
        fn ready() -> Self {
            Self {
                start_error: None,
                start_calls: Cell::new(0),
                start_timeout: Cell::new(None),
                stop_calls: Cell::new(0),
            }
        }

        fn start_failure(error: &str) -> Self {
            Self {
                start_error: Some(error.to_string()),
                ..Self::ready()
            }
        }

        fn start_calls(&self) -> usize {
            self.start_calls.get()
        }

        fn stop_calls(&self) -> usize {
            self.stop_calls.get()
        }

        fn start_timeout(&self) -> Option<Duration> {
            self.start_timeout.get()
        }
    }

    impl AudioControl for FakeAudioControl {
        fn start(&self, timeout: Duration) -> Result<(), String> {
            self.start_calls.set(self.start_calls.get() + 1);
            self.start_timeout.set(Some(timeout));
            self.start_error.clone().map_or(Ok(()), Err)
        }

        fn stop(&self) -> Result<(), String> {
            self.stop_calls.set(self.stop_calls.get() + 1);
            Ok(())
        }
    }

    #[derive(Default)]
    struct FakeIntegrationState {
        events: RefCell<Vec<&'static str>>,
        audio_active: Cell<bool>,
        shortcuts_active: Cell<bool>,
    }

    struct FakeTransactionalAudio {
        state: Rc<FakeIntegrationState>,
        stop_error: Option<String>,
    }

    impl FakeTransactionalAudio {
        fn ready(state: Rc<FakeIntegrationState>) -> Self {
            Self {
                state,
                stop_error: None,
            }
        }

        fn stop_failure(state: Rc<FakeIntegrationState>, error: &str) -> Self {
            Self {
                state,
                stop_error: Some(error.to_string()),
            }
        }
    }

    impl AudioControl for FakeTransactionalAudio {
        fn start(&self, _timeout: Duration) -> Result<(), String> {
            self.state.events.borrow_mut().push("audio.start");
            self.state.audio_active.set(true);
            Ok(())
        }

        fn stop(&self) -> Result<(), String> {
            self.state.events.borrow_mut().push("audio.stop");
            if let Some(error) = self.stop_error.clone() {
                return Err(error);
            }
            self.state.audio_active.set(false);
            Ok(())
        }
    }

    struct FakeShortcutControl {
        state: Rc<FakeIntegrationState>,
        register_next_error: Option<String>,
        restore_previous_error: Option<String>,
    }

    impl FakeShortcutControl {
        fn ready(state: Rc<FakeIntegrationState>) -> Self {
            Self {
                state,
                register_next_error: None,
                restore_previous_error: None,
            }
        }

        fn registration_failure(state: Rc<FakeIntegrationState>, error: &str) -> Self {
            Self {
                register_next_error: Some(error.to_string()),
                ..Self::ready(state)
            }
        }
    }

    impl ShortcutControl for FakeShortcutControl {
        fn unregister_previous(&self) -> Result<(), String> {
            self.state
                .events
                .borrow_mut()
                .push("shortcuts.unregister_previous");
            self.state.shortcuts_active.set(false);
            Ok(())
        }

        fn register_next(&self) -> Result<(), String> {
            self.state
                .events
                .borrow_mut()
                .push("shortcuts.register_next");
            if let Some(error) = self.register_next_error.clone() {
                return Err(error);
            }
            self.state.shortcuts_active.set(true);
            Ok(())
        }

        fn restore_previous(&self) -> Result<(), String> {
            self.state
                .events
                .borrow_mut()
                .push("shortcuts.restore_previous");
            if let Some(error) = self.restore_previous_error.clone() {
                return Err(error);
            }
            self.state.shortcuts_active.set(true);
            Ok(())
        }
    }

    struct FakeCaptureSoundQueue {
        enqueue_error: Option<String>,
        enqueue_calls: Cell<usize>,
    }

    impl FakeCaptureSoundQueue {
        fn ready() -> Self {
            Self {
                enqueue_error: None,
                enqueue_calls: Cell::new(0),
            }
        }

        fn unavailable(error: &str) -> Self {
            Self {
                enqueue_error: Some(error.to_string()),
                ..Self::ready()
            }
        }
    }

    impl CaptureSoundQueue for FakeCaptureSoundQueue {
        fn enqueue(&self, _kind: CaptureSoundKind) -> Result<(), String> {
            self.enqueue_calls.set(self.enqueue_calls.get() + 1);
            self.enqueue_error.clone().map_or(Ok(()), Err)
        }
    }

    pub(super) fn test_document(title: &str, updated_at: &str) -> SummaryDocument {
        SummaryDocument {
            id: "019-test-document".to_string(),
            title: title.to_string(),
            created_at: "2026-07-21T00:00:00.000Z".to_string(),
            updated_at: updated_at.to_string(),
            blocks: serde_json::json!([]),
            folder_id: None,
        }
    }

    #[test]
    fn migrates_legacy_topic_items_without_kind() {
        let legacy = serde_json::json!({
            "id": "legacy-document",
            "title": "Documento antigo",
            "createdAt": "2026-07-01T00:00:00.000Z",
            "updatedAt": "2026-07-02T00:00:00.000Z",
            "blocks": [{
                "id": "topic-1",
                "kind": "text",
                "content": "Tópico",
                "isTopic": true,
                "createdAt": "2026-07-01T00:00:00.000Z",
                "items": [{
                    "id": "legacy-text-1",
                    "content": "Texto capturado na versão anterior",
                    "createdAt": "2026-07-01T00:01:00.000Z"
                }]
            }]
        });

        let document = deserialize_document_compat(&legacy.to_string()).unwrap();
        validate_document(&document).unwrap();
        assert_eq!(document.blocks[0]["items"][0]["kind"], "text");
    }

    #[test]
    fn loads_current_and_legacy_documents_together() {
        let mut connection = Connection::open_in_memory().unwrap();
        prepare_database(&connection).unwrap();
        let current = test_document("Documento atual", "2026-07-03T00:00:00.000Z");
        let transaction = connection
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .unwrap();
        save_document_in_transaction(&transaction, &current).unwrap();
        transaction.commit().unwrap();

        let legacy = serde_json::json!({
            "id": "legacy-document",
            "title": "Documento antigo",
            "createdAt": "2026-07-01T00:00:00.000Z",
            "updatedAt": "2026-07-02T00:00:00.000Z",
            "blocks": [{
                "id": "topic-1",
                "kind": "text",
                "content": "Tópico",
                "isTopic": true,
                "createdAt": "2026-07-01T00:00:00.000Z",
                "items": [{
                    "id": "legacy-text-1",
                    "content": "Texto antigo",
                    "createdAt": "2026-07-01T00:01:00.000Z"
                }]
            }]
        });
        connection
            .execute(
                "INSERT INTO documents (id, title, created_at, updated_at, data)
                 VALUES (?1, ?2, ?3, ?4, ?5)",
                params![
                    "legacy-document",
                    "Documento antigo",
                    "2026-07-01T00:00:00.000Z",
                    "2026-07-02T00:00:00.000Z",
                    legacy.to_string()
                ],
            )
            .unwrap();

        let documents = load_documents_from_connection(&connection).unwrap();
        assert_eq!(documents.len(), 2);
        assert_eq!(documents[1].blocks[0]["items"][0]["kind"], "text");
    }

    fn move_test_document_to_trash(connection: &mut Connection, document: &SummaryDocument) {
        let transaction = connection
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .unwrap();
        save_document_in_transaction(&transaction, document).unwrap();
        transaction
            .execute(
                "INSERT INTO deleted_documents (id, title, deleted_at, data)
                 SELECT id, title, '2026-07-21T12:00:00.000Z', data FROM documents WHERE id = ?1",
                params![document.id],
            )
            .unwrap();
        transaction
            .execute("DELETE FROM documents WHERE id = ?1", params![document.id])
            .unwrap();
        transaction.commit().unwrap();
    }

    #[test]
    fn accepts_distinct_shortcuts() {
        let config = ShortcutConfig {
            text: "Alt + A".to_string(),
            image: "Alt + S".to_string(),
            topic: "Alt + Q".to_string(),
            undo: "Alt + Z".to_string(),
            ..ShortcutConfig::default()
        };

        assert!(validated_shortcuts(&config).is_ok());
    }

    #[test]
    fn prepare_shortcut_audio_requires_readiness_before_enabling() {
        let audio = FakeAudioControl::start_failure("no output");
        let error = prepare_shortcut_audio(&audio, true, false).unwrap_err();
        assert!(error.contains("no output"));
        assert_eq!(audio.start_calls(), 1);
        assert_eq!(audio.start_timeout(), Some(Duration::from_secs(2)));
        assert_eq!(audio.stop_calls(), 0);
    }

    #[test]
    fn prepare_shortcut_audio_releases_the_stream_when_disabling() {
        let audio = FakeAudioControl::ready();
        prepare_shortcut_audio(&audio, false, true).unwrap();
        assert_eq!(audio.stop_calls(), 1);
    }

    #[test]
    fn prepare_shortcut_audio_reuses_the_stream_on_repeated_enable() {
        let audio = FakeAudioControl::ready();
        prepare_shortcut_audio(&audio, true, true).unwrap();
        assert_eq!(audio.start_calls(), 0);
        assert_eq!(audio.stop_calls(), 0);
    }

    #[test]
    fn prepare_shortcut_audio_keeps_repeated_disable_idempotent() {
        let audio = FakeAudioControl::ready();
        prepare_shortcut_audio(&audio, false, false).unwrap();
        assert_eq!(audio.start_calls(), 0);
        assert_eq!(audio.stop_calls(), 0);
    }

    #[test]
    fn shortcut_transaction_starts_audio_before_initial_registration() {
        let shared = Rc::new(FakeIntegrationState::default());
        let audio = FakeTransactionalAudio::ready(Rc::clone(&shared));
        let shortcuts = FakeShortcutControl::ready(Rc::clone(&shared));

        apply_shortcut_transition(&audio, &shortcuts, true, false).unwrap();

        assert_eq!(
            *shared.events.borrow(),
            vec!["audio.start", "shortcuts.register_next"]
        );
        assert!(shared.audio_active.get());
        assert!(shared.shortcuts_active.get());
    }

    #[test]
    fn shortcut_transaction_cleans_up_audio_after_registration_failure() {
        let shared = Rc::new(FakeIntegrationState::default());
        let audio = FakeTransactionalAudio::ready(Rc::clone(&shared));
        let shortcuts =
            FakeShortcutControl::registration_failure(Rc::clone(&shared), "register failed");

        let error = apply_shortcut_transition(&audio, &shortcuts, true, false).unwrap_err();

        assert!(error.contains("register failed"));
        assert_eq!(
            *shared.events.borrow(),
            vec!["audio.start", "shortcuts.register_next", "audio.stop"]
        );
        assert!(!shared.audio_active.get());
        assert!(!shared.shortcuts_active.get());
    }

    #[test]
    fn shortcut_transaction_reports_registration_cleanup_failure() {
        let shared = Rc::new(FakeIntegrationState::default());
        let audio = FakeTransactionalAudio::stop_failure(Rc::clone(&shared), "stop failed");
        let shortcuts =
            FakeShortcutControl::registration_failure(Rc::clone(&shared), "register failed");

        let error = apply_shortcut_transition(&audio, &shortcuts, true, false).unwrap_err();

        assert!(error.contains("register failed"));
        assert!(error.contains("stop failed"));
    }

    #[test]
    fn shortcut_transaction_restores_shortcuts_when_disable_stop_fails() {
        let shared = Rc::new(FakeIntegrationState::default());
        shared.audio_active.set(true);
        shared.shortcuts_active.set(true);
        let audio = FakeTransactionalAudio::stop_failure(Rc::clone(&shared), "stop failed");
        let shortcuts = FakeShortcutControl::ready(Rc::clone(&shared));

        let error = apply_shortcut_transition(&audio, &shortcuts, false, true).unwrap_err();

        assert!(error.contains("stop failed"));
        assert_eq!(
            *shared.events.borrow(),
            vec![
                "shortcuts.unregister_previous",
                "audio.stop",
                "shortcuts.restore_previous"
            ]
        );
        assert!(shared.audio_active.get());
        assert!(shared.shortcuts_active.get());
    }

    #[test]
    fn capture_sound_route_uses_native_playback_before_the_persistent_queue() {
        let queue = FakeCaptureSoundQueue::ready();

        let route = capture_sound_route(true, Some(&queue), CaptureSoundKind::Topic);

        assert_eq!(route, CaptureSoundRoute::Native);
        assert_eq!(queue.enqueue_calls.get(), 0);
    }

    #[test]
    fn capture_sound_route_uses_the_persistent_queue_only_after_native_failure() {
        let queue = FakeCaptureSoundQueue::ready();

        let route = capture_sound_route(false, Some(&queue), CaptureSoundKind::Undo);

        assert_eq!(route, CaptureSoundRoute::Queued);
        assert_eq!(queue.enqueue_calls.get(), 1);
    }

    #[test]
    fn capture_sound_route_reports_unavailable_when_both_playback_paths_fail() {
        let queue = FakeCaptureSoundQueue::unavailable("queue unavailable");

        let route = capture_sound_route(false, Some(&queue), CaptureSoundKind::Undo);

        assert_eq!(route, CaptureSoundRoute::Unavailable);
        assert_eq!(queue.enqueue_calls.get(), 1);
    }

    #[test]
    fn rejects_duplicate_shortcuts() {
        let config = ShortcutConfig {
            text: "Alt + A".to_string(),
            image: "Alt + A".to_string(),
            topic: "Alt + Q".to_string(),
            undo: "Alt + Z".to_string(),
            ..ShortcutConfig::default()
        };

        let error = validated_shortcuts(&config).unwrap_err();
        assert!(error.contains("Atalho duplicado"));
    }

    #[test]
    fn keeps_the_middle_mouse_as_the_default_text_alternative() {
        let parsed = validated_shortcuts(&ShortcutConfig::default()).unwrap();
        assert_eq!(
            parsed.alternatives[0],
            Some(ShortcutBinding::Mouse(MouseBinding {
                button: MouseButton::Middle,
                modifiers: Modifiers::empty(),
            }))
        );
    }

    #[test]
    fn accepts_mouse_buttons_as_secondary_bindings() {
        let config = ShortcutConfig {
            alternatives: ShortcutAlternatives {
                image: Some("Ctrl + Mouse: Button 4".to_string()),
                ..ShortcutAlternatives::default()
            },
            ..ShortcutConfig::default()
        };

        let parsed = validated_shortcuts(&config).unwrap();
        assert_eq!(
            parsed.alternatives[1],
            Some(ShortcutBinding::Mouse(MouseBinding {
                button: MouseButton::Button4,
                modifiers: Modifiers::CONTROL,
            }))
        );
    }

    #[test]
    fn rejects_duplicate_keyboard_primary_and_secondary_bindings() {
        let config = ShortcutConfig {
            alternatives: ShortcutAlternatives {
                image: Some("Alt + A".to_string()),
                ..ShortcutAlternatives::default()
            },
            ..ShortcutConfig::default()
        };

        let error = validated_shortcuts(&config).unwrap_err();
        assert!(error.contains("segundo atalho"));
    }

    #[test]
    fn rejects_capture_regions_that_exceed_safe_limits() {
        assert!(validate_capture_region(CaptureRegion {
            x: 0,
            y: 0,
            width: 0,
            height: 100,
        })
        .is_err());
        assert!(validate_capture_region(CaptureRegion {
            x: 0,
            y: 0,
            width: 10_000,
            height: 10_000,
        })
        .is_err());
        assert!(validate_capture_region(CaptureRegion {
            x: 0,
            y: 0,
            width: 3_840,
            height: 2_160,
        })
        .is_ok());
    }

    #[test]
    fn converts_gdi_pixels_without_changing_the_original_rgb_values() {
        let mut pixels = vec![
            0x33, 0x22, 0x11, 0x00, // BGRX for RGB #112233
            0xCC, 0xBB, 0xAA, 0x7F, // BGRX for RGB #AABBCC
        ];

        convert_gdi_bgrx_to_rgba(&mut pixels);

        assert_eq!(pixels, vec![0x11, 0x22, 0x33, 0xFF, 0xAA, 0xBB, 0xCC, 0xFF]);

        let mut pixels_with_remainder = vec![
            0x33, 0x22, 0x11, 0x00, // BGRX for RGB #112233
            0xCC, 0xBB, 0xAA, 0x7F, // BGRX for RGB #AABBCC
            0xDE, 0xAD, 0xBE, // remainder
        ];

        convert_gdi_bgrx_to_rgba(&mut pixels_with_remainder);

        assert_eq!(
            pixels_with_remainder,
            vec![0x11, 0x22, 0x33, 0xFF, 0xAA, 0xBB, 0xCC, 0xFF, 0xDE, 0xAD, 0xBE,]
        );
    }

    #[cfg(windows)]
    #[test]
    fn undo_sound_uses_a_distinct_descending_profile() {
        let undo = build_capture_sound("undo");
        assert!(undo.starts_with(b"RIFF"));
        assert_ne!(undo, build_capture_sound("text"));
        assert_ne!(undo, build_capture_sound("image"));
    }

    #[cfg(windows)]
    #[test]
    fn topic_sound_uses_a_distinct_ascending_profile() {
        let topic = build_capture_sound("topic");
        assert!(topic.starts_with(b"RIFF"));
        assert_ne!(topic, build_capture_sound("text"));
        assert_ne!(topic, build_capture_sound("image"));
        assert_ne!(topic, build_capture_sound("undo"));
    }

    #[cfg(windows)]
    #[test]
    fn capture_sounds_warm_an_idle_audio_endpoint_before_audible_samples() {
        const WAVE_HEADER_BYTES: usize = 44;
        const REQUIRED_WAKE_SAMPLES: usize = 44_100 * 300 / 1_000;
        const REQUIRED_WAKE_BYTES: usize = REQUIRED_WAKE_SAMPLES * 2;

        for kind in ["text", "image", "topic", "undo"] {
            let wav = build_capture_sound(kind);
            let pcm = &wav[WAVE_HEADER_BYTES..];

            assert!(
                pcm.len() > REQUIRED_WAKE_BYTES,
                "{kind} must keep the audio stream active through the documented wake latency"
            );
            assert!(
                pcm[..REQUIRED_WAKE_BYTES]
                    .as_chunks::<2>()
                    .0
                    .iter()
                    .all(|sample| *sample == [0, 0]),
                "{kind} must use an inaudible wake-up pre-roll"
            );
            assert!(
                pcm[REQUIRED_WAKE_BYTES..]
                    .as_chunks::<2>()
                    .0
                    .iter()
                    .any(|sample| *sample != [0, 0]),
                "{kind} must preserve its audible confirmation after the pre-roll"
            );
        }
    }

    #[cfg(windows)]
    #[test]
    fn normal_capture_sound_starts_immediately_when_the_endpoint_is_ready() {
        const WAVE_HEADER_BYTES: usize = 44;
        let wav = build_capture_sound_without_preroll("topic");

        assert!(wav.len() > WAVE_HEADER_BYTES);
        assert!(wav[WAVE_HEADER_BYTES..]
            .as_chunks::<2>()
            .0
            .iter()
            .any(|sample| sample != &[0, 0]));
    }

    #[test]
    fn rejects_unsafe_image_data_in_editable_documents() {
        let mut document = test_document("Resumo", "update-01");
        document.blocks = serde_json::json!([{
            "id": "image-1",
            "kind": "image",
            "src": "https://example.invalid/tracker.png",
            "width": 640,
            "height": 480,
            "createdAt": "2026-07-21T00:00:00.000Z"
        }]);
        assert!(validate_document(&document).is_err());
    }

    #[test]
    fn saves_document_and_creates_version_history_transactionally() {
        let mut connection = Connection::open_in_memory().unwrap();
        prepare_database(&connection).unwrap();

        for index in 0..55 {
            let transaction = connection
                .transaction_with_behavior(TransactionBehavior::Immediate)
                .unwrap();
            save_document_in_transaction(
                &transaction,
                &test_document(&format!("Resumo {index}"), &format!("update-{index:02}")),
            )
            .unwrap();
            transaction.commit().unwrap();
        }

        let title: String = connection
            .query_row(
                "SELECT title FROM documents WHERE id = ?1",
                params!["019-test-document"],
                |row| row.get(0),
            )
            .unwrap();
        let versions: i64 = connection
            .query_row(
                "SELECT COUNT(*) FROM document_versions WHERE document_id = ?1",
                params!["019-test-document"],
                |row| row.get(0),
            )
            .unwrap();

        assert_eq!(title, "Resumo 54");
        assert_eq!(versions, MAX_DOCUMENT_HISTORY);
    }

    #[test]
    fn rolls_back_document_when_history_insert_fails() {
        let mut connection = Connection::open_in_memory().unwrap();
        prepare_database(&connection).unwrap();
        connection
            .execute_batch(
                "CREATE TRIGGER reject_history BEFORE INSERT ON document_versions
                 BEGIN SELECT RAISE(ABORT, 'history unavailable'); END;",
            )
            .unwrap();

        let transaction = connection
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .unwrap();
        assert!(save_document_in_transaction(
            &transaction,
            &test_document("Não deve persistir", "update-01")
        )
        .is_err());
        drop(transaction);

        let documents: i64 = connection
            .query_row("SELECT COUNT(*) FROM documents", [], |row| row.get(0))
            .unwrap();
        assert_eq!(documents, 0);
    }

    #[test]
    fn replaces_export_files_without_partial_content() {
        let destination = std::env::temp_dir().join(format!(
            "resumoselect-atomic-write-{}-{}.txt",
            std::process::id(),
            current_timestamp()
        ));
        fs::write(&destination, b"old").unwrap();
        write_file_atomically(&destination, b"complete replacement").unwrap();
        assert_eq!(fs::read(&destination).unwrap(), b"complete replacement");
        fs::remove_file(destination).unwrap();
    }

    #[test]
    fn automatic_backup_retention_keeps_only_the_newest_ten_files() {
        let directory = std::env::temp_dir().join(format!(
            "resumoselect-backup-retention-{}-{}",
            std::process::id(),
            current_timestamp()
        ));
        fs::create_dir_all(&directory).unwrap();
        for index in 0..12 {
            let path = directory.join(format!(
                "{AUTOMATIC_BACKUP_PREFIX}20260721T1200{index:02}000Z.json"
            ));
            write_file_atomically(&path, b"{}").unwrap();
        }
        fs::write(directory.join("arquivo-nao-relacionado.json"), b"keep").unwrap();

        let warnings = prune_automatic_backups(&directory, AUTOMATIC_BACKUP_RETENTION);
        assert!(warnings.is_empty());
        let backups = automatic_backup_files(&directory).unwrap();
        assert_eq!(backups.len(), AUTOMATIC_BACKUP_RETENTION);
        assert!(!directory
            .join(format!("{AUTOMATIC_BACKUP_PREFIX}20260721T120000000Z.json"))
            .exists());
        assert!(directory.join("arquivo-nao-relacionado.json").exists());
        fs::remove_dir_all(directory).unwrap();
    }

    #[test]
    fn backup_directory_is_kept_outside_application_data() {
        let documents = std::env::temp_dir().join(format!(
            "resumoselect-documents-{}-{}",
            std::process::id(),
            current_timestamp()
        ));
        let directory = backup_directory_from_documents(&documents).unwrap();
        assert_eq!(directory, documents.join("ResumoSelect Backups"));
        assert!(directory.is_dir());
        fs::remove_dir_all(documents).unwrap();
    }

    #[test]
    fn automatic_backup_rejects_an_empty_database() {
        let connection = Connection::open_in_memory().unwrap();
        prepare_database(&connection).unwrap();
        let error = build_automatic_backup(&connection).unwrap_err();
        assert!(error.contains("Não há documentos"));
    }

    #[test]
    fn automatic_backup_result_uses_typed_camel_case_metadata() {
        let result = AutomaticBackupResult {
            created_at: "2026-07-21T12:34:56.789Z".to_string(),
            file_name: "resumoselect-backup-20260721T123456789Z.json".to_string(),
        };
        let json = serde_json::to_value(result).unwrap();
        assert_eq!(json["createdAt"], "2026-07-21T12:34:56.789Z");
        assert_eq!(
            json["fileName"],
            "resumoselect-backup-20260721T123456789Z.json"
        );
    }

    #[test]
    fn recovery_snapshot_writes_an_importable_atomic_backup() {
        let directory = std::env::temp_dir().join(format!(
            "resumoselect-recovery-test-{}-{}",
            std::process::id(),
            current_timestamp()
        ));
        let document = test_document("Recuperacao", "update-01");
        let result = write_recovery_snapshot(
            &directory,
            vec![document.clone()],
            "2026-07-26T12:34:56.789Z".to_string(),
        )
        .unwrap();

        assert_eq!(result.status, RecoverySnapshotStatus::Created);
        assert_eq!(result.document_count, 1);
        assert!(result.size_bytes > 0);
        assert_eq!(
            result.file_name,
            "resumoselect-recovery-20260726T123456789Z.json"
        );
        assert_eq!(
            Path::new(&result.file_path),
            directory.join(&result.file_name)
        );

        let bytes = fs::read(&result.file_path).unwrap();
        let backup: EditableBackup = serde_json::from_slice(&bytes).unwrap();
        assert_eq!(backup.schema_version, BACKUP_SCHEMA_VERSION);
        assert_eq!(backup.exported_at, "2026-07-26T12:34:56.789Z");
        assert_eq!(backup.documents.len(), 1);
        assert_eq!(backup.documents[0].id, document.id);
        fs::remove_dir_all(directory).unwrap();
    }

    #[test]
    fn recovery_snapshot_rejects_empty_duplicate_or_invalid_documents() {
        assert_eq!(
            build_recovery_backup(Vec::new(), "timestamp".to_string()).unwrap_err(),
            "recovery_snapshot_empty"
        );

        let document = test_document("Duplicado", "update-01");
        assert_eq!(
            build_recovery_backup(vec![document.clone(), document], "timestamp".to_string())
                .unwrap_err(),
            "recovery_snapshot_duplicate_document"
        );

        let mut invalid = test_document("Invalido", "update-01");
        invalid.blocks = serde_json::json!([{
            "id": "image-01",
            "kind": "image",
            "src": "file:///nao-permitido.png",
            "width": 10,
            "height": 10,
            "createdAt": "2026-07-26T12:00:00Z"
        }]);
        let error = build_recovery_backup(vec![invalid], "timestamp".to_string()).unwrap_err();
        assert!(error.contains("PNG"));
    }

    #[test]
    fn recovery_snapshot_result_uses_the_frontend_contract() {
        let result = RecoverySnapshotResult {
            status: RecoverySnapshotStatus::Created,
            created_at: "2026-07-26T12:34:56.789Z".to_string(),
            file_name: "snapshot.json".to_string(),
            file_path: "C:/Backups/snapshot.json".to_string(),
            document_count: 2,
            size_bytes: 123,
        };
        let json = serde_json::to_value(result).unwrap();
        assert_eq!(json["status"], "created");
        assert_eq!(json["createdAt"], "2026-07-26T12:34:56.789Z");
        assert_eq!(json["fileName"], "snapshot.json");
        assert_eq!(json["filePath"], "C:/Backups/snapshot.json");
        assert_eq!(json["documentCount"], 2);
        assert_eq!(json["sizeBytes"], 123);
    }

    #[test]
    fn diagnostic_report_contains_metadata_but_no_document_content_or_personal_path() {
        let mut connection = Connection::open_in_memory().unwrap();
        prepare_database(&connection).unwrap();
        let transaction = connection
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .unwrap();
        save_document_in_transaction(
            &transaction,
            &test_document("TITULO-SECRETO-NAO-EXPORTAR", "update-01"),
        )
        .unwrap();
        transaction.commit().unwrap();

        let report = build_diagnostic_report(
            &connection,
            Path::new("C:/Users/Pessoa/segredo/resumoselect.sqlite"),
            audio_runtime::AudioRuntimeSnapshot::default(),
        )
        .unwrap();
        let json = serde_json::to_string(&report).unwrap();
        assert!(json.contains("\"documentCount\":1"));
        assert!(json.contains("resumoselect.sqlite"));
        assert!(!json.contains("TITULO-SECRETO-NAO-EXPORTAR"));
        assert!(!json.contains("Users"));
        assert!(!json.contains("Pessoa"));
        assert!(!json.contains("segredo"));
    }

    #[test]
    fn diagnostic_report_contains_audio_metadata_but_no_device_identifiers() {
        let connection = Connection::open_in_memory().unwrap();
        prepare_database(&connection).unwrap();
        let audio = audio_runtime::AudioRuntimeSnapshot {
            state: audio_runtime::AudioRuntimeState::Reconnecting,
            backend: "wasapi_shared",
            reconnect_count: 2,
            last_error: Some(audio_runtime::AudioRuntimeErrorCode::DeviceInvalidated),
        };

        let report = build_diagnostic_report(
            &connection,
            Path::new("C:/Users/Pessoa/segredo/resumoselect.sqlite"),
            audio,
        )
        .unwrap();
        let json = serde_json::to_string(&report).unwrap();
        assert!(json.contains("\"backend\":\"wasapi_shared\""));
        assert!(json.contains("\"reconnectCount\":2"));
        assert!(!json.contains("Headphones"));
        assert!(!json.contains("Bluetooth device name"));
    }

    #[test]
    fn recycle_bin_lists_only_metadata_and_restores_transactionally() {
        let mut connection = Connection::open_in_memory().unwrap();
        prepare_database(&connection).unwrap();
        let document = test_document("Documento na lixeira", "update-01");
        move_test_document_to_trash(&mut connection, &document);

        let metadata = list_deleted_documents_from_connection(&connection).unwrap();
        assert_eq!(metadata.len(), 1);
        assert_eq!(metadata[0].id, document.id);
        assert_eq!(metadata[0].title, document.title);
        assert_eq!(metadata[0].deleted_at, "2026-07-21T12:00:00.000Z");
        assert!(metadata[0].size_bytes > 0);
        let metadata_json = serde_json::to_string(&metadata).unwrap();
        assert!(!metadata_json.contains("blocks"));
        assert!(!metadata_json.contains("createdAt"));

        let transaction = connection
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .unwrap();
        let restored = restore_deleted_document_in_transaction(&transaction, &document.id).unwrap();
        transaction.commit().unwrap();
        assert_eq!(restored.title, document.title);
        assert_eq!(table_count(&connection, "documents").unwrap(), 1);
        assert_eq!(table_count(&connection, "deleted_documents").unwrap(), 0);
    }

    #[test]
    fn permanent_recycle_bin_deletion_removes_tombstone_and_history() {
        let mut connection = Connection::open_in_memory().unwrap();
        prepare_database(&connection).unwrap();
        let document = test_document("Excluir permanentemente", "update-01");
        move_test_document_to_trash(&mut connection, &document);
        assert_eq!(table_count(&connection, "document_versions").unwrap(), 1);

        let transaction = connection
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .unwrap();
        permanently_delete_document_in_transaction(&transaction, &document.id).unwrap();
        transaction.commit().unwrap();
        assert_eq!(table_count(&connection, "deleted_documents").unwrap(), 0);
        assert_eq!(table_count(&connection, "document_versions").unwrap(), 0);
    }

    #[test]
    fn recycle_bin_rejects_invalid_or_missing_ids_without_mutation() {
        let mut connection = Connection::open_in_memory().unwrap();
        prepare_database(&connection).unwrap();
        let transaction = connection
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .unwrap();
        assert!(restore_deleted_document_in_transaction(&transaction, " ").is_err());
        assert!(permanently_delete_document_in_transaction(&transaction, "missing").is_err());
        transaction.rollback().unwrap();
        assert_eq!(table_count(&connection, "documents").unwrap(), 0);
        assert_eq!(table_count(&connection, "deleted_documents").unwrap(), 0);
    }
}
