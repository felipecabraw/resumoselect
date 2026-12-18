//! User-initiated Drive export/import. Provider tokens never cross the WebView boundary.
use super::*;
use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
use reqwest::blocking::{Client, Response};
use reqwest::Url;
use sha2::{Digest, Sha256};
use std::io::{BufRead, BufReader, Read};
use std::net::TcpListener;
use std::time::Instant;
use tauri_plugin_opener::OpenerExt;

const SCOPE: &str = "https://www.googleapis.com/auth/drive.file";
const DOCX: &str = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const GOOGLE_DOC: &str = "application/vnd.google-apps.document";
const FOLDER: &str = "application/vnd.google-apps.folder";
const LIMIT: usize = 64 * 1024 * 1024;
const CREDENTIAL: &str = "google-drive-refresh-v1";
static CANCELLED: AtomicBool = AtomicBool::new(false);
static BUSY: AtomicBool = AtomicBool::new(false);
struct BusyGuard;
impl Drop for BusyGuard {
    fn drop(&mut self) {
        BUSY.store(false, Ordering::SeqCst);
    }
}
fn lock_operation() -> Result<BusyGuard, String> {
    BUSY.compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
        .map_err(|_| "Já existe uma operação do Drive em andamento.".to_string())?;
    CANCELLED.store(false, Ordering::SeqCst);
    Ok(BusyGuard)
}

#[derive(Serialize, Deserialize)]
struct Credential {
    refresh_token: String,
    email: String,
}
#[derive(Deserialize)]
struct Token {
    access_token: String,
    refresh_token: Option<String>,
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct DriveStatus {
    configured: bool,
    email: Option<String>,
}
#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct DriveFile {
    id: String,
    name: String,
    mime_type: String,
    web_view_link: Option<String>,
}
#[derive(Serialize)]
pub(crate) struct DriveDownload {
    file: DriveFile,
    bytes: Vec<u8>,
}

fn config() -> Result<(&'static str, &'static str), String> {
    let id = option_env!("GOOGLE_DRIVE_CLIENT_ID").unwrap_or("");
    if !id.ends_with(".apps.googleusercontent.com") {
        return Err("A conexão com o Drive ainda precisa ser configurada pelo responsável pelo aplicativo. Você pode usar Abrir do computador e salvar na pasta do Drive para computador.".into());
    }
    Ok((id, option_env!("GOOGLE_DRIVE_CLIENT_SECRET").unwrap_or("")))
}
fn entry() -> Result<keyring::Entry, String> {
    keyring::Entry::new("com.resumoselect.desktop", CREDENTIAL)
        .map_err(|_| "Não foi possível acessar a credencial protegida do Drive.".into())
}
fn credential() -> Result<Option<Credential>, String> {
    match entry()?.get_password() {
        Ok(value) => serde_json::from_str(&value)
            .map(Some)
            .map_err(|_| "Reconecte sua conta do Drive.".into()),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(_) => Err("Não foi possível ler a credencial protegida do Drive.".into()),
    }
}
pub(crate) fn configure_crypto() {
    let _ = rustls::crypto::aws_lc_rs::default_provider().install_default();
}
fn client() -> Result<Client, String> {
    configure_crypto();
    Client::builder()
        .timeout(Duration::from_secs(120))
        .connect_timeout(Duration::from_secs(15))
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .map_err(|_| "Não foi possível iniciar a conexão segura com o Google.".into())
}
fn response(response: Response) -> Result<Response, String> {
    match response.status().as_u16() {
        200..=299 => Ok(response),
        401 => Err("A autorização do Google expirou ou foi revogada. Reconecte sua conta.".into()),
        403 => Err("O Google não permitiu acessar este arquivo ou a cota foi atingida. Confira a permissão e tente novamente.".into()),
        404 => Err("O arquivo ou pasta não foi encontrado no Drive.".into()),
        429 | 500..=599 => Err("O Google Drive está temporariamente indisponível. Tente novamente mais tarde.".into()),
        _ => Err("O Google não concluiu a operação. Reconecte sua conta e tente novamente.".into()),
    }
}
fn network(_: reqwest::Error) -> String {
    "Não foi possível acessar o Google Drive. Confira sua conexão e tente novamente.".into()
}
fn access_token(client: &Client) -> Result<String, String> {
    let (id, secret) = config()?;
    let credential = credential()?.ok_or("Conecte sua conta Google antes de continuar.")?;
    let token: Token = response(
        client
            .post("https://oauth2.googleapis.com/token")
            .form(&[
                ("client_id", id),
                ("client_secret", secret),
                ("refresh_token", &credential.refresh_token),
                ("grant_type", "refresh_token"),
            ])
            .send()
            .map_err(network)?,
    )?
    .json()
    .map_err(network)?;
    Ok(token.access_token)
}
fn valid_file_id(id: &str) -> Result<(), String> {
    if id.is_empty()
        || id.len() > 200
        || !id
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || c == b'-' || c == b'_')
    {
        return Err("Identificador de arquivo inválido.".into());
    }
    Ok(())
}
fn metadata(client: &Client, token: &str, id: &str) -> Result<DriveFile, String> {
    valid_file_id(id)?;
    response(
        client
            .get(format!("https://www.googleapis.com/drive/v3/files/{id}"))
            .bearer_auth(token)
            .query(&[
                ("fields", "id,name,mimeType,webViewLink"),
                ("supportsAllDrives", "true"),
            ])
            .send()
            .map_err(network)?,
    )?
    .json()
    .map_err(network)
}

