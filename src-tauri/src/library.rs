use super::*;

#[derive(Debug, Clone, Deserialize, Serialize)]
pub(crate) struct LibraryFolder {
    pub id: String,
    pub name: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct LibraryState {
    pub documents: Vec<SummaryDocument>,
    pub folders: Vec<LibraryFolder>,
    pub unreadable_ids: Vec<String>,
}

pub(crate) fn folders(connection: &Connection) -> Result<Vec<LibraryFolder>, String> {
    let mut statement = connection
        .prepare("SELECT id, name FROM library_folders ORDER BY name COLLATE NOCASE")
        .map_err(|e| e.to_string())?;
    let rows = statement
        .query_map([], |row| {
            Ok(LibraryFolder {
                id: row.get(0)?,
                name: row.get(1)?,
            })
        })
        .map_err(|e| e.to_string())?;
    rows.collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())
}

pub(crate) fn library_state_from_connection(
    connection: &Connection,
) -> Result<LibraryState, String> {
    library_state(connection)
}

fn library_state(connection: &Connection) -> Result<LibraryState, String> {
    let mut statement = connection
        .prepare("SELECT id, data FROM documents ORDER BY updated_at DESC")
        .map_err(|e| e.to_string())?;
    let rows = statement
        .query_map([], |row| {
            Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
        })
        .map_err(|e| e.to_string())?;
    let mut state = LibraryState {
        documents: vec![],
        folders: folders(connection)?,
        unreadable_ids: vec![],
    };
    for row in rows {
        let (id, data) = row.map_err(|e| e.to_string())?;
        match deserialize_document_compat(&data).and_then(|document| {
            validate_document(&document)?;
            Ok(document)
        }) {
            Ok(document) => state.documents.push(document),
            Err(_) => state.unreadable_ids.push(id),
        }
    }
    Ok(state)
}

#[tauri::command]
pub(crate) fn load_library(app: AppHandle, window: WebviewWindow) -> Result<LibraryState, String> {
    ensure_window(&window, "main")?;
    library_state(&open_database(&app)?)
}

#[derive(Debug, Deserialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub(crate) enum LibraryOperation {
    CreateFolder {
        id: String,
        name: String,
    },
    RenameFolder {
        id: String,
        name: String,
    },
    DeleteFolder {
        id: String,
    },
    Move {
        ids: Vec<String>,
        #[serde(rename = "folderId")]
        folder_id: Option<String>,
    },
    Trash {
        ids: Vec<String>,
    },
    Restore {
        ids: Vec<String>,
    },
}

fn valid_name(name: &str) -> Result<&str, String> {
    let name = name.trim();
    if name.is_empty() || name.chars().count() > 80 {
        return Err("Use um nome de pasta entre 1 e 80 caracteres.".into());
    }
    Ok(name)
}

fn validate_ids(ids: &[String]) -> Result<(), String> {
    if ids.is_empty()
        || ids.len() > 10_000
        || ids.iter().any(|id| id.is_empty() || id.len() > 128)
        || ids.iter().collect::<HashSet<_>>().len() != ids.len()
    {
        return Err("A seleção de documentos é inválida.".into());
    }
    Ok(())
}

