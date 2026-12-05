//! Hof-Server auf einem Linux-PC: derselbe Systemdienst wie auf Proxmox (linux/install.sh), mitgeliefert im Programm.
//! Einschalten, Ausschalten und Port-Änderung laufen über pkexec – Linux fragt einmal nach dem Passwort.
//! Updates des Servers holt danach der Dienst `agraropen-update` selbst, unabhängig vom Programmfenster.

use std::path::Path;
use std::process::{Command, Stdio};

const UNIT: &str = "/etc/systemd/system/agraropen.service";
const CONF: &str = "/etc/agraropen.conf";
const DATA: &str = "/var/lib/agraropen";

fn port() -> u16 {
    std::fs::read_to_string(CONF).ok().and_then(|t| t.lines().find_map(|l| l.trim().strip_prefix("AGRAROPEN_PORT=").and_then(|p| p.trim().parse().ok()))).unwrap_or(8443)
}

fn has(cmd: &str) -> bool {
    Command::new("sh").args(["-c", &format!("command -v {cmd}")]).stdout(Stdio::null()).stderr(Stdio::null()).status().map(|s| s.success()).unwrap_or(false)
}

pub fn status(server: &Path) -> serde_json::Value {
    let installed = Path::new(UNIT).exists();
    let usable = has("systemctl") && has("pkexec") && (installed || server.join("server.mjs").exists());
    let running = installed && Command::new("systemctl").args(["is-active", "--quiet", "agraropen"]).status().map(|s| s.success()).unwrap_or(false);
    serde_json::json!({ "installed": installed, "running": running, "port": port(), "data": DATA, "unsupported": !usable, "keepAwake": null })
}

/// Befehl als root über pkexec ausführen, Fehlertext zurückgeben
fn root(args: &[&str]) -> Result<(), String> {
    let o = Command::new("pkexec").args(args).stdin(Stdio::null()).output().map_err(|e| format!("pkexec: {e}"))?;
    if o.status.success() { return Ok(()); }
    // 126 = Passwort-Abfrage abgebrochen, 127 = nicht berechtigt
    Err(match o.status.code() {
        Some(126) | Some(127) => "Abgebrochen – die Passwort-Abfrage wurde nicht bestätigt.".into(),
        _ => { let e = String::from_utf8_lossy(&o.stderr); let t = String::from_utf8_lossy(&o.stdout); format!("Hat nicht geklappt: {}", if e.trim().is_empty() { t.trim() } else { e.trim() }) }
    })
}

pub fn setup(server: &Path, on: bool) -> Result<String, String> {
    if on {
        root(&["sh", &server.join("install.sh").display().to_string()])?;
        Ok("Hof-Server läuft als Systemdienst".into())
    } else {
        root(&["sh", "/opt/agraropen/uninstall.sh"])?;
        Ok(format!("Hof-Server entfernt – die Daten bleiben in {DATA}"))
    }
}

/// Port ändern und den Dienst neu starten. Der Port steht als eigenes Argument im Aufruf, nicht im Skript.
pub fn configure(port: u16) -> Result<String, String> {
    if !(1024..=65534).contains(&port) { return Err("Der Port muss zwischen 1024 und 65534 liegen.".into()); }
    let script = r#"sed -i "s/^#\{0,1\}AGRAROPEN_PORT=.*/AGRAROPEN_PORT=$1/" /etc/agraropen.conf
if command -v ufw >/dev/null 2>&1 && ufw status 2>/dev/null | grep -q "Status: active"; then ufw allow "$1/tcp" >/dev/null; fi
systemctl restart agraropen"#;
    root(&["sh", "-c", script, "agraropen", &port.to_string()])?;
    Ok("Einstellungen gespeichert, Hof-Server neu gestartet".into())
}
