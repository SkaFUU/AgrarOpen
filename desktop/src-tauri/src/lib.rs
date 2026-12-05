// AgrarOpen Desktop-Programm: zeigt die App (app/dist) im eigenen Fenster, mit eigener Kopie der Daten.
// Anfragen an den Hof-Server laufen über hof.rs (Fingerabdruck statt Zertifikatswarnung).
// Hof-Server auf diesem PC: Windows-Dienst (dienst.rs) bzw. Systemdienst (dienst_linux.rs), ein- und ausschaltbar aus dem Fenster.
// Update des Programms selbst: update.rs.
mod hof;
mod update;
#[cfg(windows)]
pub mod dienst;
#[cfg(not(windows))]
mod dienst_linux;

use tauri::{Manager, WebviewUrl, WebviewWindowBuilder};

/// Mitgelieferter Server-Teil (Linux: Unterordner `server` der Programm-Ressourcen)
#[cfg(not(windows))]
fn server_dir(app: &tauri::AppHandle) -> std::path::PathBuf { app.path().resource_dir().unwrap_or_default().join("server") }

/// Hof-Server auf diesem PC: läuft er? (ohne Administrator)
#[tauri::command]
fn server_status(app: tauri::AppHandle) -> serde_json::Value {
    #[cfg(windows)] { let _ = app; serde_json::to_value(dienst::status()).unwrap() }
    #[cfg(not(windows))] { dienst_linux::status(&server_dir(&app)) }
}

/// Hof-Server auf diesem PC einschalten (on) oder entfernen – das System fragt einmal nach
#[tauri::command]
async fn server_setup(app: tauri::AppHandle, on: bool) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        #[cfg(windows)] { let _ = app; dienst::elevated(if on { "--dienst-einrichten" } else { "--dienst-entfernen" }) }
        #[cfg(not(windows))] { dienst_linux::setup(&server_dir(&app), on) }
    }).await.map_err(|e| e.to_string())?
}

/// Port und „PC wach halten“ des Hof-Servers auf diesem PC ändern – das System fragt einmal nach
#[tauri::command]
async fn server_configure(port: u16, keep_awake: bool) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        #[cfg(windows)] { if dienst::test_mode() { dienst::write_cfg(port, keep_awake) } else { dienst::elevated(&format!("--dienst-einstellen {port} {}", keep_awake as u8)) } }
        #[cfg(not(windows))] { let _ = keep_awake; dienst_linux::configure(port) }
    }).await.map_err(|e| e.to_string())?
}

/// Offiziellen Link (Nachschlagewerk, Quellen) im Standard-Browser öffnen – das Fenster selbst öffnet keine neuen Fenster.
/// Nur https, und ohne Kommandozeile dazwischen (kein Einschleusen über die Adresse).
#[tauri::command]
fn open_url(url: String) -> Result<(), String> {
    if !url.starts_with("https://") || url.chars().any(|c| c.is_whitespace() || c == '"') { return Err("Nur https-Adressen".into()); }
    #[cfg(windows)]
    std::process::Command::new("rundll32").args(["url.dll,FileProtocolHandler", &url]).spawn().map_err(|e| e.to_string())?;
    #[cfg(target_os = "linux")]
    std::process::Command::new("xdg-open").arg(&url).spawn().map_err(|e| e.to_string())?;
    Ok(())
}

pub fn run() {
    tauri::Builder::default()
        // nur ein Fenster: zwei Programme auf derselben Datenbank würden sich die Daten überschreiben
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            if let Some(w) = app.get_webview_window("main") { let _ = w.unminimize(); let _ = w.set_focus(); }
        }))
        .setup(|app| {
            // AGRAROPEN_DESKTOP_DATA: anderer Datenordner (zum Testen neben der installierten Version)
            let dir = std::env::var_os("AGRAROPEN_DESKTOP_DATA").map(Into::into).unwrap_or(app.path().app_data_dir()?);
            app.manage(hof::Hof::load(dir));
            update::cleanup(app.handle());
            // AGRAROPEN_TEST_OFFSCREEN: Fenster außerhalb des Bildschirms und ohne Fokus (automatische Tests am PC des Benutzers).
            // Nicht über .position(): Windows (tao) nimmt eine Startposition außerhalb aller Bildschirme nicht an und setzt das
            // Fenster dann auf die Standardposition. Deshalb unsichtbar anlegen, danach verschieben und erst dann zeigen.
            let test = std::env::var_os("AGRAROPEN_TEST_OFFSCREEN").is_some();
            let mut w = WebviewWindowBuilder::new(app, "main", WebviewUrl::default())
                .title("AgrarOpen").inner_size(1280.0, 860.0).min_inner_size(380.0, 500.0);
            if test { w = w.visible(false).focused(false).skip_taskbar(true); }
            let win = w.build()?;
            if test {
                win.set_position(tauri::PhysicalPosition::new(-6000, 0))?;
                win.show()?;
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![hof::hof_http, hof::hof_trust, hof::hof_probe, hof::hof_discover, server_status, server_setup, server_configure, update::app_update_status, update::app_update_install, open_url])
        .run(tauri::generate_context!())
        .expect("AgrarOpen konnte nicht starten");
}