fn apply_operation(connection: &mut Connection, operation: LibraryOperation) -> Result<(), String> {
    let transaction = connection
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(|e| e.to_string())?;
    match operation {
        LibraryOperation::CreateFolder { id, name } => {
            validate_ids(std::slice::from_ref(&id))?;
            transaction
                .execute(
                    "INSERT INTO library_folders(id, name) VALUES (?1, ?2)",
                    params![id, valid_name(&name)?],
                )
                .map_err(|e| e.to_string())?;
            crate::sync_store::enqueue_sync_operation(&transaction, "folder", &id, "upsert")?;
        }
        LibraryOperation::RenameFolder { id, name } => {
            if transaction
                .execute(
                    "UPDATE library_folders SET name=?2 WHERE id=?1",
                    params![id, valid_name(&name)?],
                )
                .map_err(|e| e.to_string())?
                != 1
            {
                return Err("A pasta não foi encontrada.".into());
            }
            crate::sync_store::enqueue_sync_operation(&transaction, "folder", &id, "upsert")?;
        }
        LibraryOperation::DeleteFolder { id } => {
            // Keep all documents and versions. A missing folder is displayed as 'Sem pasta'.
            for mut document in load_documents_from_connection(&transaction)? {
                if document.folder_id.as_deref() == Some(&id) {
                    document.folder_id = None;
                    document.updated_at = database_timestamp(&transaction)?;
                    save_document_in_transaction(&transaction, &document)?;
                }
            }
            if transaction
                .execute("DELETE FROM library_folders WHERE id=?1", params![id])
                .map_err(|e| e.to_string())?
                != 1
            {
                return Err("A pasta não foi encontrada.".into());
            }
            crate::sync_store::enqueue_sync_operation(&transaction, "folder", &id, "delete")?;
        }
        LibraryOperation::Move { ids, folder_id } => {
            validate_ids(&ids)?;
            if let Some(ref id) = folder_id {
                if !transaction
                    .query_row(
                        "SELECT EXISTS(SELECT 1 FROM library_folders WHERE id=?1)",
                        params![id],
                        |r| r.get::<_, bool>(0),
                    )
                    .map_err(|e| e.to_string())?
                {
                    return Err("A pasta não foi encontrada.".into());
                }
            }
            for id in ids {
                let data: String = transaction
                    .query_row("SELECT data FROM documents WHERE id=?1", params![id], |r| {
                        r.get(0)
                    })
                    .map_err(|_| {
                        "Um documento não foi encontrado; nenhuma alteração foi feita.".to_string()
                    })?;
                let mut document = deserialize_document_compat(&data)?;
                document.folder_id = folder_id.clone();
                document.updated_at = database_timestamp(&transaction)?;
                save_document_in_transaction(&transaction, &document)?;
            }
        }
        LibraryOperation::Trash { ids } => {
            validate_ids(&ids)?;
            for id in ids {
                trash_in_transaction(&transaction, &id)?;
            }
        }
        LibraryOperation::Restore { ids } => {
            validate_ids(&ids)?;
            for id in ids {
                restore_deleted_document_in_transaction(&transaction, &id)?;
            }
        }
    }
    transaction.commit().map_err(|e| e.to_string())
}

