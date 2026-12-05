//! Verbindung zum Hof-Server aus dem Desktop-Programm.
//!
//! Der Hof-Server hat ein selbst ausgestelltes Zertifikat. Die Web-Ansicht würde es ablehnen, darum laufen alle
//! Anfragen an den Hof-Server hier durch: vertraut wird genau den Servern, deren Fingerabdruck
//! (SHA-256 des öffentlichen Schlüssels, base64url – wie `pin` in server/main.ts und im QR-Code) gemerkt ist.
//! Gegenstück in der Handy-App: app/android/.../HofPin.java.

use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
use parking_lot::{Mutex, RwLock};
use rustls::client::danger::{HandshakeSignatureValid, ServerCertVerified, ServerCertVerifier};
use rustls::pki_types::{CertificateDer, ServerName, UnixTime};
use rustls::{DigitallySignedStruct, SignatureScheme};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::{HashMap, HashSet};
use std::path::PathBuf;
use std::sync::Arc;
use std::time::Duration;

/// Fingerabdruck eines Zertifikats (DER) wie am Hof-Server berechnet
pub fn pin_of(der: &[u8]) -> Option<String> {
    let (_, cert) = x509_parser::parse_x509_certificate(der).ok()?;
    Some(URL_SAFE_NO_PAD.encode(Sha256::digest(cert.tbs_certificate.subject_pki.raw)))
}

/// Vertraut nur gemerkten Fingerabdrücken; `seen` hält den zuletzt gesehenen fest (für „beim ersten Mal merken“)
#[derive(Debug)]
struct Pinned {
    pins: Arc<RwLock<HashSet<String>>>,
    seen: Option<Arc<Mutex<Option<String>>>>,
    provider: Arc<rustls::crypto::CryptoProvider>,
}

impl ServerCertVerifier for Pinned {
    fn verify_server_cert(&self, end: &CertificateDer<'_>, _: &[CertificateDer<'_>], _: &ServerName<'_>, _: &[u8], _: UnixTime)
        -> Result<ServerCertVerified, rustls::Error> {
        let pin = pin_of(end.as_ref()).ok_or_else(|| rustls::Error::General("Zertifikat nicht lesbar".into()))?;
        if let Some(seen) = &self.seen { *seen.lock() = Some(pin); return Ok(ServerCertVerified::assertion()); }
        if self.pins.read().contains(&pin) { Ok(ServerCertVerified::assertion()) }
        else { Err(rustls::Error::General("Unbekannter Hof-Server (Fingerabdruck nicht gemerkt)".into())) }
    }
    fn verify_tls12_signature(&self, m: &[u8], c: &CertificateDer<'_>, d: &DigitallySignedStruct) -> Result<HandshakeSignatureValid, rustls::Error> {
        rustls::crypto::verify_tls12_signature(m, c, d, &self.provider.signature_verification_algorithms)
    }
    fn verify_tls13_signature(&self, m: &[u8], c: &CertificateDer<'_>, d: &DigitallySignedStruct) -> Result<HandshakeSignatureValid, rustls::Error> {
        rustls::crypto::verify_tls13_signature(m, c, d, &self.provider.signature_verification_algorithms)
    }
    fn supported_verify_schemes(&self) -> Vec<SignatureScheme> { self.provider.signature_verification_algorithms.supported_schemes() }
}

pub struct Hof {
    pins: Arc<RwLock<HashSet<String>>>,
    file: PathBuf,
    client: reqwest::Client,
}

fn client(pins: Arc<RwLock<HashSet<String>>>, seen: Option<Arc<Mutex<Option<String>>>>) -> Result<reqwest::Client, String> {
    let provider = Arc::new(rustls::crypto::ring::default_provider());
    let cfg = rustls::ClientConfig::builder_with_provider(provider.clone())
        .with_safe_default_protocol_versions().map_err(|e| e.to_string())?
        .dangerous().with_custom_certificate_verifier(Arc::new(Pinned { pins, seen, provider }))
        .with_no_client_auth();
    reqwest::Client::builder().use_preconfigured_tls(cfg).connect_timeout(Duration::from_secs(6)).build().map_err(|e| e.to_string())
}

impl Hof {
    /// Gemerkte Fingerabdrücke aus `pins.json` im Datenordner des Programms
    pub fn load(dir: PathBuf) -> Self {
        let file = dir.join("pins.json");
        let set: HashSet<String> = std::fs::read(&file).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default();
        let pins = Arc::new(RwLock::new(set));
        let client = client(pins.clone(), None).expect("TLS");
        Hof { pins, file, client }
    }
    pub fn trust(&self, pin: &str) -> Result<(), String> {
        if pin.len() != 43 || !pin.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_') { return Err("Ungültiger Fingerabdruck".into()); }
        let mut p = self.pins.write();
        if p.insert(pin.to_string()) {
            if let Some(d) = self.file.parent() { let _ = std::fs::create_dir_all(d); }
            std::fs::write(&self.file, serde_json::to_vec(&*p).unwrap()).map_err(|e| e.to_string())?;
        }
        Ok(())
    }
}

#[derive(Deserialize)]
pub struct Req { url: String, method: Option<String>, headers: Option<HashMap<String, String>>, body: Option<String>, timeout_ms: Option<u64> }
#[derive(Serialize)]
pub struct Res { status: u16, body: String }

fn net_err(e: reqwest::Error) -> String {
    // Ursache mitgeben (z. B. unbekannter Fingerabdruck), sonst nur „error sending request“
    let mut s = e.to_string(); let mut src = std::error::Error::source(&e);
    while let Some(x) = src { s = format!("{s}: {x}"); src = x.source(); }
    s
}