fn authorization_url(
    client_id: &str,
    redirect: &str,
    state: &str,
    challenge: &str,
    kind: &str,
) -> Result<Url, String> {
    let mut url = Url::parse("https://accounts.google.com/o/oauth2/v2/auth")
        .map_err(|_| "Endereço OAuth inválido".to_string())?;
    url.query_pairs_mut().extend_pairs([
        ("client_id", client_id),
        ("redirect_uri", redirect),
        ("response_type", "code"),
        ("scope", SCOPE),
        ("access_type", "offline"),
        ("prompt", "consent select_account"),
        ("include_granted_scopes", "false"),
        ("state", state),
        ("code_challenge", challenge),
        ("code_challenge_method", "S256"),
        ("trigger_onepick", "true"),
        ("allow_multiple", "false"),
    ]);
    if kind == "folder" {
        url.query_pairs_mut()
            .append_pair("allow_folder_selection", "true")
            .append_pair("mimetypes", FOLDER);
    } else {
        url.query_pairs_mut().append_pair(
            "mimetypes",
            &format!("{DOCX},{GOOGLE_DOC},application/json,application/octet-stream"),
        );
    }
    Ok(url)
}
fn callback(target: &str, state: &str) -> Result<(String, String), String> {
    if !target.starts_with("/callback?") {
        return Err("Retorno OAuth inválido.".into());
    }
    let url = Url::parse(&format!("http://127.0.0.1{target}"))
        .map_err(|_| "Retorno OAuth inválido".to_string())?;
    let values: std::collections::HashMap<_, _> = url.query_pairs().into_owned().collect();
    if values.get("state").map(String::as_str) != Some(state) {
        return Err("A autorização não corresponde a esta solicitação. Tente novamente.".into());
    }
    if values.contains_key("error") {
        return Err("A conexão com o Google foi cancelada ou não autorizada.".into());
    }
    let code = values
        .get("code")
        .filter(|value| !value.is_empty())
        .ok_or("O Google não retornou o código de autorização.")?
        .clone();
    let picked = values
        .get("picked_file_ids")
        .filter(|value| !value.contains(','))
        .ok_or("Escolha um arquivo ou pasta no seletor do Google.")?
        .clone();
    valid_file_id(&picked)?;
    Ok((code, picked))
}
fn choose(app: AppHandle, kind: String) -> Result<DriveFile, String> {
    if !["file", "folder"].contains(&kind.as_str()) {
        return Err("Tipo de seleção inválido.".into());
    }
    let (id, secret) = config()?;
    let listener = TcpListener::bind("127.0.0.1:0")
        .map_err(|_| "Não foi possível receber a autorização local do Google.".to_string())?;
    listener.set_nonblocking(true).map_err(|e| e.to_string())?;
    let redirect = format!(
        "http://127.0.0.1:{}/callback",
        listener.local_addr().map_err(|e| e.to_string())?.port()
    );
    let state = uuid::Uuid::new_v4().simple().to_string();
    let verifier = format!(
        "{}{}",
        uuid::Uuid::new_v4().simple(),
        uuid::Uuid::new_v4().simple()
    );
    let challenge = URL_SAFE_NO_PAD.encode(Sha256::digest(verifier.as_bytes()));
    app.opener()
        .open_url(
            authorization_url(id, &redirect, &state, &challenge, &kind)?.as_str(),
            None::<&str>,
        )
        .map_err(|_| "Não foi possível abrir o navegador para conectar o Google.".to_string())?;
    let start = Instant::now();
    let (code, picked) = loop {
        if CANCELLED.load(Ordering::SeqCst) || start.elapsed() > Duration::from_secs(240) {
            return Err("Seleção cancelada ou tempo de autorização esgotado.".into());
        }
        match listener.accept() {
            Ok((mut stream, peer)) => {
                if !peer.ip().is_loopback() {
                    continue;
                }
                stream.set_read_timeout(Some(Duration::from_secs(2))).ok();
                let mut line = String::new();
                if BufReader::new((&stream).take(16_384))
                    .read_line(&mut line)
                    .is_err()
                {
                    continue;
                }
                let target = line.split_whitespace().nth(1).unwrap_or("");
                if !line.starts_with("GET ") || !target.starts_with("/callback?") {
                    let _ = stream.write_all(
                        b"HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n",
                    );
                    continue;
                }
                let result = callback(target, &state);
                let html = "<!doctype html><meta charset=utf-8><title>ResumoSelect</title><p>Volte ao ResumoSelect para conferir o resultado da conexao. Esta janela pode ser fechada.</p>";
                let _ = write!(stream,"HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nCache-Control: no-store\r\nReferrer-Policy: no-referrer\r\nContent-Security-Policy: default-src 'none'\r\nConnection: close\r\n\r\n{html}",html.len());
                // Invalid states do not consume the legitimate authorization attempt.
                if result
                    .as_ref()
                    .is_err_and(|error| error.contains("não corresponde"))
                {
                    continue;
                }
                break result?;
            }
            Err(error) if error.kind() == std::io::ErrorKind::WouldBlock => {
                thread::sleep(Duration::from_millis(40))
            }
            Err(_) => return Err("Não foi possível receber a autorização do Google.".into()),
        }
    };
    let client = client()?;
    let token: Token = response(
        client
            .post("https://oauth2.googleapis.com/token")
            .form(&[
                ("client_id", id),
                ("client_secret", secret),
                ("code", &code),
                ("redirect_uri", &redirect),
                ("code_verifier", &verifier),
                ("grant_type", "authorization_code"),
            ])
            .send()
            .map_err(network)?,
    )?
    .json()
    .map_err(network)?;
    let file = metadata(&client, &token.access_token, &picked)?;
    if kind == "folder" && file.mime_type != FOLDER {
        return Err("Escolha uma pasta para salvar no Drive.".into());
    }
    let about: serde_json::Value = response(
        client
            .get("https://www.googleapis.com/drive/v3/about")
            .bearer_auth(&token.access_token)
            .query(&[("fields", "user(emailAddress)")])
            .send()
            .map_err(network)?,
    )?
    .json()
    .map_err(network)?;
    let credential = Credential {
        refresh_token: token
            .refresh_token
            .ok_or("O Google não concedeu acesso offline. Conecte novamente.")?,
        email: about["user"]["emailAddress"]
            .as_str()
            .unwrap_or("Conta Google conectada")
            .to_string(),
    };
    let serialized = serde_json::to_string(&credential).map_err(|e| e.to_string())?;
    if serialized.encode_utf16().count() > 1000 {
        return Err("A credencial do Google excede o limite protegido do Windows.".into());
    }
    if CANCELLED.load(Ordering::SeqCst) {
        return Err("Operação cancelada.".into());
    }
    entry()?
        .set_password(&serialized)
        .map_err(|_| "Não foi possível guardar a autorização no Windows.".to_string())?;
    Ok(file)
}