fn trash_in_transaction(transaction: &Transaction<'_>, id: &str) -> Result<(), String> {
    let count = transaction.execute("INSERT INTO deleted_documents(id,title,deleted_at,data)
        SELECT id,title,strftime('%Y-%m-%dT%H:%M:%fZ','now'),data FROM documents WHERE id=?1
        ON CONFLICT(id) DO UPDATE SET title=excluded.title,deleted_at=excluded.deleted_at,data=excluded.data", params![id]).map_err(|e| e.to_string())?;
    if count != 1 {
        return Err("Um documento não foi encontrado; nenhum documento foi excluído.".into());
    }
    transaction
        .execute("DELETE FROM documents WHERE id=?1", params![id])
        .map_err(|e| e.to_string())?;
    crate::sync_store::enqueue_sync_operation(transaction, "document", id, "trash")?;
    Ok(())
}

#[tauri::command]
pub(crate) fn change_library(
    app: AppHandle,
    window: WebviewWindow,
    operation: LibraryOperation,
) -> Result<LibraryState, String> {
    ensure_window(&window, "main")?;
    license_runtime::require_valid_license()?;
    let mut connection = open_database(&app)?;
    apply_operation(&mut connection, operation)?;
    library_state(&connection)
}

fn parse_json_backup(bytes: &[u8]) -> Result<EditableBackup, String> {
    let mut raw: serde_json::Value = serde_json::from_slice(bytes)
        .map_err(|_| "Backup inválido (JSON malformado).".to_string())?;

    // Accept single portable .resumoselect document files transparently.
    if raw.get("format").and_then(serde_json::Value::as_str) == Some("resumoselect.document") {
        let mut doc_value = raw
            .get("document")
            .cloned()
            .ok_or_else(|| "O arquivo .resumoselect não contém um documento válido.".to_string())?;
        normalize_legacy_document_json(&mut doc_value);
        let document: SummaryDocument = serde_json::from_value(doc_value)
            .map_err(|e| format!("Documento portátil inválido: {e}"))?;
        let folders = match raw.get("folder").filter(|value| !value.is_null()) {
            Some(folder_value) => {
                vec![
                    serde_json::from_value::<LibraryFolder>(folder_value.clone())
                        .map_err(|e| format!("Pasta do arquivo portátil inválida: {e}"))?,
                ]
            }
            None => vec![],
        };
        let exported_at = document.updated_at.clone();
        let backup = EditableBackup {
            schema_version: BACKUP_SCHEMA_VERSION,
            exported_at,
            documents: vec![document],
            folders,
        };
        validate_backup(&backup)?;
        return Ok(backup);
    }

    // Normalize legacy document items (e.g. topic items missing "kind": "text") before deserializing.
    if let Some(documents) = raw
        .get_mut("documents")
        .and_then(serde_json::Value::as_array_mut)
    {
        for document in documents {
            normalize_legacy_document_json(document);
        }
    }

    if let Some(object) = raw.as_object_mut() {
        if !object.contains_key("exportedAt") {
            object.insert(
                "exportedAt".to_string(),
                serde_json::Value::String(current_timestamp()),
            );
        }
        if !object.contains_key("schemaVersion") && object.contains_key("documents") {
            object.insert(
                "schemaVersion".to_string(),
                serde_json::Value::Number(BACKUP_SCHEMA_VERSION.into()),
            );
        }
    }

    let backup: EditableBackup =
        serde_json::from_value(raw).map_err(|e| format!("Backup inválido: {e}"))?;
    validate_backup(&backup)?;
    Ok(backup)
}

fn read_sqlite_backup(path: &Path) -> Result<EditableBackup, String> {
    let connection = Connection::open_with_flags(path, rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY)
        .map_err(|e| format!("Não foi possível abrir o banco SQLite selecionado: {e}"))?;
    let has_documents_table: bool = connection
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type='table' AND name='documents')",
            [],
            |row| row.get(0),
        )
        .map_err(|e| format!("Não foi possível inspecionar o banco SQLite: {e}"))?;
    if !has_documents_table {
        return Err("O arquivo SQLite selecionado não pertence ao ResumoSelect.".into());
    }
    let has_folders_table: bool = connection
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type='table' AND name='library_folders')",
            [],
            |row| row.get(0),
        )
        .unwrap_or(false);
    let folders = if has_folders_table {
        folders(&connection)?
    } else {
        vec![]
    };
    let mut statement = connection
        .prepare("SELECT data FROM documents ORDER BY updated_at DESC")
        .map_err(|e| e.to_string())?;
    let rows = statement
        .query_map([], |row| row.get::<_, String>(0))
        .map_err(|e| e.to_string())?;
    let mut documents = vec![];
    for row in rows {
        let data = row.map_err(|e| e.to_string())?;
        if let Ok(document) = deserialize_document_compat(&data) {
            if validate_document(&document).is_ok() {
                documents.push(document);
            }
        }
    }
    if documents.is_empty() {
        return Err("Nenhum resumo válido foi encontrado no banco SQLite selecionado.".into());
    }
    let backup = EditableBackup {
        schema_version: BACKUP_SCHEMA_VERSION,
        exported_at: current_timestamp(),
        documents,
        folders,
    };
    validate_backup(&backup)?;
    Ok(backup)
}

pub(crate) fn read_backup_from_path(path: &Path) -> Result<EditableBackup, String> {
    let metadata = fs::metadata(path).map_err(|e| e.to_string())?;
    if metadata.len() > MAX_BINARY_FILE_BYTES as u64 {
        return Err("O backup excede 512 MB.".into());
    }
    let bytes = fs::read(path).map_err(|e| e.to_string())?;
    if bytes.starts_with(b"SQLite format 3\0")
        || path
            .extension()
            .and_then(|ext| ext.to_str())
            .is_some_and(|ext| ext.eq_ignore_ascii_case("sqlite"))
    {
        return read_sqlite_backup(path);
    }
    parse_json_backup(&bytes)
}

#[tauri::command]
pub(crate) fn read_backup(
    app: AppHandle,
    window: WebviewWindow,
) -> Result<Option<EditableBackup>, String> {
    ensure_window(&window, "main")?;
    let Some(path) = app
        .dialog()
        .file()
        .add_filter("Backup ResumoSelect", &["json", "resumoselect", "sqlite"])
        .blocking_pick_file()
    else {
        return Ok(None);
    };
    let path = path.as_path().ok_or("Caminho inválido")?;
    read_backup_from_path(path).map(Some)
}

fn validate_backup(backup: &EditableBackup) -> Result<(), String> {
    if !(1..=BACKUP_SCHEMA_VERSION).contains(&backup.schema_version)
        || backup.documents.len() > MAX_RECOVERY_DOCUMENTS
    {
        return Err("Versão ou tamanho de backup não suportado.".into());
    }
    let mut ids = HashSet::new();
    for document in &backup.documents {
        validate_document(document)?;
        if !ids.insert(&document.id) {
            return Err("O backup contém documentos repetidos.".into());
        }
    }
    ids.clear();
    for folder in &backup.folders {
        valid_name(&folder.name)?;
        validate_ids(std::slice::from_ref(&folder.id))?;
        if !ids.insert(&folder.id) {
            return Err("O backup contém pastas repetidas.".into());
        }
    }
    Ok(())
}

