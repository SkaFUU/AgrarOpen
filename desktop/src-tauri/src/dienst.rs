//! Hof-Server als Windows-Dienst – startet mit Windows, auch ohne Anmeldung, und braucht für Updates keine Rückfrage.
//!
//!   agraropen.exe --dienst               vom Dienst-Manager gestartet: Node-Server starten, überwachen, Updates einspielen
//!   agraropen.exe --dienst-konsole       dasselbe im Vordergrund (zum Testen; Strg+C beendet)
//!   agraropen.exe --dienst-einrichten    (Administrator) Dienst anlegen, Datenordner, Firewall, alten Server-Ordner übernehmen
//!   agraropen.exe --dienst-entfernen     (Administrator) Dienst entfernen – die Daten bleiben
//!
//! Daten: %ProgramData%\AgrarOpen\Server (nur SYSTEM und Administratoren). Der Server selbst ist derselbe wie auf
//! Proxmox (server.mjs mit node.exe im Unterordner `server` des Programms).
//! Env zum Testen: AGRAROPEN_DIENST_DATA (Datenordner), AGRAROPEN_DIENST_PORT.

use std::ffi::OsString;
use std::fs::{self, File, OpenOptions};
use std::io::Write;
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::mpsc;
use std::time::{Duration, Instant};
use windows_service::service::*;
use windows_service::service_control_handler::{self, ServiceControlHandlerResult};
use windows_service::service_manager::{ServiceManager, ServiceManagerAccess};

pub const NAME: &str = "AgrarOpen";
const DISPLAY: &str = "AgrarOpen Hof-Server";
const RULE: &str = "AgrarOpen Hof-Server";
const NO_WINDOW: u32 = 0x0800_0000;

