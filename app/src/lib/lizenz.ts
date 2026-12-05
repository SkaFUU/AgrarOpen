// Lizenz an einer Stelle, auch für tools/release.mjs (Zeile im Release-Text). AgrarOpen ist freie Software:
// GNU AGPL-3.0 mit Zusatzbedingungen nach § 7 (A1 Namensnennung, A2 geänderte Versionen, A3 Name und Logo), Text in LICENSE.
export const RECHTEINHABER = 'Michael Thallmayer (MT-Automation)';
export const COPYRIGHT = `Copyright (C) 2026 ${RECHTEINHABER}`;
/** SPDX-Kennung, steht so in allen Manifesten (package.json, Cargo.toml, tauri.conf.json) */
export const LIZENZ_SPDX = 'AGPL-3.0-only';
/** Namensnennung nach § 7 b (LICENSE, Zusatz A1): muss im Info-Bereich der App stehen, auch in geänderten Versionen */
export const NAMENSNENNUNG = `AgrarOpen – © 2026 ${RECHTEINHABER}`;
/** Zeile im Text jedes GitHub-Release */
export const RELEASE_LIZENZ_ZEILE = 'Lizenz: GNU AGPL-3.0 mit Zusatzbedingungen nach § 7 (siehe LICENSE). Fremdlizenzen: THIRD-PARTY-NOTICES.';
/** Feste Adressen (A19): Die App verlinkt nur auf mt-automation.at, dort leiten die Seiten auf den jeweils aktuellen Ort weiter
 *  (heute GitHub Pages von AgrarOpen, Quelle docs/seiten). So bricht kein Link in installierten Apps, wenn die Seiten
 *  umziehen (Umbenennen des Repos). Alle Adressen stehen nur hier; Seitenliste für mt-automation.at: docs/team/bericht-A19.md. */
export const SEITEN = 'https://www.mt-automation.at/agraropen/';
export const NUTZUNGSBEDINGUNGEN_URL = SEITEN + 'nutzungsbedingungen', DATENSCHUTZ_URL = SEITEN + 'datenschutz';
/** Lizenzbedingungen online (der Text liegt auch der App bei, LIZENZ_DATEI) */
export const LIZENZ_URL = SEITEN + 'lizenz';
/** Online-Anleitung (A15, Quelle docs/anleitung). kapitel z. B. 'heute.html#die-doku-ampel' – die Weiterleitung auf
 *  mt-automation.at nimmt den Rest der Adresse mit (…/agraropen/anleitung/heute.html → …/anleitung/heute.html) */
export const ANLEITUNG_URL = SEITEN + 'anleitung/';
export const anleitung = (kapitel = '') => ANLEITUNG_URL + kapitel;
/** Dateien, die jeder App beiliegen (app/vite.config.ts) */
export const LIZENZ_DATEI = 'LICENSE.txt', HINWEISE_DATEI = 'THIRD-PARTY-NOTICES.txt';