fn merge_backup(
    connection: &mut Connection,
    backup: EditableBackup,
    mode: &str,
) -> Result<(), String> {
    validate_backup(&backup)?;
    if !["keep", "replace", "copy"].contains(&mode) {
        return Err("Escolha como tratar documentos existentes.".into());
    }
    let transaction = connection
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(|e| e.to_string())?;
    for folder in backup.folders {
        // Preserve local folder names on id conflict.
        transaction
            .execute(
                "INSERT OR IGNORE INTO library_folders(id,name) VALUES (?1,?2)",
                params![folder.id, folder.name.trim()],
            )
            .map_err(|e| e.to_string())?;
        crate::sync_store::enqueue_sync_operation(&transaction, "folder", &folder.id, "upsert")?;
    }
    for mut document in backup.documents {
        let exists: bool = transaction
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM documents WHERE id=?1)",
                params![document.id],
                |r| r.get(0),
            )
            .map_err(|e| e.to_string())?;
        if exists && mode == "keep" {
            continue;
        }
        if exists && mode == "copy" {
            document.id = uuid::Uuid::new_v4().to_string();
            document.title = format!(
                "{} (cópia)",
                document.title.chars().take(230).collect::<String>()
            );
        }
        save_document_in_transaction(&transaction, &document)?;
    }
    transaction.commit().map_err(|e| e.to_string())
}

#[tauri::command]
pub(crate) fn restore_backup(
    app: AppHandle,
    window: WebviewWindow,
    backup: EditableBackup,
    mode: String,
) -> Result<LibraryState, String> {
    ensure_window(&window, "main")?;
    license_runtime::require_valid_license()?;
    let mut connection = open_database(&app)?;
    // Snapshot the complete existing database before any replacement, including malformed records.
    // SQLite VACUUM INTO makes a consistent recovery file without copying an active WAL incompletely.
    let directory = backup_directory(&app)?;
    let snapshot = directory.join(format!("antes-restauracao-{}.sqlite", uuid::Uuid::new_v4()));
    connection
        .execute(
            "VACUUM INTO ?1",
            params![snapshot.to_string_lossy().as_ref()],
        )
        .map_err(|e| format!("Não foi possível proteger a base antes da restauração: {e}"))?;
    merge_backup(&mut connection, backup, &mode)?;
    library_state(&connection)
}

#[tauri::command]
pub(crate) fn add_imported_document(
    app: AppHandle,
    window: WebviewWindow,
    mut document: SummaryDocument,
    folder: Option<LibraryFolder>,
) -> Result<LibraryState, String> {
    ensure_window(&window, "main")?;
    license_runtime::require_valid_license()?;
    validate_document(&document)?;
    let mut connection = open_database(&app)?;
    let transaction = connection
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(|e| e.to_string())?;
    let exists: bool = transaction.query_row("SELECT EXISTS(SELECT 1 FROM documents WHERE id=?1) OR EXISTS(SELECT 1 FROM deleted_documents WHERE id=?1)", params![document.id], |r| r.get(0)).map_err(|e| e.to_string())?;
    if exists {
        return Err("Já existe um documento com este identificador. Abra o arquivo novamente para criar uma cópia.".into());
    }
    if let Some(folder) = folder {
        validate_ids(std::slice::from_ref(&folder.id))?;
        transaction
            .execute(
                "INSERT OR IGNORE INTO library_folders(id,name) VALUES (?1,?2)",
                params![folder.id, valid_name(&folder.name)?],
            )
            .map_err(|e| e.to_string())?;
        document.folder_id = Some(folder.id);
    } else {
        document.folder_id = None;
    }
    save_document_in_transaction(&transaction, &document)?;
    transaction.commit().map_err(|e| e.to_string())?;
    library_state(&connection)
}

