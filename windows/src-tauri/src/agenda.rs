// The Agenda pill: fetches the user's Google Calendar through its "secret
// address in iCal format" (Calendar settings → Integrate calendar), kept in the
// keystore. Read-only. The address is only ever requested from Google itself,
// over https, and the answer is capped in size.

use std::time::Duration;

const KEY: &str = "google-calendar-ics";
const MAX_BYTES: usize = 8 * 1024 * 1024;

fn allowed(url: &str) -> Result<reqwest::Url, String> {
    let u = reqwest::Url::parse(url.trim()).map_err(|_| "Endereço inválido".to_string())?;
    let host = u.host_str().unwrap_or("");
    if u.scheme() != "https" || !(host == "calendar.google.com" || host == "www.google.com") {
        return Err("Use o endereço secreto em formato iCal do Google Agenda".into());
    }
    Ok(u)
}

/// The calendar's .ics text.
#[tauri::command]
pub async fn agenda_fetch() -> Result<String, String> {
    let url = crate::secrets::get(KEY).ok_or_else(|| "Falta o endereço do Google Agenda".to_string())?;
    let url = allowed(&url)?;
    let client = reqwest::Client::builder()
        .user_agent("Coucou")
        .timeout(Duration::from_secs(20))
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .map_err(|e| e.to_string())?;
    let res = client.get(url).send().await.map_err(|_| "Sem conexão com o Google".to_string())?;
    if !res.status().is_success() {
        return Err(format!("O Google respondeu {}", res.status().as_u16()));
    }
    if res.content_length().map(|n| n as usize > MAX_BYTES).unwrap_or(false) {
        return Err("Agenda grande demais".into());
    }
    let bytes = res.bytes().await.map_err(|e| e.to_string())?;
    if bytes.len() > MAX_BYTES {
        return Err("Agenda grande demais".into());
    }
    let text = String::from_utf8_lossy(&bytes).into_owned();
    if !text.contains("BEGIN:VCALENDAR") {
        return Err("O endereço não devolveu uma agenda".into());
    }
    Ok(text)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_googles_https_addresses_are_fetched() {
        assert!(allowed("https://calendar.google.com/calendar/ical/a%40b.com/private-xyz/basic.ics").is_ok());
        assert!(allowed("http://calendar.google.com/x.ics").is_err());
        assert!(allowed("https://evil.example/calendar.google.com.ics").is_err());
        assert!(allowed("https://calendar.google.com.evil.example/x.ics").is_err());
        assert!(allowed("nonsense").is_err());
    }
}