#[tauri::command]
pub async fn hof_http(state: tauri::State<'_, Hof>, req: Req) -> Result<Res, String> {
    let m = reqwest::Method::from_bytes(req.method.as_deref().unwrap_or("GET").as_bytes()).map_err(|e| e.to_string())?;
    let mut r = state.client.request(m, &req.url).timeout(Duration::from_millis(req.timeout_ms.unwrap_or(60_000)));
    for (k, v) in req.headers.unwrap_or_default() { r = r.header(k, v); }
    if let Some(b) = req.body { r = r.body(b); }
    let res = r.send().await.map_err(net_err)?;
    let status = res.status().as_u16();
    Ok(Res { status, body: res.text().await.map_err(net_err)? })
}

#[tauri::command]
pub fn hof_trust(state: tauri::State<'_, Hof>, pin: String) -> Result<(), String> { state.trust(&pin) }

/// Abgetippte Adresse: Fingerabdruck beim ersten Verbinden lesen (wie bei SSH); gemerkt wird er erst mit hof_trust
#[tauri::command]
pub async fn hof_probe(state: tauri::State<'_, Hof>, url: String) -> Result<String, String> {
    let seen = Arc::new(Mutex::new(None));
    let c = client(state.pins.clone(), Some(seen.clone()))?;
    let u = format!("{}/api/info", url.trim_end_matches('/'));
    let r = c.get(&u).timeout(Duration::from_secs(8)).send().await.map_err(net_err)?;
    let j: serde_json::Value = serde_json::from_str(&r.text().await.map_err(net_err)?).map_err(|_| "Unter dieser Adresse läuft kein AgrarOpen Hof-Server.".to_string())?;
    if j.get("app").and_then(|v| v.as_str()) != Some("AgrarOpen") { return Err("Unter dieser Adresse läuft kein AgrarOpen Hof-Server.".into()); }
    let pin = seen.lock().clone().ok_or("Kein Zertifikat (http?)")?;
    Ok(pin)
}

#[derive(Serialize, Clone)]
pub struct Found { ip: String, port: u16, name: String, id: String, pin: String, release: String }

#[cfg(test)]
mod tests {
    /// Echte Suche im eigenen Netz: cargo test suche -- --ignored --nocapture
    #[test]
    #[ignore]
    fn suche() {
        let r = tauri::async_runtime::block_on(super::hof_discover(Some(1500), None, None)).unwrap();
        for f in &r { println!("gefunden: {}:{} {} ({})", f.ip, f.port, f.name, f.release); }
    }
    #[test]
    fn rang() { assert!(super::rank("192.168.1.20") > super::rank("192.168.56.1")); assert!(super::rank("10.0.0.2") > super::rank("172.20.0.1")); }
}

/// Wie gut eine Adresse ist: Heimnetz vor VirtualBox (192.168.56.x) und WSL/Docker (172.16–31.x)
fn rank(ip: &str) -> u8 {
    if ip.starts_with("192.168.56.") { 1 }
    else if ip.split('.').nth(1).and_then(|b| b.parse::<u8>().ok()).map(|b| ip.starts_with("172.") && (16..32).contains(&b)).unwrap_or(false) { 2 }
    else { 3 }
}

/// Hof-Server im Heimnetz suchen: UDP-Rundruf wie die Handy-App (server/discover.ts), Antwort ohne Hof-Code
#[tauri::command]
pub async fn hof_discover(ms: Option<u64>, port: Option<u16>, hosts: Option<Vec<String>>) -> Result<Vec<Found>, String> {
    let sock = tokio::net::UdpSocket::bind("0.0.0.0:0").await.map_err(|e| e.to_string())?;
    sock.set_broadcast(true).map_err(|e| e.to_string())?;
    let mut ask = b"AGRAROPEN-SUCHE 1".to_vec(); ask.resize(512, b' ');
    let port = port.unwrap_or(8443);
    // 255.255.255.255 schickt Windows nur über eine Netzwerkkarte hinaus (oft ausgerechnet VirtualBox oder WSL) –
    // darum zusätzlich in jedes eigene Netz (z. B. 192.168.1.255)
    let targets = hosts.unwrap_or_else(|| {
        let mut t = vec!["255.255.255.255".to_string()];
        for i in if_addrs::get_if_addrs().unwrap_or_default() {
            if let if_addrs::IfAddr::V4(v) = i.addr { if let Some(b) = v.broadcast.filter(|_| !v.ip.is_loopback()) { t.push(b.to_string()); } }
        }
        t
    });
    for h in &targets { let _ = sock.send_to(&ask, (h.as_str(), port)).await; }
    let mut out: Vec<Found> = vec![];
    let end = tokio::time::Instant::now() + Duration::from_millis(ms.unwrap_or(1500));
    let mut buf = [0u8; 2048];
    while let Ok(Ok((n, from))) = tokio::time::timeout_at(end, sock.recv_from(&mut buf)).await {
        let Ok(j) = serde_json::from_slice::<serde_json::Value>(&buf[..n]) else { continue };
        if j.get("app").and_then(|v| v.as_str()) != Some("AgrarOpen") { continue; }
        let s = |k: &str| j.get(k).and_then(|v| v.as_str()).unwrap_or("").to_string();
        let f = Found { ip: from.ip().to_string(), port: j.get("port").and_then(|v| v.as_u64()).unwrap_or(8443) as u16, name: s("name"), id: s("id"), pin: s("pin"), release: s("release") };
        // derselbe Server antwortet oft über mehrere Netze: die Adresse im echten Heimnetz behalten
        match out.iter().position(|x| x.id == f.id) {
            Some(i) if rank(&f.ip) > rank(&out[i].ip) => out[i] = f,
            Some(_) => {}
            None => out.push(f),
        }
    }
    Ok(out)
}