#[tauri::command]
pub(crate) fn drive_status(window: WebviewWindow) -> Result<DriveStatus, String> {
    ensure_window(&window, "main")?;
    Ok(DriveStatus {
        configured: config().is_ok(),
        email: credential()?.map(|value| value.email),
    })
}
#[tauri::command]
pub(crate) fn drive_cancel(window: WebviewWindow) -> Result<(), String> {
    ensure_window(&window, "main")?;
    CANCELLED.store(true, Ordering::SeqCst);
    Ok(())
}
#[tauri::command]
pub(crate) async fn drive_choose(
    app: AppHandle,
    window: WebviewWindow,
    kind: String,
) -> Result<DriveFile, String> {
    ensure_window(&window, "main")?;
    let guard = lock_operation()?;
    tauri::async_runtime::spawn_blocking(move || {
        let _guard = guard;
        choose(app, kind)
    })
    .await
    .map_err(|_| "A seleção do Google foi interrompida.".to_string())?
}
#[tauri::command]
pub(crate) async fn drive_disconnect(window: WebviewWindow) -> Result<(), String> {
    ensure_window(&window, "main")?;
    let guard = lock_operation()?;
    tauri::async_runtime::spawn_blocking(move || {
        let _guard = guard;
        if let Some(credential) = credential()? {
            response(
                client()?
                    .post("https://oauth2.googleapis.com/revoke")
                    .form(&[("token", credential.refresh_token)])
                    .send()
                    .map_err(network)?,
            )?;
        }
        match entry()?.delete_credential() {
            Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
            Err(_) => Err("Não foi possível remover a credencial do Drive no Windows.".into()),
        }
    })
    .await
    .map_err(|_| "A desconexão foi interrompida.".to_string())?
}