#[cfg(test)]
mod tests {
    use super::*;
    fn database() -> Connection {
        let connection = Connection::open_in_memory().unwrap();
        prepare_database(&connection).unwrap();
        connection
    }
    #[test]
    fn corrupt_document_does_not_hide_valid_documents() {
        let mut connection = database();
        let document = super::super::tests::test_document("Válido", "2026-12-09");
        let transaction = connection.transaction().unwrap();
        save_document_in_transaction(&transaction, &document).unwrap();
        transaction.commit().unwrap();
        connection
            .execute(
                "INSERT INTO documents VALUES ('broken','broken','','','{')",
                [],
            )
            .unwrap();
        let state = library_state(&connection).unwrap();
        assert_eq!(state.documents.len(), 1);
        assert_eq!(state.unreadable_ids, ["broken"]);
        assert!(load_documents_from_connection(&connection).is_err());
    }
    #[test]
    fn batch_deletion_rolls_back_when_one_id_is_missing() {
        let mut connection = database();
        let document = super::super::tests::test_document("Válido", "2026-12-09");
        let transaction = connection.transaction().unwrap();
        save_document_in_transaction(&transaction, &document).unwrap();
        transaction.commit().unwrap();
        assert!(apply_operation(
            &mut connection,
            LibraryOperation::Trash {
                ids: vec![document.id, "missing".into()]
            }
        )
        .is_err());
        assert_eq!(
            load_documents_from_connection(&connection).unwrap().len(),
            1
        );
        assert!(list_deleted_documents_from_connection(&connection)
            .unwrap()
            .is_empty());
    }
    #[test]
    fn backup_import_modes_preserve_or_copy_conflicts() {
        let mut connection = database();
        for (title, mode) in [("Atual", "keep"), ("Antigo", "keep"), ("Cópia", "copy")] {
            let document = super::super::tests::test_document(title, "2026-12-09");
            merge_backup(
                &mut connection,
                EditableBackup {
                    schema_version: 1,
                    exported_at: "".into(),
                    documents: vec![document],
                    folders: vec![],
                },
                mode,
            )
            .unwrap();
        }
        let documents = load_documents_from_connection(&connection).unwrap();
        assert_eq!(documents.len(), 2);
        assert!(documents.iter().any(|d| d.title == "Atual"));
    }

    #[test]
    fn folders_survive_backup_and_deletion_never_removes_documents() {
        let mut connection = database();
        let mut document = super::super::tests::test_document("Aula", "2026-12-09");
        document.folder_id = Some("folder".into());
        merge_backup(
            &mut connection,
            EditableBackup {
                schema_version: 2,
                exported_at: "".into(),
                documents: vec![document.clone()],
                folders: vec![LibraryFolder {
                    id: "folder".into(),
                    name: "Português".into(),
                }],
            },
            "keep",
        )
        .unwrap();
        let backup = build_automatic_backup(&connection).unwrap();
        assert_eq!(backup.folders[0].name, "Português");
        assert_eq!(backup.documents[0].folder_id.as_deref(), Some("folder"));
        apply_operation(
            &mut connection,
            LibraryOperation::DeleteFolder {
                id: "folder".into(),
            },
        )
        .unwrap();
        let state = library_state(&connection).unwrap();
        assert!(state.folders.is_empty());
        assert_eq!(state.documents.len(), 1);
        assert_eq!(state.documents[0].folder_id, None);
        apply_operation(
            &mut connection,
            LibraryOperation::Trash {
                ids: vec![document.id.clone()],
            },
        )
        .unwrap();
        apply_operation(
            &mut connection,
            LibraryOperation::Restore {
                ids: vec![document.id],
            },
        )
        .unwrap();
        assert_eq!(library_state(&connection).unwrap().documents.len(), 1);
    }

    #[test]
    fn local_schema_upgrade_preserves_old_data_and_rejects_future_schema() {
        let connection = database();
        connection
            .execute(
                "INSERT INTO documents VALUES ('old','Antigo','','','{}')",
                [],
            )
            .unwrap();
        connection
            .execute_batch("DROP TABLE library_folders; PRAGMA user_version=2;")
            .unwrap();
        prepare_database(&connection).unwrap();
        prepare_database(&connection).unwrap();
        assert_eq!(
            connection
                .query_row("SELECT count(*) FROM documents", [], |r| r.get::<_, i64>(0))
                .unwrap(),
            1
        );
        assert!(folders(&connection).unwrap().is_empty());
        connection.execute_batch("PRAGMA user_version=99;").unwrap();
        assert!(prepare_database(&connection).is_err());
    }

