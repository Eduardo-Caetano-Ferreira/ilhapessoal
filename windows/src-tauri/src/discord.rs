// Discord notifications, through the Discord app already running on this
// computer. Discord listens on a local pipe (`discord-ipc-N`, "RPC"); Coucou
// signs in there as the user's own app (Client ID + Secret from
// discord.com/developers, kept in the keystore), asks for the
// `rpc.notifications.read` permission — Discord shows an "Authorize" prompt once —
// and then receives each notification Discord itself would show: DMs, mentions.
//
// Nothing leaves this computer except the OAuth token exchange with discord.com.
// The access is read-only, and the refresh token lives in the keystore.

use std::sync::{LazyLock, Mutex};
use std::time::Duration;

use serde::Serialize;
use serde_json::{json, Value};
use tauri::{AppHandle, Emitter};
use tokio::io::{AsyncRead, AsyncReadExt, AsyncWrite, AsyncWriteExt};

use crate::secrets;

const ID_KEY: &str = "discord-client-id";
const SECRET_KEY: &str = "discord-client-secret";
const REFRESH_KEY: &str = "discord-refresh";
/// Must be added under OAuth2 → Redirects in the Discord developer portal.
const REDIRECT: &str = "http://localhost";
const PILL: &str = "integration_discord";

trait Pipe: AsyncRead + AsyncWrite + Unpin + Send {}
impl<T: AsyncRead + AsyncWrite + Unpin + Send> Pipe for T {}
type Conn = Box<dyn Pipe>;

#[derive(Serialize, Clone, Default, PartialEq)]
pub struct DiscordStatus {
    /// "off" | "setup" | "waiting" | "authorizing" | "connected" | "error"
    pub state: String,
    pub detail: String,
}

#[derive(Serialize, Clone)]
struct DiscordNote {
    title: String,
    body: String,
    channel_id: String,
}

static STATUS: LazyLock<Mutex<DiscordStatus>> = LazyLock::new(|| Mutex::new(DiscordStatus { state: "off".into(), detail: String::new() }));

fn set_status(app: &AppHandle, state: &str, detail: &str) {
    let next = DiscordStatus { state: state.into(), detail: detail.into() };
    let changed = {
        let mut s = STATUS.lock().unwrap();
        let changed = *s != next;
        *s = next.clone();
        changed
    };
    if changed {
        let _ = app.emit("discord-status", next);
    }
}

#[tauri::command]
pub fn discord_status() -> DiscordStatus {
    STATUS.lock().unwrap().clone()
}

/// Starts the background loop: connects whenever the pill is on and the keys are set.
pub fn start(app: AppHandle) {
    tauri::async_runtime::spawn(async move {
        loop {
            if !crate::integrations::enabled(&app, PILL) {
                set_status(&app, "off", "");
                tokio::time::sleep(Duration::from_secs(5)).await;
                continue;
            }
            let (Some(id), Some(secret)) = (secrets::get(ID_KEY), secrets::get(SECRET_KEY)) else {
                set_status(&app, "setup", "Falta o Client ID e o Secret");
                tokio::time::sleep(Duration::from_secs(5)).await;
                continue;
            };
            match session(&app, &id, &secret).await {
                Ok(()) => set_status(&app, "waiting", "Discord fechou a conexão"),
                Err(e) => set_status(&app, "error", &e),
            }
            tokio::time::sleep(Duration::from_secs(12)).await;
        }
    });
}

async fn open() -> Option<Conn> {
    for n in 0..10 {
        #[cfg(windows)]
        {
            use tokio::net::windows::named_pipe::ClientOptions;
            if let Ok(c) = ClientOptions::new().open(format!(r"\\.\pipe\discord-ipc-{n}")) {
                return Some(Box::new(c));
            }
        }
        #[cfg(unix)]
        {
            let dirs = [std::env::var("XDG_RUNTIME_DIR").ok(), std::env::var("TMPDIR").ok(), Some("/tmp".to_string())];
            for dir in dirs.into_iter().flatten() {
                if let Ok(c) = tokio::net::UnixStream::connect(format!("{dir}/discord-ipc-{n}")).await {
                    return Some(Box::new(c));
                }
            }
        }
    }
    None
}

