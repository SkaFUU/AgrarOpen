//! Update des Desktop-Programms selbst – auch ohne Hof-Server auf diesem PC.
//!
//! Wie beim Hof-Server (server/update.ts): agraropen-update.json aus dem öffentlichen Release, signiert mit dem Schlüssel
//! des Herausgebers. Angenommen wird nur, was zur Signatur und zur Prüfsumme passt.
//! Env zum Testen: AGRAROPEN_UPDATES (eigene Adresse), AGRAROPEN_TEST_VERSION (so tun, als wäre das die Version),
//! AGRAROPEN_TEST_NO_RUN (nur herunterladen und prüfen).

use base64::{engine::general_purpose::STANDARD, Engine};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::time::Duration;
use tauri::{AppHandle, Manager};

const REPO: &str = "SkaFUU/AgrarOpen-Releases";
/// Öffentlicher Schlüssel (SPKI, Ed25519) – derselbe wie in server/update.ts
const PUBLIC_KEY: &str = "MCowBQYDK2VwAyEAMVK/Azf423Ams9M88BR/uSX5o4o61u9yyRhelX4teC0=";
#[cfg(windows)]
const TARGET: &str = "win-x64-programm";
#[cfg(not(windows))]
const TARGET: &str = "linux-x64-programm";

#[derive(Deserialize, Clone)]
struct Entry { name: String, sha256: String }
#[derive(Deserialize)]
struct Manifest { app: String, version: String, #[serde(default)] date: String, #[serde(default)] notes: String, files: HashMap<String, Entry> }

#[derive(Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct Status { current: String, latest: Option<String>, notes: String, date: String, available: bool, can_install: bool, error: String }

fn newer(a: &str, b: &str) -> bool {
    let p = |s: &str| s.split('.').map(|x| x.parse::<u32>().unwrap_or(0)).collect::<Vec<_>>();
    let (x, y) = (p(a), p(b));
    for i in 0..x.len().max(y.len()) {
        let (m, n) = (x.get(i).copied().unwrap_or(0), y.get(i).copied().unwrap_or(0));
        if m != n { return m > n; }
    }
    false
}

/// Signatur (base64) über die Bytes des Manifests prüfen
fn verify(json: &[u8], sig: &str) -> bool {
    let Ok(spki) = STANDARD.decode(PUBLIC_KEY) else { return false };
    let Ok(s) = STANDARD.decode(sig.trim()) else { return false };
    if spki.len() < 32 { return false; }
    ring::signature::UnparsedPublicKey::new(&ring::signature::ED25519, &spki[spki.len() - 32..]).verify(json, &s).is_ok()
}

fn client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder().user_agent("AgrarOpen-Programm").connect_timeout(Duration::from_secs(15)).build().map_err(|e| e.to_string())
}

/// Datei aus dem Release holen (version None = neueste). Klemmt der normale Download-Link, derselbe Inhalt über die GitHub-API.
async fn fetch(c: &reqwest::Client, name: &str, version: Option<&str>, t: Duration) -> Result<reqwest::Response, String> {
    let off = "Keine Verbindung zum Update-Server (Internet?).".to_string();
    if let Ok(base) = std::env::var("AGRAROPEN_UPDATES") { return c.get(format!("{base}{name}")).timeout(t).send().await.map_err(|_| off); }
    let url = match version {
        Some(v) => format!("https://github.com/{REPO}/releases/download/v{v}/{name}"),
        None => format!("https://github.com/{REPO}/releases/latest/download/{name}"),
    };
    if let Ok(r) = c.get(&url).timeout(t).send().await { if r.status().is_success() || r.status().as_u16() == 404 { return Ok(r); } }
    let tag = version.map(|v| format!("tags/v{v}")).unwrap_or_else(|| "latest".into());
    let rel = c.get(format!("https://api.github.com/repos/{REPO}/releases/{tag}")).header("accept", "application/vnd.github+json").timeout(t).send().await.map_err(|_| off.clone())?;
    let j: serde_json::Value = serde_json::from_str(&rel.text().await.map_err(|_| off.clone())?).map_err(|_| off.clone())?;
    let asset = j.get("assets").and_then(|a| a.as_array()).and_then(|a| a.iter().find(|x| x.get("name").and_then(|n| n.as_str()) == Some(name)));
    let api = asset.and_then(|a| a.get("url")).and_then(|u| u.as_str()).ok_or("Datei im Release nicht gefunden.")?;
    c.get(api).header("accept", "application/octet-stream").timeout(t).send().await.map_err(|_| off)
}

async fn latest(c: &reqwest::Client) -> Result<Manifest, String> {
    let t = Duration::from_secs(30);
    let get = |f: &'static str| async move {
        let r = fetch(c, f, None, t).await?;
        if !r.status().is_success() { return Err(format!("Update-Server meldet {}.", r.status().as_u16())); }
        r.bytes().await.map_err(|e| e.to_string())
    };
    let (json, sig) = (get("agraropen-update.json").await?, get("agraropen-update.json.sig").await?);
    if !verify(&json, &String::from_utf8_lossy(&sig)) { return Err("Die Signatur des Updates stimmt nicht – Update abgelehnt.".into()); }
    let m: Manifest = serde_json::from_slice(&json).map_err(|_| "Unbekanntes Update-Format.".to_string())?;
    if m.app != "AgrarOpen" || m.version.split('.').count() != 3 || !m.version.split('.').all(|x| x.parse::<u32>().is_ok()) { return Err("Unbekanntes Update-Format.".into()); }
    Ok(m)
}