/// Einstellungen des Dienstes (%ProgramData%\AgrarOpen\dienst.json, schreibt nur das Einrichten als Administrator)
#[derive(serde::Deserialize, serde::Serialize, Clone)]
#[serde(default)]
pub struct Cfg { pub port: u16, #[serde(rename = "wachHalten")] pub keep_awake: bool }
impl Default for Cfg { fn default() -> Self { Cfg { port: 8443, keep_awake: true } } }

fn base() -> PathBuf { PathBuf::from(std::env::var_os("PROGRAMDATA").unwrap_or_else(|| "C:\\ProgramData".into())).join("AgrarOpen") }
pub fn data_dir() -> PathBuf { std::env::var_os("AGRAROPEN_DIENST_DATA").map(PathBuf::from).unwrap_or_else(|| base().join("Server")) }
fn cfg_file() -> PathBuf { std::env::var_os("AGRAROPEN_DIENST_CFG").map(PathBuf::from).unwrap_or_else(|| base().join("dienst.json")) }
/// Zum Testen ohne Administrator: tut so, als wäre der Dienst eingerichtet
pub fn test_mode() -> bool { std::env::var_os("AGRAROPEN_TEST_DIENST").is_some() }
pub fn cfg() -> Cfg {
    let mut c: Cfg = fs::read(cfg_file()).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default();
    if let Some(p) = std::env::var("AGRAROPEN_DIENST_PORT").ok().and_then(|p| p.parse().ok()) { c.port = p; }
    if c.port < 1024 || c.port > 65534 { c.port = 8443; }
    c
}
fn exe_dir() -> PathBuf { std::env::current_exe().ok().and_then(|p| p.parent().map(Path::to_path_buf)).unwrap_or_default() }
fn server_dir() -> PathBuf { exe_dir().join("server") }

// ---------------------------------------------------------------- Überwachen (Dienst und Konsole)

struct Log(Option<File>);
impl Log {
    fn open(dir: &Path) -> Log {
        let p = dir.join("server.log");
        if fs::metadata(&p).map(|m| m.len() > 1_000_000).unwrap_or(false) { let _ = fs::rename(&p, dir.join("server.log.alt")); }
        Log(OpenOptions::new().create(true).append(true).open(p).ok())
    }
    fn line(&mut self, s: &str) {
        if let Some(f) = &mut self.0 { let _ = writeln!(f, "{}  {}", now(), s); }
    }
    fn handle(&self) -> Stdio { self.0.as_ref().and_then(|f| f.try_clone().ok()).map(Stdio::from).unwrap_or(Stdio::null()) }
}
fn now() -> String {
    // ohne chrono: Sekunden seit 1970 reichen fürs Protokoll nicht – lokale Zeit über die Windows-API
    let mut t: windows_sys::Win32::Foundation::SYSTEMTIME = unsafe { std::mem::zeroed() };
    unsafe { windows_sys::Win32::System::SystemInformation::GetLocalTime(&mut t) };
    format!("{:04}-{:02}-{:02} {:02}:{:02}:{:02}", t.wYear, t.wMonth, t.wDay, t.wHour, t.wMinute, t.wSecond)
}

/// Job-Objekt: endet dieser Prozess (auch hart), beendet Windows den Node-Server mit – sonst bliebe der Port belegt
fn job() -> isize {
    use windows_sys::Win32::System::JobObjects::*;
    unsafe {
        let j = CreateJobObjectW(std::ptr::null(), std::ptr::null());
        let mut l: JOBOBJECT_EXTENDED_LIMIT_INFORMATION = std::mem::zeroed();
        l.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
        SetInformationJobObject(j, JobObjectExtendedLimitInformation, &l as *const _ as *const _, std::mem::size_of_val(&l) as u32);
        j as isize
    }
}

fn start_node(c: &Cfg, data: &Path, log: &mut Log, job: isize) -> std::io::Result<Child> {
    use std::os::windows::io::AsRawHandle;
    let dir = server_dir();
    let ch = Command::new(dir.join("node.exe")).arg("--no-warnings").arg(dir.join("server.mjs")).current_dir(&dir)
        .env("AGRAROPEN_DATA", data).env("AGRAROPEN_KIND", "windows").env("AGRAROPEN_UPDATE_TARGET", "win-x64-programm")
        .env("AGRAROPEN_PORT", c.port.to_string()).env("AGRAROPEN_LOCAL_PORT", (c.port + 1).to_string())
        .stdin(Stdio::null()).stdout(log.handle()).stderr(log.handle()).creation_flags(NO_WINDOW).spawn()?;
    unsafe { windows_sys::Win32::System::JobObjects::AssignProcessToJobObject(job as _, ch.as_raw_handle() as _) };
    Ok(ch)
}

/// Der Server hat ein Update geladen und geprüft (Signatur + Prüfsumme, server/update.ts) → still installieren.
/// Das Installationsprogramm hält den Dienst an, ersetzt die Dateien und startet ihn wieder.
fn check_update(data: &Path, log: &mut Log) {
    let dir = data.join("update"); let ready = dir.join("ready.json");
    let Ok(txt) = fs::read_to_string(&ready) else { return };
    if fs::remove_file(&ready).is_err() { return; }
    let file = serde_json::from_str::<serde_json::Value>(&txt).ok().and_then(|j| j.get("file").and_then(|f| f.as_str()).map(PathBuf::from));
    let ok = file.as_ref().map(|f| f.is_file() && fs::canonicalize(f).ok().zip(fs::canonicalize(&dir).ok()).map(|(a, b)| a.starts_with(b)).unwrap_or(false)).unwrap_or(false);
    let Some(file) = file.filter(|_| ok) else { log.line("Update verworfen (Datei fehlt oder liegt nicht im Update-Ordner)"); return };
    log.line(&format!("Update wird installiert: {}", file.display()));
    // eigener Prozess, nicht an den Dienst gebunden (DETACHED_PROCESS | CREATE_NEW_PROCESS_GROUP | CREATE_BREAKAWAY_FROM_JOB)
    if let Err(e) = Command::new(&file).arg("/S").creation_flags(0x8 | 0x200 | 0x0100_0000).spawn() {
        log.line(&format!("Update nicht gestartet: {e}"));
        let _ = fs::write(dir.join("result.json"), serde_json::json!({ "ok": false, "error": e.to_string() }).to_string());
    }
}

fn awake(on: bool) {
    use windows_sys::Win32::System::Power::*;
    unsafe { SetThreadExecutionState(if on { ES_CONTINUOUS | ES_SYSTEM_REQUIRED } else { ES_CONTINUOUS }) };
}

/// Node starten und am Laufen halten, bis `stop` kommt
fn supervise(stop: mpsc::Receiver<()>) {
    let c = cfg(); let data = data_dir();
    let _ = fs::create_dir_all(&data);
    let mut log = Log::open(&data);
    log.line(&format!("Dienst gestartet (Port {}, Daten {})", c.port, data.display()));
    if c.keep_awake { awake(true); }
    let mut fails = 0u32; let job = job();
    'outer: loop {
        let mut child = match start_node(&c, &data, &mut log, job) {
            Ok(ch) => { log.line("Hof-Server gestartet"); ch }
            Err(e) => { log.line(&format!("Start fehlgeschlagen: {e}")); if stop.recv_timeout(Duration::from_secs(10)).is_ok() { break 'outer; } continue 'outer; }
        };
        let since = Instant::now();
        loop {
            if stop.recv_timeout(Duration::from_secs(3)).is_ok() { let _ = child.kill(); let _ = child.wait(); log.line("Dienst beendet"); break 'outer; }
            if let Ok(Some(st)) = child.try_wait() {
                if since.elapsed() > Duration::from_secs(120) { fails = 0; }
                fails += 1;
                let wait = Duration::from_secs(match fails { 1 => 1, 2..=4 => 5, _ => 60 });
                log.line(&format!("Hof-Server beendet ({st}) – neuer Start in {} s", wait.as_secs()));
                if stop.recv_timeout(wait).is_ok() { log.line("Dienst beendet"); break 'outer; }
                continue 'outer;
            }
            check_update(&data, &mut log);
        }
    }
    awake(false);
}

windows_service::define_windows_service!(ffi_service_main, service_main);
fn service_main(_: Vec<OsString>) {
    let (tx, rx) = mpsc::channel();
    let h = service_control_handler::register(NAME, move |ev| match ev {
        ServiceControl::Stop | ServiceControl::Shutdown => { let _ = tx.send(()); ServiceControlHandlerResult::NoError }
        ServiceControl::Interrogate => ServiceControlHandlerResult::NoError,
        _ => ServiceControlHandlerResult::NotImplemented,
    });
    let Ok(h) = h else { return };
    let st = |s: ServiceState, acc: ServiceControlAccept| ServiceStatus { service_type: ServiceType::OWN_PROCESS, current_state: s, controls_accepted: acc,
        exit_code: ServiceExitCode::Win32(0), checkpoint: 0, wait_hint: Duration::from_secs(10), process_id: None };
    let _ = h.set_service_status(st(ServiceState::Running, ServiceControlAccept::STOP | ServiceControlAccept::SHUTDOWN));
    supervise(rx);
    let _ = h.set_service_status(st(ServiceState::Stopped, ServiceControlAccept::empty()));
}

/// --dienst: vom Dienst-Manager gestartet
pub fn run_service() { let _ = windows_service::service_dispatcher::start(NAME, ffi_service_main); }
/// --dienst-konsole: zum Testen im Vordergrund (Ende mit Strg+C bzw. Prozess beenden)
pub fn run_console() { let (_tx, rx) = mpsc::channel(); supervise(rx); }

// ---------------------------------------------------------------- Einrichten / Entfernen (als Administrator)

fn netsh(args: &[&str]) { let _ = Command::new("netsh").args(args).creation_flags(NO_WINDOW).status(); }
fn firewall(on: bool) {
    netsh(&["advfirewall", "firewall", "delete", "rule", &format!("name={RULE}")]);
    if !on { return; }
    let node = server_dir().join("node.exe"); let prog = format!("program={}", node.display());
    // nur aus privaten Netzen (Heimnetz, VPN), nicht aus dem Internet – wie bisher im Windows-Programm
    let ips = "remoteip=localsubnet,10.0.0.0/8,172.16.0.0/12,192.168.0.0/16,100.64.0.0/10";
    netsh(&["advfirewall", "firewall", "add", "rule", &format!("name={RULE}"), "dir=in", "action=allow", &prog, "protocol=TCP", ips, "profile=any"]);
    netsh(&["advfirewall", "firewall", "add", "rule", &format!("name={RULE}"), "dir=in", "action=allow", &prog, "protocol=UDP", "localport=8443", ips, "profile=any"]);
}

fn copy_dir(from: &Path, to: &Path) -> std::io::Result<u64> {
    let mut n = 0; fs::create_dir_all(to)?;
    for e in fs::read_dir(from)? {
        let e = e?; let name = e.file_name();
        if name == "update" { continue; }   // halb geladene Updates nicht mitnehmen
        let t = to.join(&name);
        if e.file_type()?.is_dir() { n += copy_dir(&e.path(), &t)?; } else { fs::copy(e.path(), t)?; n += 1; }
    }
    Ok(n)
}

/// Bisheriger Hof-Server des Windows-Programms (bis 0.1.12, Daten unter %LOCALAPPDATA%\AgrarOpen\Server) → hierher kopieren.
/// Hof-Code und Zertifikat bleiben gleich, verbundene Handys merken nichts. Der alte Ordner bleibt unverändert liegen.
fn take_over(data: &Path) -> Option<String> {
    if data.join("server.json").exists() { return None; }
    let old = PathBuf::from(std::env::var_os("LOCALAPPDATA")?).join("AgrarOpen").join("Server");
    if !old.join("server.json").exists() { return None; }
    match copy_dir(&old, data) {
        Ok(n) => {
            let _ = fs::write(old.join("UMGEZOGEN.txt"), format!("Der Hof-Server läuft jetzt als Windows-Dienst.\r\nSeine Daten liegen in {}\r\nDieser Ordner ist die alte Kopie und kann als Sicherung bleiben.\r\n", data.display()));
            Some(format!("{n} Dateien aus {} übernommen", old.display()))
        }
        Err(e) => Some(format!("Übernehmen fehlgeschlagen: {e}")),
    }
}

/// Nur SYSTEM und Administratoren (Hof-Code und Datenbank liegen darin)
fn lock_down(dir: &Path) {
    let _ = Command::new("icacls").arg(dir).args(["/inheritance:r", "/grant:r", "*S-1-5-18:(OI)(CI)F", "/grant:r", "*S-1-5-32-544:(OI)(CI)F"])
        .creation_flags(NO_WINDOW).stdout(Stdio::null()).status();
}

/// Einstellung des alten Windows-Programms (HKCU\Software\AgrarOpen)
fn old_setting(name: &str) -> Option<u32> {
    use windows_sys::Win32::System::Registry::*;
    let w = |s: &str| s.encode_utf16().chain(Some(0)).collect::<Vec<u16>>();
    let (mut v, mut n) = (0u32, 4u32);
    let r = unsafe { RegGetValueW(HKEY_CURRENT_USER, w("Software\\AgrarOpen").as_ptr(), w(name).as_ptr(), RRF_RT_REG_DWORD, std::ptr::null_mut(), &mut v as *mut u32 as *mut _, &mut n) };
    (r == 0).then_some(v)
}

pub fn setup() -> Result<String, String> {
    let data = data_dir(); fs::create_dir_all(&data).map_err(|e| e.to_string())?;
    if !cfg_file().exists() {
        let mut c = Cfg::default();
        // wird der alte Server übernommen, bleibt auch sein Port – sonst stimmt die Adresse auf den Handys nicht mehr
        let old = std::env::var_os("LOCALAPPDATA").map(|d| PathBuf::from(d).join("AgrarOpen").join("Server").join("server.json"));
        if !data.join("server.json").exists() && old.map(|o| o.exists()).unwrap_or(false) {
            if let Some(p) = old_setting("Port").filter(|p| (1024..=65534).contains(p)) { c.port = p as u16; }
            if let Some(k) = old_setting("KeepAwake") { c.keep_awake = k == 1; }
        }
        let _ = fs::write(cfg_file(), serde_json::to_vec_pretty(&c).unwrap());
    }
    let mut msg = vec![];
    if let Some(m) = take_over(&data) { msg.push(m); }
    lock_down(&data);
    let sm = ServiceManager::local_computer(None::<&str>, ServiceManagerAccess::CONNECT | ServiceManagerAccess::CREATE_SERVICE).map_err(|e| format!("Dienst-Manager: {e}"))?;
    let info = ServiceInfo {
        name: NAME.into(), display_name: DISPLAY.into(), service_type: ServiceType::OWN_PROCESS, start_type: ServiceStartType::AutoStart,
        error_control: ServiceErrorControl::Normal, executable_path: std::env::current_exe().map_err(|e| e.to_string())?,
        launch_arguments: vec!["--dienst".into()], dependencies: vec![], account_name: None, account_password: None,
    };
    let acc = ServiceAccess::QUERY_STATUS | ServiceAccess::START | ServiceAccess::STOP | ServiceAccess::CHANGE_CONFIG;
    let svc = match sm.open_service(NAME, acc) {
        Ok(s) => { s.change_config(&info).map_err(|e| format!("Dienst ändern: {e}"))?; s }
        Err(_) => sm.create_service(&info, acc).map_err(|e| format!("Dienst anlegen: {e}"))?,
    };
    let _ = svc.set_description("Hof-Server für AgrarOpen: Handys und PCs im Heimnetz gleichen hier ab.");
    // nach einem Absturz des Dienstes selbst nach 10 s neu starten
    let _ = svc.update_failure_actions(ServiceFailureActions {
        reset_period: ServiceFailureResetPeriod::After(Duration::from_secs(3600)), reboot_msg: None, command: None,
        actions: Some(vec![ServiceAction { action_type: ServiceActionType::Restart, delay: Duration::from_secs(10) }; 3]) });
    firewall(true);
    if svc.query_status().map(|s| s.current_state != ServiceState::Running).unwrap_or(true) { svc.start::<&str>(&[]).map_err(|e| format!("Dienst starten: {e}"))?; }
    msg.push("Hof-Server läuft als Windows-Dienst".into());
    Ok(msg.join("; "))
}

pub fn remove() -> Result<String, String> {
    let sm = ServiceManager::local_computer(None::<&str>, ServiceManagerAccess::CONNECT).map_err(|e| e.to_string())?;
    if let Ok(svc) = sm.open_service(NAME, ServiceAccess::QUERY_STATUS | ServiceAccess::STOP | ServiceAccess::DELETE) {
        let _ = svc.stop();
        for _ in 0..30 { if svc.query_status().map(|s| s.current_state == ServiceState::Stopped).unwrap_or(true) { break; } std::thread::sleep(Duration::from_millis(500)); }
        svc.delete().map_err(|e| format!("Dienst entfernen: {e}"))?;
    }
    firewall(false);
    Ok(format!("Hof-Server entfernt – die Daten bleiben in {}", data_dir().display()))
}

pub fn write_cfg(port: u16, keep_awake: bool) -> Result<String, String> {
    if !(1024..=65534).contains(&port) { return Err("Der Port muss zwischen 1024 und 65534 liegen.".into()); }
    if let Some(d) = cfg_file().parent() { fs::create_dir_all(d).map_err(|e| e.to_string())?; }
    fs::write(cfg_file(), serde_json::to_vec_pretty(&Cfg { port, keep_awake }).unwrap()).map_err(|e| e.to_string())?;
    Ok("Einstellungen gespeichert".into())
}

/// Port und „PC wach halten“ ändern und den Dienst neu starten
pub fn configure(port: u16, keep_awake: bool) -> Result<String, String> {
    write_cfg(port, keep_awake)?;
    let sm = ServiceManager::local_computer(None::<&str>, ServiceManagerAccess::CONNECT).map_err(|e| e.to_string())?;
    let svc = sm.open_service(NAME, ServiceAccess::QUERY_STATUS | ServiceAccess::START | ServiceAccess::STOP).map_err(|e| format!("Dienst: {e}"))?;
    let _ = svc.stop();
    for _ in 0..40 { if svc.query_status().map(|s| s.current_state == ServiceState::Stopped).unwrap_or(true) { break; } std::thread::sleep(Duration::from_millis(500)); }
    svc.start::<&str>(&[]).map_err(|e| format!("Dienst starten: {e}"))?;
    Ok("Einstellungen gespeichert, Hof-Server neu gestartet".into())
}

// ---------------------------------------------------------------- Für das Programmfenster (ohne Administrator)

#[derive(serde::Serialize)]
pub struct Status { installed: bool, running: bool, port: u16, data: String, unsupported: bool, #[serde(rename = "keepAwake")] keep_awake: Option<bool> }

pub fn status() -> Status {
    let c = cfg();
    // ohne mitgelieferten Server (z. B. die Vorschau-Ausgabe) gibt es den Server-Teil nicht
    if !server_dir().join("server.mjs").exists() { return Status { installed: false, running: false, port: c.port, data: String::new(), unsupported: true, keep_awake: None }; }
    let st = ServiceManager::local_computer(None::<&str>, ServiceManagerAccess::CONNECT).ok()
        .and_then(|sm| sm.open_service(NAME, ServiceAccess::QUERY_STATUS).ok()).and_then(|s| s.query_status().ok());
    Status { installed: st.is_some() || test_mode(), running: st.map(|s| s.current_state == ServiceState::Running).unwrap_or(test_mode()), port: c.port, data: data_dir().display().to_string(), unsupported: false, keep_awake: Some(c.keep_awake) }
}

/// Installationsprogramm als Administrator starten (Windows fragt einmal nach), ohne auf sein Ende zu warten
pub fn run_installer(file: &Path, params: &str) -> Result<(), String> {
    use windows_sys::Win32::Foundation::GetLastError;
    use windows_sys::Win32::UI::Shell::{ShellExecuteExW, SHELLEXECUTEINFOW};
    let w = |s: &str| s.encode_utf16().chain(Some(0)).collect::<Vec<u16>>();
    let (verb, exe, args) = (w("runas"), w(&file.display().to_string()), w(params));
    let mut i: SHELLEXECUTEINFOW = unsafe { std::mem::zeroed() };
    i.cbSize = std::mem::size_of::<SHELLEXECUTEINFOW>() as u32;
    i.lpVerb = verb.as_ptr(); i.lpFile = exe.as_ptr(); i.lpParameters = args.as_ptr(); i.nShow = 0;
    if unsafe { ShellExecuteExW(&mut i) } != 0 { return Ok(()); }
    let e = unsafe { GetLastError() };
    Err(if e == 1223 { "Abgebrochen – die Windows-Rückfrage wurde mit Nein beantwortet.".into() } else { format!("Update nicht gestartet (Fehler {e})") })
}

/// Dieses Programm als Administrator mit `arg` starten (Windows fragt einmal nach) und auf das Ende warten
pub fn elevated(arg: &str) -> Result<String, String> {
    // Ergebnis kommt über eine Datei im eigenen Temp-Ordner zurück
    let out = &std::env::temp_dir().join(format!("agraropen-dienst-{}.txt", std::process::id()));
    use windows_sys::Win32::Foundation::{CloseHandle, GetLastError};
    use windows_sys::Win32::System::Threading::{GetExitCodeProcess, WaitForSingleObject, INFINITE};
    use windows_sys::Win32::UI::Shell::{ShellExecuteExW, SEE_MASK_NOCLOSEPROCESS, SHELLEXECUTEINFOW};
    let w = |s: &str| s.encode_utf16().chain(Some(0)).collect::<Vec<u16>>();
    let exe = w(&std::env::current_exe().map_err(|e| e.to_string())?.display().to_string());
    let (verb, params) = (w("runas"), w(&format!("{arg} \"{}\"", out.display())));
    let mut i: SHELLEXECUTEINFOW = unsafe { std::mem::zeroed() };
    i.cbSize = std::mem::size_of::<SHELLEXECUTEINFOW>() as u32; i.fMask = SEE_MASK_NOCLOSEPROCESS;
    i.lpVerb = verb.as_ptr(); i.lpFile = exe.as_ptr(); i.lpParameters = params.as_ptr(); i.nShow = 0;
    if unsafe { ShellExecuteExW(&mut i) } == 0 {
        let e = unsafe { GetLastError() };
        return Err(if e == 1223 { "Abgebrochen – die Windows-Rückfrage wurde mit Nein beantwortet.".into() } else { format!("Konnte nicht als Administrator starten (Fehler {e})") });
    }
    let mut code = 1u32;
    unsafe { WaitForSingleObject(i.hProcess, INFINITE); GetExitCodeProcess(i.hProcess, &mut code); CloseHandle(i.hProcess); }
    let msg = fs::read_to_string(out).unwrap_or_default(); let _ = fs::remove_file(out);
    if code == 0 { Ok(msg) } else { Err(if msg.is_empty() { format!("Fehler {code}") } else { msg }) }
}

/// Einstieg für --dienst-einrichten / --dienst-entfernen [Ergebnisdatei]: das Programmfenster liest das Ergebnis dort
pub fn admin(what: &str, out: Option<&str>) -> i32 {
    finish(if what == "einrichten" { setup() } else { remove() }, out)
}
/// Einstieg für --dienst-einstellen <port> <0|1> [Ergebnisdatei]
pub fn admin_configure(port: Option<&str>, keep: Option<&str>, out: Option<&str>) -> i32 {
    let r = port.and_then(|p| p.parse().ok()).ok_or_else(|| "Port fehlt".to_string()).and_then(|p| configure(p, keep != Some("0")));
    finish(r, out)
}
fn finish(r: Result<String, String>, out: Option<&str>) -> i32 {
    let (txt, code) = match r { Ok(m) => (m, 0), Err(e) => (e, 1) };
    match out { Some(o) => { let _ = fs::write(o, &txt); } None => println!("{txt}") }
    code
}