async fn send(p: &mut Conn, op: u32, v: &Value) -> std::io::Result<()> {
    let body = serde_json::to_vec(v)?;
    let mut buf = Vec::with_capacity(8 + body.len());
    buf.extend_from_slice(&op.to_le_bytes());
    buf.extend_from_slice(&(body.len() as u32).to_le_bytes());
    buf.extend_from_slice(&body);
    p.write_all(&buf).await
}

async fn recv(p: &mut Conn) -> std::io::Result<(u32, Value)> {
    let mut head = [0u8; 8];
    p.read_exact(&mut head).await?;
    let op = u32::from_le_bytes([head[0], head[1], head[2], head[3]]);
    let len = u32::from_le_bytes([head[4], head[5], head[6], head[7]]) as usize;
    if len > 1 << 20 {
        return Err(std::io::Error::new(std::io::ErrorKind::InvalidData, "frame too large"));
    }
    let mut body = vec![0u8; len];
    p.read_exact(&mut body).await?;
    Ok((op, serde_json::from_slice(&body).unwrap_or(Value::Null)))
}

/// Sends a command and waits for its answer (same nonce), answering pings meanwhile.
async fn request(p: &mut Conn, cmd: &str, args: Value, evt: Option<&str>, wait: Duration) -> Result<Value, String> {
    let nonce = format!("{:x}", std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_nanos()).unwrap_or(0));
    let mut msg = json!({"cmd": cmd, "args": args, "nonce": nonce});
    if let Some(e) = evt {
        msg["evt"] = json!(e);
    }
    send(p, 1, &msg).await.map_err(|e| e.to_string())?;
    let deadline = tokio::time::Instant::now() + wait;
    loop {
        let left = deadline.saturating_duration_since(tokio::time::Instant::now());
        let (op, v) = tokio::time::timeout(left, recv(p)).await.map_err(|_| "Discord não respondeu".to_string())?.map_err(|e| e.to_string())?;
        match op {
            3 => {
                let _ = send(p, 4, &v).await;
            }
            2 => return Err("Discord fechou a conexão".into()),
            _ if v.get("nonce").and_then(Value::as_str) == Some(&nonce) => {
                if v.get("evt").and_then(Value::as_str) == Some("ERROR") {
                    let m = v.pointer("/data/message").and_then(Value::as_str).unwrap_or("erro do Discord");
                    return Err(m.to_string());
                }
                return Ok(v.get("data").cloned().unwrap_or(Value::Null));
            }
            _ => {}
        }
    }
}

async fn token_call(form: &[(&str, &str)]) -> Result<(String, Option<String>), String> {
    let client = reqwest::Client::builder().user_agent("Coucou").timeout(Duration::from_secs(15)).build().map_err(|e| e.to_string())?;
    let res = client.post("https://discord.com/api/oauth2/token").form(form).send().await.map_err(|e| e.to_string())?;
    let ok = res.status().is_success();
    let v: Value = res.json().await.map_err(|e| e.to_string())?;
    if !ok {
        let why = v.get("error_description").or_else(|| v.get("error")).and_then(Value::as_str).unwrap_or("o Discord recusou");
        return Err(format!("Discord: {why}"));
    }
    let access = v.get("access_token").and_then(Value::as_str).ok_or("sem access_token")?.to_string();
    Ok((access, v.get("refresh_token").and_then(Value::as_str).map(str::to_string)))
}

