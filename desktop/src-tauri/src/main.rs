// Kein Konsolenfenster unter Windows (Release)
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    // Hof-Server-Teil (Windows-Dienst) – siehe dienst.rs
    #[cfg(windows)]
    {
        let a: Vec<String> = std::env::args().collect();
        match a.get(1).map(String::as_str) {
            Some("--dienst") => return agraropen_lib::dienst::run_service(),
            Some("--dienst-konsole") => return agraropen_lib::dienst::run_console(),
            Some("--dienst-einrichten") => std::process::exit(agraropen_lib::dienst::admin("einrichten", a.get(2).map(String::as_str))),
            Some("--dienst-entfernen") => std::process::exit(agraropen_lib::dienst::admin("entfernen", a.get(2).map(String::as_str))),
            Some("--dienst-einstellen") => std::process::exit(agraropen_lib::dienst::admin_configure(a.get(2).map(String::as_str), a.get(3).map(String::as_str), a.get(4).map(String::as_str))),
            _ => {}
        }
    }
    agraropen_lib::run()
}