#[tauri::command]
pub(crate) async fn drive_download(
    window: WebviewWindow,
    id: String,
) -> Result<DriveDownload, String> {
    ensure_window(&window, "main")?;
    let guard = lock_operation()?;
    tauri::async_runtime::spawn_blocking(move || {
        let _guard = guard;
        let client = client()?;
        let token = access_token(&client)?;
        let mut file = metadata(&client, &token, &id)?;
        let request = if file.mime_type == GOOGLE_DOC {
            file.name = format!("{}.docx", file.name);
            client
                .get(format!(
                    "https://www.googleapis.com/drive/v3/files/{id}/export"
                ))
                .query(&[("mimeType", DOCX)])
        } else {
            if file.mime_type != DOCX && !file.name.ends_with(".resumoselect") {
                return Err("Escolha um DOCX, Google Docs ou resumo portátil.".into());
            }
            client
                .get(format!("https://www.googleapis.com/drive/v3/files/{id}"))
                .query(&[("alt", "media"), ("supportsAllDrives", "true")])
        };
        let response = response(request.bearer_auth(token).send().map_err(network)?)?;
        if response
            .content_length()
            .is_some_and(|length| length > LIMIT as u64)
        {
            return Err("O arquivo excede 64 MB.".into());
        }
        let mut bytes = Vec::new();
        response
            .take(LIMIT as u64 + 1)
            .read_to_end(&mut bytes)
            .map_err(|_| "O download foi interrompido. Tente novamente.".to_string())?;
        if bytes.len() > LIMIT {
            return Err("O arquivo excede 64 MB.".into());
        }
        Ok(DriveDownload { file, bytes })
    })
    .await
    .map_err(|_| "O download foi interrompido.".to_string())?
}