async fn session(app: &AppHandle, id: &str, secret: &str) -> Result<(), String> {
    set_status(app, "waiting", "Abra o Discord");
    let Some(mut p) = open().await else { return Err("Discord não está aberto".into()) };

    send(&mut p, 0, &json!({"v": 1, "client_id": id})).await.map_err(|e| e.to_string())?;
    // READY
    loop {
        let (op, v) = tokio::time::timeout(Duration::from_secs(10), recv(&mut p)).await.map_err(|_| "Discord não respondeu".to_string())?.map_err(|e| e.to_string())?;
        if op == 2 {
            let m = v.get("message").and_then(Value::as_str).unwrap_or("Client ID recusado");
            return Err(m.to_string());
        }
        if v.get("evt").and_then(Value::as_str) == Some("READY") {
            break;
        }
    }

    // A token from an earlier run, else ask Discord's user once.
    let mut access: Option<String> = None;
    if let Some(refresh) = secrets::get_internal(REFRESH_KEY) {
        match token_call(&[("client_id", id), ("client_secret", secret), ("grant_type", "refresh_token"), ("refresh_token", &refresh)]).await {
            Ok((a, r)) => {
                if let Some(r) = r {
                    let _ = secrets::set_internal(REFRESH_KEY, &r);
                }
                access = Some(a);
            }
            Err(_) => {
                let _ = secrets::set_internal(REFRESH_KEY, "");
            }
        }
    }
    let mut access = match access {
        Some(a) => a,
        None => {
            set_status(app, "authorizing", "Aprove o acesso na janela do Discord");
            let data = request(
                &mut p,
                "AUTHORIZE",
                json!({"client_id": id, "scopes": ["rpc", "rpc.notifications.read"]}),
                None,
                Duration::from_secs(180),
            )
            .await?;
            let code = data.get("code").and_then(Value::as_str).ok_or("sem código de autorização")?.to_string();
            let (a, r) = token_call(&[
                ("client_id", id),
                ("client_secret", secret),
                ("grant_type", "authorization_code"),
                ("code", &code),
                ("redirect_uri", REDIRECT),
            ])
            .await?;
            if let Some(r) = r {
                let _ = secrets::set_internal(REFRESH_KEY, &r);
            }
            a
        }
    };
    if access.is_empty() {
        return Err("token vazio".into());
    }
    request(&mut p, "AUTHENTICATE", json!({"access_token": access}), None, Duration::from_secs(15)).await?;
    access.clear();
    request(&mut p, "SUBSCRIBE", json!({}), Some("NOTIFICATION_CREATE"), Duration::from_secs(15)).await?;
    set_status(app, "connected", "");

    loop {
        let (op, v) = recv(&mut p).await.map_err(|e| e.to_string())?;
        match op {
            3 => {
                let _ = send(&mut p, 4, &v).await;
            }
            2 => return Ok(()),
            _ if v.get("evt").and_then(Value::as_str) == Some("NOTIFICATION_CREATE") => {
                if let Some(note) = note_from(v.get("data").unwrap_or(&Value::Null)) {
                    let _ = app.emit("discord-notification", note);
                }
            }
            _ => {}
        }
    }
}

fn clip(s: &str, max: usize) -> String {
    s.chars().take(max).collect()
}

/// `NOTIFICATION_CREATE`'s data: `{channel_id, message: {content, author}, title, body, icon_url}`.
fn note_from(d: &Value) -> Option<DiscordNote> {
    let text = |p: &str| d.pointer(p).and_then(Value::as_str).unwrap_or("").to_string();
    let title = text("/title");
    let body = {
        let b = text("/body");
        if b.is_empty() { text("/message/content") } else { b }
    };
    let title = if title.is_empty() { text("/message/author/username") } else { title };
    if title.is_empty() && body.is_empty() {
        return None;
    }
    Some(DiscordNote { title: clip(&title, 80), body: clip(&body, 300), channel_id: text("/channel_id") })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_notification_becomes_a_title_and_a_text() {
        let d = json!({"channel_id": "1", "title": "Ana", "body": "oi!", "message": {"content": "oi!", "author": {"username": "ana"}}});
        let n = note_from(&d).unwrap();
        assert_eq!((n.title.as_str(), n.body.as_str(), n.channel_id.as_str()), ("Ana", "oi!", "1"));
        // No title: the author's name; no body: the message.
        let d = json!({"message": {"content": "tudo bem?", "author": {"username": "bia"}}});
        let n = note_from(&d).unwrap();
        assert_eq!((n.title.as_str(), n.body.as_str()), ("bia", "tudo bem?"));
        assert!(note_from(&json!({})).is_none());
    }

    #[test]
    fn long_texts_are_cut() {
        let d = json!({"title": "x".repeat(500), "body": "y".repeat(900)});
        let n = note_from(&d).unwrap();
        assert_eq!((n.title.chars().count(), n.body.chars().count()), (80, 300));
    }
}