fn current(app: &AppHandle) -> String { std::env::var("AGRAROPEN_TEST_VERSION").unwrap_or_else(|_| app.package_info().version.to_string()) }
/// Die Vorschau-Ausgabe steht nicht im Manifest und bleibt, wie sie ist
fn preview(app: &AppHandle) -> bool { app.config().identifier.ends_with(".vorschau") }
fn update_dir(app: &AppHandle) -> Result<PathBuf, String> { Ok(app.path().app_cache_dir().map_err(|e| e.to_string())?.join("update")) }
/// Reste eines früheren Updates wegräumen
pub fn cleanup(app: &AppHandle) { if let Ok(d) = update_dir(app) { let _ = std::fs::remove_dir_all(d); } }

#[tauri::command]
pub async fn app_update_status(app: AppHandle) -> Result<Status, String> {
    let mut s = Status { current: current(&app), ..Default::default() };
    if preview(&app) { return Ok(s); }
    match async { latest(&client()?).await }.await {
        Ok(m) => {
            s.available = newer(&m.version, &s.current);
            s.can_install = s.available && m.files.contains_key(TARGET);
            if s.available { s.notes = m.notes; s.date = m.date; }
            s.latest = Some(m.version);
        }
        Err(e) => s.error = e,
    }
    Ok(s)
}

async fn download(c: &reqwest::Client, version: &str, f: &Entry, dir: &Path) -> Result<PathBuf, String> {
    if f.name.is_empty() || !f.name.bytes().all(|b| b.is_ascii_alphanumeric() || b"._-".contains(&b)) || f.name.starts_with('.') { return Err("Ungültiger Dateiname im Update.".into()); }
    std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    let (dest, part) = (dir.join(&f.name), dir.join(format!("{}.part", f.name)));
    let mut r = fetch(c, &f.name, Some(version), Duration::from_secs(15 * 60)).await?;
    if !r.status().is_success() { return Err(format!("Download fehlgeschlagen ({}).", r.status().as_u16())); }
    let mut out = std::fs::File::create(&part).map_err(|e| e.to_string())?;
    while let Some(chunk) = r.chunk().await.map_err(|e| e.to_string())? { out.write_all(&chunk).map_err(|e| e.to_string())?; }
    out.sync_all().map_err(|e| e.to_string())?; drop(out);
    std::fs::rename(&part, &dest).map_err(|e| e.to_string())?;
    Ok(dest)
}

/// Prüfsumme der offenen Datei (Windows: die Datei bleibt dabei für andere gesperrt, bis das Programm endet)
fn sha_ok(file: &mut std::fs::File, want: &str) -> Result<bool, String> {
    let (mut h, mut buf) = (Sha256::new(), vec![0u8; 1 << 16]);
    loop { let n = file.read(&mut buf).map_err(|e| e.to_string())?; if n == 0 { break; } h.update(&buf[..n]); }
    Ok(h.finalize().iter().map(|b| format!("{b:02x}")).collect::<String>() == want)
}

fn open_locked(p: &Path) -> Result<std::fs::File, String> {
    let mut o = std::fs::OpenOptions::new(); o.read(true);
    #[cfg(windows)] { use std::os::windows::fs::OpenOptionsExt; o.share_mode(1); }   // nur Lesen erlaubt
    o.open(p).map_err(|e| e.to_string())
}

/// Herunterladen, prüfen, installieren. Windows: Installationsprogramm startet, dieses Fenster schließt sich und kommt danach neu.
#[tauri::command]
pub async fn app_update_install(app: AppHandle) -> Result<String, String> {
    if preview(&app) { return Err("Die Vorschau wird nicht aktualisiert.".into()); }
    let c = client()?;
    let m = latest(&c).await?;
    if !newer(&m.version, &current(&app)) { return Err("Schon aktuell.".into()); }
    let f = m.files.get(TARGET).ok_or("Für dieses System gibt es kein Paket.")?.clone();
    let file = download(&c, &m.version, &f, &update_dir(&app)?).await?;
    let mut hold = open_locked(&file)?;
    if !sha_ok(&mut hold, &f.sha256)? { drop(hold); let _ = std::fs::remove_file(&file); return Err("Prüfsumme stimmt nicht – Download beschädigt.".into()); }
    if std::env::var_os("AGRAROPEN_TEST_NO_RUN").is_some() { return Ok(format!("geprüft: {}", file.display())); }
    let (a, path) = (app.clone(), file.clone());
    tauri::async_runtime::spawn_blocking(move || -> Result<(), String> {
        #[cfg(windows)] {
            crate::dienst::run_installer(&path, "/S /R")?;
            drop(hold);
            a.exit(0);
            Ok(())
        }
        #[cfg(not(windows))] {
            let o = std::process::Command::new("pkexec").args(["apt-get", "install", "-y", "--allow-downgrades"]).arg(&path).stdin(std::process::Stdio::null()).output().map_err(|e| format!("pkexec: {e}"))?;
            drop(hold);
            if !o.status.success() {
                return Err(match o.status.code() { Some(126) | Some(127) => "Abgebrochen – die Passwort-Abfrage wurde nicht bestätigt.".into(), _ => format!("Installieren hat nicht geklappt: {}", String::from_utf8_lossy(&o.stderr).trim()) });
            }
            a.restart()
        }
    }).await.map_err(|e| e.to_string())??;
    Ok(String::new())
}