#[tauri::command]
pub(crate) async fn drive_upload(
    window: WebviewWindow,
    folder_id: String,
    name: String,
    mime_type: String,
    bytes: Vec<u8>,
) -> Result<DriveFile, String> {
    ensure_window(&window, "main")?;
    if bytes.is_empty()
        || bytes.len() > LIMIT
        || name.is_empty()
        || name.chars().count() > 240
        || ![DOCX, "application/pdf", "application/json"].contains(&mime_type.as_str())
    {
        return Err("O arquivo para envio é inválido ou excede 64 MB.".into());
    }
    let guard = lock_operation()?;
    tauri::async_runtime::spawn_blocking(move || {
        let _guard = guard;
        let client = client()?;
        let token = access_token(&client)?;
        if metadata(&client, &token, &folder_id)?.mime_type != FOLDER {
            return Err("Escolha uma pasta do Drive.".into());
        }
        // Always create a new copy. A retry never silently overwrites another computer's work.
        let start = response(
            client
                .post("https://www.googleapis.com/upload/drive/v3/files")
                .bearer_auth(&token)
                .query(&[
                    ("uploadType", "resumable"),
                    ("fields", "id,name,mimeType,webViewLink"),
                    ("supportsAllDrives", "true"),
                ])
                .header("X-Upload-Content-Type", &mime_type)
                .header("X-Upload-Content-Length", bytes.len())
                .json(&serde_json::json!({"name":name,"parents":[folder_id],"mimeType":mime_type}))
                .send()
                .map_err(network)?,
        )?;
        let location = start
            .headers()
            .get("location")
            .and_then(|value| value.to_str().ok())
            .ok_or("O Google não iniciou o envio.")?;
        let url = Url::parse(location).map_err(|_| "Endereço de envio inválido".to_string())?;
        if url.scheme() != "https"
            || url.host_str() != Some("www.googleapis.com")
            || !url.path().starts_with("/upload/drive/")
        {
            return Err("O Google retornou um destino de envio inesperado.".into());
        }
        response(
            client
                .put(url)
                .bearer_auth(token)
                .header("Content-Type", mime_type)
                .body(bytes)
                .send()
                .map_err(network)?,
        )?
        .json()
        .map_err(network)
    })
    .await
    .map_err(|_| "O envio foi interrompido.".to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn oauth_requests_only_selected_files_and_uses_pkce() {
        let url = authorization_url(
            "client",
            "http://127.0.0.1:1234/callback",
            "nonce",
            "challenge",
            "file",
        )
        .unwrap();
        let values: std::collections::HashMap<_, _> = url.query_pairs().into_owned().collect();
        assert_eq!(values["scope"], SCOPE);
        assert_eq!(values["trigger_onepick"], "true");
        assert_eq!(values["code_challenge_method"], "S256");
        assert_eq!(values["include_granted_scopes"], "false");
    }
    #[test]
    fn oauth_rejects_wrong_state_cancel_and_multiple_selection() {
        assert!(callback("/callback?state=wrong&code=x&picked_file_ids=f", "correct").is_err());
        assert!(callback("/callback?state=s&error=access_denied", "s").is_err());
        assert!(callback("/callback?state=s&code=x&picked_file_ids=f,g", "s").is_err());
        assert_eq!(
            callback("/callback?state=s&code=x&picked_file_ids=f", "s").unwrap(),
            ("x".into(), "f".into())
        );
    }
    #[test]
    fn file_ids_cannot_change_request_paths() {
        assert!(valid_file_id("../token").is_err());
        assert!(valid_file_id("file-id_1").is_ok());
    }
    #[test]
    fn secure_http_client_initializes_without_network() {
        assert!(client().is_ok());
    }
}