    #[test]
    fn replacement_backup_is_atomic_when_one_document_is_invalid() {
        let mut connection = database();
        let original = super::super::tests::test_document("Atual", "2026-12-09");
        merge_backup(
            &mut connection,
            EditableBackup {
                schema_version: 1,
                exported_at: "".into(),
                documents: vec![original.clone()],
                folders: vec![],
            },
            "replace",
        )
        .unwrap();
        let mut invalid = original;
        invalid.id = "invalid".into();
        invalid.title = "".into();
        assert!(merge_backup(
            &mut connection,
            EditableBackup {
                schema_version: 2,
                exported_at: "".into(),
                documents: vec![invalid],
                folders: vec![]
            },
            "replace"
        )
        .is_err());
        assert_eq!(
            load_documents_from_connection(&connection).unwrap()[0].title,
            "Atual"
        );
    }

    #[test]
    fn read_backup_accepts_legacy_json_portable_resumoselect_and_sqlite_files() {
        // 1. Legacy JSON backup with topic item missing "kind"
        let legacy_json = serde_json::json!({
            "schemaVersion": 1,
            "exportedAt": "2026-01-10T10:00:00.000Z",
            "documents": [{
                "id": "legacy-doc",
                "title": "Resumo Legado",
                "createdAt": "2026-01-10T10:00:00.000Z",
                "updatedAt": "2026-01-10T10:00:00.000Z",
                "blocks": [{
                    "id": "topic-1",
                    "kind": "text",
                    "isTopic": true,
                    "content": "Tópico",
                    "createdAt": "2026-01-10T10:00:00.000Z",
                    "items": [{
                        "id": "item-1",
                        "content": "Item legado sem kind",
                        "createdAt": "2026-01-10T10:00:00.000Z"
                    }]
                }]
            }]
        });
        let parsed_legacy = parse_json_backup(&serde_json::to_vec(&legacy_json).unwrap()).unwrap();
        assert_eq!(parsed_legacy.documents.len(), 1);
        assert_eq!(parsed_legacy.documents[0].title, "Resumo Legado");

        // 2. Single portable .resumoselect file
        let portable = serde_json::json!({
            "format": "resumoselect.document",
            "schemaVersion": 1,
            "document": super::super::tests::test_document("Portátil", "2026-12-18"),
            "folder": { "id": "f-1", "name": "Direito Civil" }
        });
        let parsed_portable = parse_json_backup(&serde_json::to_vec(&portable).unwrap()).unwrap();
        assert_eq!(parsed_portable.documents.len(), 1);
        assert_eq!(parsed_portable.folders.len(), 1);
        assert_eq!(parsed_portable.folders[0].name, "Direito Civil");

        // 3. Direct SQLite database backup file
        let temp_path = std::env::temp_dir().join(format!(
            "resumoselect-backup-test-{}.sqlite",
            uuid::Uuid::new_v4()
        ));
        {
            let mut sqlite_conn = Connection::open(&temp_path).unwrap();
            prepare_database(&sqlite_conn).unwrap();
            let doc = super::super::tests::test_document("Do SQLite", "2026-12-18");
            let tx = sqlite_conn.transaction().unwrap();
            save_document_in_transaction(&tx, &doc).unwrap();
            tx.commit().unwrap();
        }
        let parsed_sqlite = read_backup_from_path(&temp_path).unwrap();
        let _ = std::fs::remove_file(&temp_path);
        assert_eq!(parsed_sqlite.documents.len(), 1);
        assert_eq!(parsed_sqlite.documents[0].title, "Do SQLite");
    }

    #[test]
    #[ignore = "manual synthetic scaling measurement; never uses the user's database"]
    fn measure_library_scaling() {
        for (count, size) in [(100, 8192), (1000, 8192), (100, 131072)] {
            let mut connection = database();
            let start = std::time::Instant::now();
            let transaction = connection.transaction().unwrap();
            for index in 0..count {
                let mut document = super::super::tests::test_document("Sintético", "2026-12-09");
                document.id = format!("synthetic-{index}");
                document.blocks = serde_json::json!([{ "id":"block", "kind":"text", "content":"x".repeat(size), "createdAt":"2026-12-09" }]);
                save_document_in_transaction(&transaction, &document).unwrap();
            }
            transaction.commit().unwrap();
            let save_ms = start.elapsed().as_millis();
            let start = std::time::Instant::now();
            let documents = load_documents_from_connection(&connection).unwrap();
            let load_ms = start.elapsed().as_millis();
            let start = std::time::Instant::now();
            let backup = serde_json::to_vec(&build_automatic_backup(&connection).unwrap()).unwrap();
            let backup_ms = start.elapsed().as_millis();
            println!("documents={count},text_bytes_each={size},save_ms={save_ms},load_ms={load_ms},backup_ms={backup_ms},backup_bytes={}",backup.len());
            assert_eq!(documents.len(), count);
        }
    }
}
