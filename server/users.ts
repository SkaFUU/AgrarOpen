// Geräte und Rechte am Hof-Server.
// Jedes Gerät bekommt beim Verbinden einen eigenen Schlüssel (Token) und eine Rolle:
//   chef      Betriebsführer – darf alles, verwaltet Geräte und Einladungen
//   mitarbeit Mitarbeiter    – sieht alles, trägt Arbeiten ein (mit Fotos), ändert/löscht nur eigene Arbeiten; nichts unter Einrichten
//   ansehen   Nur ansehen    – sieht alles, schickt nichts
// Das erste Gerät an einem neuen Hof-Server richtet den Hof ein (Betriebsführer, setup). Jedes weitere kommt nur mit Zustimmung
// eines Betriebsführers: Einladung (QR-Code oder Code, Rolle vorab, einmal und 15 Minuten gültig) oder „Zugang anfragen“.
// Der Hof-Code (Betriebsführer) ist nur noch der Notweg, lokal am Server (Konsole, Windows-Symbol).
// Geprüft wird HIER am Server – die App blendet nur aus, was nicht erlaubt ist.
import crypto from 'node:crypto';
import { readRow, pkOf, BELEG_PDF_MAX, NUR_CHEF, NUR_SERVER, NUR_SERVER_SETTING, SYNC, type Q, type Row } from '../app/src/lib/sync/core.ts';

export type Role = 'chef' | 'mitarbeit' | 'ansehen';
export const ROLES: Role[] = ['chef', 'mitarbeit', 'ansehen'];
export type Device = { id: string; name: string; role: Role; created: string; seen: string | null; revoked: number };

const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
/** Code wie der Hof-Code: XXXX-XXXX */
export const newCode = () => [...crypto.randomBytes(8)].map((x, i) => (i === 4 ? '-' : '') + A[x % A.length]).join('');
const hash = (s: string) => crypto.createHash('sha256').update(s).digest('hex');
const same = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && crypto.timingSafeEqual(x, y); };
const nowIso = () => new Date().toISOString();
/** Einladung (QR-Code oder Code): gilt einmal und 15 Minuten (wie Unforget; bis 0.1.22 waren es 7 Tage – solche behalten ihr Ablaufdatum) */
export const INVITE_MINUTES = 15;

export function initUsers(q: Q) {
  q(`CREATE TABLE IF NOT EXISTS srv_device (id TEXT PRIMARY KEY, token TEXT NOT NULL UNIQUE, name TEXT NOT NULL, role TEXT NOT NULL,
       created TEXT NOT NULL, seen TEXT, revoked INTEGER NOT NULL DEFAULT 0)`);
  q(`CREATE TABLE IF NOT EXISTS srv_invite (code TEXT PRIMARY KEY, name TEXT NOT NULL, role TEXT NOT NULL, created TEXT NOT NULL,
       expires TEXT NOT NULL, used TEXT)`);
  // Zugang anfragen (nur am Server, wird nicht abgeglichen): status wait → ok (bestätigt, role/replace gesetzt) bzw. denied
  q(`CREATE TABLE IF NOT EXISTS srv_request (id TEXT PRIMARY KEY, secret TEXT NOT NULL, name TEXT NOT NULL, ip TEXT, created TEXT NOT NULL,
       expires TEXT NOT NULL, checknum TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'wait', role TEXT, repl TEXT)`);
}

const cleanName = (s: unknown, fallback: string) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, 40) || fallback;

/**
 * Gerät anmelden: mit dem Hof-Code als Betriebsführer, mit einer Einladung in deren Rolle.
 * Gibt den Schlüssel nur dieses eine Mal heraus (am Server liegt nur sein Hash).
 */
export function join(q: Q, hofCode: string, code: string, name: unknown) {
  const c = String(code ?? '').trim().toUpperCase();
  let role: Role | null = null, label = '';
  if (same(c, hofCode)) { role = 'chef'; label = cleanName(name, 'Betriebsführer'); }
  else {
    const inv = q('SELECT * FROM srv_invite WHERE code = ? AND used IS NULL AND expires > ?', [c, nowIso()])[0];
    if (inv) {
      role = inv.role as Role; label = cleanName(inv.name, 'Mitarbeiter');
      q('UPDATE srv_invite SET used = ? WHERE code = ?', [nowIso(), c]);
    }
  }
  if (!role) return null;
  const token = crypto.randomBytes(32).toString('base64url'), id = 'u' + crypto.randomBytes(6).toString('hex');
  q('INSERT INTO srv_device (id, token, name, role, created, seen) VALUES (?, ?, ?, ?, ?, ?)', [id, hash(token), label, role, nowIso(), nowIso()]);
  return { token, me:{ id, name:label, role } };
}

/**
 * Bedingung „wirklich leerer Hof-Server“ (SQL): kein Gerät (auch kein gesperrtes), keine Zeile in irgendeiner Hof-Tabelle
 * (auch keine gelöschte – die bleiben als Zeile stehen) und nichts im Änderungsprotokoll.
 * Ein Server, an dem nur Apps bis 0.1.6 Daten haben, hat keine Geräte-Einträge – mit Daten bleibt er beim Notweg (Hof-Code).
 * Ein frischer Server füllt keine Hof-Tabelle von selbst (Migrationen ohne Startdaten).
 */
function leer(q: Q) {
  const da = new Set(q("SELECT name FROM sqlite_master WHERE type = 'table'").map(r => String(r.name)));
  return ['srv_device', 'srv_log', ...Object.keys(SYNC)].filter(t => da.has(t))
    .map(t => `NOT EXISTS (SELECT 1 FROM "${t}")`).join(' AND ');
}

/** Noch kein einziges Gerät und keine Hof-Daten? Nur dann gibt es die Ersteinrichtung. */
export const unberuehrt = (q: Q) => q(`SELECT 1 AS ok WHERE ${leer(q)}`).length === 1;

/**
 * Ersteinrichtung ohne Konsole: Das erste Gerät an einem neuen Hof-Server wird Betriebsführer – nur solange der Server
 * wirklich leer ist (kein Gerät, keine Hof-Daten).
 * Prüfen und Anlegen in EINER Anweisung (INSERT … WHERE NOT EXISTS): von zwei gleichzeitigen Aufrufen gewinnt genau einer,
 * auch über zwei Verbindungen zur selben Datei. Sonst null (der Hof ist schon eingerichtet). Schlüssel nur dieses eine Mal.
 */
export function setup(q: Q, name: unknown) {
  const token = crypto.randomBytes(32).toString('base64url'), id = 'u' + crypto.randomBytes(6).toString('hex');
  const label = cleanName(name, 'Betriebsführer'), t = nowIso();
  q(`INSERT INTO srv_device (id, token, name, role, created, seen) SELECT ?, ?, ?, 'chef', ?, ?
     WHERE ${leer(q)}`, [id, hash(token), label, t, t]);
  const ok = q('SELECT id FROM srv_device WHERE id = ?', [id]).length === 1;
  return ok ? { token, me:{ id, name:label, role:'chef' as Role } } : null;
}

/**
 * O6: Der Hof-Server weist sich gegenüber einem Gerät aus, ohne dass das Gerät seinen Schlüssel schickt (Browser: kein
 * Fingerabdruck). Antwort = HMAC-SHA256 mit dem gespeicherten Hash des Schlüssels; nur der echte Hof-Server kennt ihn,
 * das Gerät rechnet ihn aus dem eigenen Schlüssel nach (app/src/lib/sync/beweis.ts). null = Gerät unbekannt/gesperrt.
 * Die Adresse, die das Gerät anspricht (Host[:Port]), steckt mit im HMAC, und der Server antwortet nur für eigene Adressen
 * (adresseGehoertMir): Ein fremder Server im Heimnetz kann die Prüfung so nicht an den echten weiterreichen.
 * Grenze: Wer DNS/ARP fälscht und so die echte Adresse übernimmt, ist im Browser (kein Fingerabdruck) nicht erkennbar.
 */
export const BEWEIS = 'agraropen-beweis-1';
export function beweis(q: Q, id: string, nonce: string, adresse: string): string | null {
  if (!id || !/^[0-9a-f]{32,128}$/.test(nonce) || !adresse) return null;
  const d = q('SELECT token FROM srv_device WHERE id = ? AND revoked = 0', [id])[0];
  if (!d) return null;
  return crypto.createHmac('sha256', String(d.token)).update(`${BEWEIS}|${id}|${nonce}|${adresse}`).digest('hex');
}
/** Feste Endungen des Heimnetzes für den Rechnernamen – nichts Offenes (sonst ginge z. B. pc.1.2.3.4.nip.io auf einen fremden Rechner) */
// (nicht .box / fritz.box: .box ist eine öffentlich registrierbare Endung – solche Namen in AGRAROPEN_NAMES eintragen)
export const LOKALE_ENDUNGEN = ['local', 'lan', 'home', 'home.arpa', 'localdomain', 'internal'];
/** Gehört die angesprochene Adresse (Host[:Port], wie URL.host) zu diesem Rechner? Nur genaue Treffer: eigene = IPs und
 *  AGRAROPEN_NAMES, dazu localhost und der Rechnername (allein oder mit einer Endung aus LOKALE_ENDUNGEN) */
export function adresseGehoertMir(adresse: string, eigene: string[], rechner: string): boolean {
  let h: string;
  try { const u = new URL('https://' + adresse); if (u.host !== adresse.toLowerCase() || u.pathname !== '/') return false; h = u.hostname; }
  catch { return false; }
  h = h.replace(/^\[(.*)\]$/, '$1');   // IPv6 ohne Klammern
  const r = rechner.toLowerCase();
  return ['localhost', '127.0.0.1', '::1'].includes(h) || eigene.some(e => e.toLowerCase().replace(/^\[(.*)\]$/, '$1') === h)
    || (!!r && (h === r || LOKALE_ENDUNGEN.some(e => h === `${r}.${e}`)));
}

/** Gerät zum Schlüssel (gesperrte zählen nicht) */
export function deviceOf(q: Q, token: string): Device | null {
  if (!token) return null;
  const d = q('SELECT * FROM srv_device WHERE token = ? AND revoked = 0', [hash(token)])[0] as Device | undefined;
  if (!d) return null;
  if (!d.seen || Date.now() - Date.parse(d.seen) > 60_000) q('UPDATE srv_device SET seen = ? WHERE id = ?', [nowIso(), d.id]);
  return d;
}

/**
 * Warum ein Schlüssel nicht (mehr) gilt – für die Meldung am Gerät:
 * gesperrt (Betriebsführer kann freigeben) oder unbekannt (Eintrag entfernt oder durch ein neues Gerät ersetzt).
 * Ältere Apps zeigen den Text „Gerät unbekannt“ so an, wie er kommt.
 */
export function refusal(q: Q, token: string): 'Gerät gesperrt' | 'Gerät unbekannt' {
  return token && q('SELECT id FROM srv_device WHERE token = ? AND revoked = 1', [hash(token)]).length ? 'Gerät gesperrt' : 'Gerät unbekannt';
}

/** Für die Geräte-Liste des Betriebsführers */
export function listDevices(q: Q) {
  return {
    devices:q('SELECT id, name, role, created, seen, revoked FROM srv_device ORDER BY revoked, created'),
    invites:q('SELECT code, name, role, created, expires FROM srv_invite WHERE used IS NULL AND expires > ? ORDER BY created', [nowIso()]),
  };
}
export function invite(q: Q, name: unknown, role: unknown) {
  const r = ROLES.includes(role as Role) ? role as Role : 'mitarbeit';
  const code = newCode(), expires = new Date(Date.now() + INVITE_MINUTES * 60_000).toISOString();
  q('INSERT INTO srv_invite (code, name, role, created, expires) VALUES (?, ?, ?, ?, ?)', [code, cleanName(name, 'Mitarbeiter'), r, nowIso(), expires]);
  return { code, expires, role:r };
}
export const dropInvite = (q: Q, code: unknown) => { q('DELETE FROM srv_invite WHERE code = ?', [String(code ?? '')]); };

/** Rolle/Name ändern oder sperren. Den letzten Betriebsführer kann man nicht herabstufen oder sperren. */
export function setDevice(q: Q, me: Device, id: unknown, p: { role?: unknown; name?: unknown; revoked?: unknown }) {
  const d = q('SELECT * FROM srv_device WHERE id = ?', [String(id ?? '')])[0] as Device | undefined;
  if (!d) throw new Error('Gerät nicht gefunden.');
  const role = p.role === undefined ? d.role : ROLES.includes(p.role as Role) ? p.role as Role : d.role;
  const revoked = p.revoked === undefined ? d.revoked : p.revoked ? 1 : 0;
  if (d.role === 'chef' && (role !== 'chef' || revoked) && !d.revoked) {
    const chefs = Number(q("SELECT count(*) AS n FROM srv_device WHERE role = 'chef' AND revoked = 0")[0].n);
    if (chefs <= 1) throw new Error('Es muss mindestens ein Betriebsführer-Gerät bleiben.');
  }
  if (d.id === me.id && revoked) throw new Error('Das eigene Gerät kann man nicht sperren.');
  q('UPDATE srv_device SET role = ?, name = ?, revoked = ? WHERE id = ?', [role, cleanName(p.name ?? d.name, d.name), revoked, d.id]);
}

/** Bleibt mindestens ein aktives Betriebsführer-Gerät, wenn `id` nicht mehr Betriebsführer ist? */
function chefBleibt(q: Q, id: string) {
  return Number(q("SELECT count(*) AS n FROM srv_device WHERE role = 'chef' AND revoked = 0 AND id <> ?", [id])[0].n) > 0;
}
/**
 * Gesperrtes Gerät entfernen (Eintrag löschen) – zweiter Schritt nach dem Sperren. Aktive Geräte und das eigene nicht.
 * Arbeiten behalten entered_by (Name) und entered_dev: „eingetragen von“ zeigt weiter den Namen; ändern darf sie danach nur
 * noch der Betriebsführer (kein Gerät hat mehr diese ID – außer es wird bei einer Anfrage nicht ersetzt, dann neue ID).
 */
export function removeDevice(q: Q, me: Device, id: unknown) {
  const d = q('SELECT * FROM srv_device WHERE id = ?', [String(id ?? '')])[0] as Device | undefined;
  if (!d) throw new Error('Gerät nicht gefunden.');
  if (d.id === me.id) throw new Error('Das eigene Gerät kann man nicht entfernen.');
  if (!d.revoked) throw new Error('Nur gesperrte Geräte lassen sich entfernen – zuerst sperren.');
  q('DELETE FROM srv_device WHERE id = ?', [d.id]);
}

// --- Zugang anfragen: neues Gerät fragt an, ein Betriebsführer bestätigt (Prüfzahl auf beiden Seiten gleich) ---
export const REQUEST_MIN = 10, REQUEST_MAX = 5;
export type RequestStatus = { status: 'wait' } | { status: 'denied' } | { status: 'expired' } | { status: 'ok'; token: string; me: { id: string; name: string; role: Role } };
/** Abgelaufene Anfragen löschen (abgelehnte bleiben bis zum Ablauf, damit das Gerät „abgelehnt“ erfährt) */
const aufraeumen = (q: Q) => q('DELETE FROM srv_request WHERE expires <= ?', [nowIso()]);

/**
 * Neue Anfrage (ohne Anmeldung). Antwort: id, secret (zum Abholen, am Server nur der Hash) und check (Prüfzahl, 3 Ziffern).
 * Höchstens REQUEST_MAX offene Anfragen – die älteste fällt raus.
 */
export function request(q: Q, name: unknown, ip: string | null) {
  aufraeumen(q);
  const offen = q("SELECT id FROM srv_request WHERE status = 'wait' ORDER BY created, rowid");
  for (const r of offen.slice(0, Math.max(0, offen.length - REQUEST_MAX + 1))) q('DELETE FROM srv_request WHERE id = ?', [r.id]);
  const id = 'r' + crypto.randomBytes(8).toString('hex'), secret = crypto.randomBytes(24).toString('base64url');
  const check = String(crypto.randomInt(0, 1000)).padStart(3, '0');
  q('INSERT INTO srv_request (id, secret, name, ip, created, expires, checknum) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [id, hash(secret), cleanName(name, 'Neues Gerät'), ip ? String(ip).slice(0, 64) : null, nowIso(), new Date(Date.now() + REQUEST_MIN * 60_000).toISOString(), check]);
  return { id, secret, check };
}

/** Anfrage zurückziehen („Abbrechen“ am anfragenden Gerät): nur mit dem eigenen secret und nur, solange sie noch offen ist */
export function requestCancel(q: Q, id: unknown, secret: unknown): boolean {
  const r = q('SELECT * FROM srv_request WHERE id = ?', [String(id ?? '')])[0];
  if (!r || !same(hash(String(secret ?? '')), String(r.secret)) || r.status !== 'wait') return false;
  q('DELETE FROM srv_request WHERE id = ?', [r.id]);
  return true;
}

/**
 * Stand einer Anfrage für das anfragende Gerät. Bestätigt: Gerät anlegen bzw. das ersetzte Gerät übernehmen und den Schlüssel
 * GENAU EINMAL herausgeben – danach ist die Anfrage gelöscht. Falsches secret: null (wie unbekannt).
 */
export function requestStatus(q: Q, id: unknown, secret: unknown): RequestStatus | null {
  const r = q('SELECT * FROM srv_request WHERE id = ?', [String(id ?? '')])[0];
  if (!r || !same(hash(String(secret ?? '')), String(r.secret))) return null;
  if (String(r.expires) <= nowIso()) { q('DELETE FROM srv_request WHERE id = ?', [r.id]); return { status:'expired' }; }
  if (r.status === 'denied') return { status:'denied' };
  if (r.status !== 'ok') return { status:'wait' };
  const role = r.role as Role, token = crypto.randomBytes(32).toString('base64url');
  const alt = r.repl ? q('SELECT * FROM srv_device WHERE id = ?', [r.repl])[0] as Device | undefined : undefined;
  q('DELETE FROM srv_request WHERE id = ?', [r.id]);
  if (alt) {
    // ersetzt: gleiche ID (Rechte an den eigenen Arbeiten bleiben), neuer Schlüssel, entsperrt
    q('UPDATE srv_device SET token = ?, role = ?, name = ?, revoked = 0, seen = ? WHERE id = ?', [hash(token), role, cleanName(r.name, alt.name), nowIso(), alt.id]);
    return { status:'ok', token, me:{ id:alt.id, name:cleanName(r.name, alt.name), role } };
  }
  const devId = 'u' + crypto.randomBytes(6).toString('hex');
  q('INSERT INTO srv_device (id, token, name, role, created, seen) VALUES (?, ?, ?, ?, ?, ?)', [devId, hash(token), r.name, role, nowIso(), nowIso()]);
  return { status:'ok', token, me:{ id:devId, name:String(r.name), role } };
}

/** Offene Anfragen für die Geräte-Liste des Betriebsführers */
export function listRequests(q: Q) {
  aufraeumen(q);
  return q("SELECT id, name, ip, created, expires, checknum AS \"check\" FROM srv_request WHERE status = 'wait' ORDER BY created");
}
export const countRequests = (q: Q) => Number(q("SELECT count(*) AS n FROM srv_request WHERE status = 'wait' AND expires > ?", [nowIso()])[0].n);

/**
 * Anfrage zulassen (nur Betriebsführer – prüft main.ts): Rolle wählen; replace = ID eines bestehenden Geräts, das ersetzt wird
 * (bekommt beim Abholen den neuen Schlüssel, wird entsperrt; Name bleibt, außer `name` ist angegeben).
 */
export function approveRequest(q: Q, id: unknown, p: { role?: unknown; replace?: unknown; name?: unknown }) {
  aufraeumen(q);
  const r = q("SELECT * FROM srv_request WHERE id = ? AND status = 'wait'", [String(id ?? '')])[0];
  if (!r) throw new Error('Anfrage nicht gefunden oder abgelaufen.');
  const role = ROLES.includes(p.role as Role) ? p.role as Role : 'mitarbeit';
  let replace: string | null = null, name = cleanName(p.name, String(r.name));
  if (p.replace) {
    const d = q('SELECT * FROM srv_device WHERE id = ?', [String(p.replace)])[0] as Device | undefined;
    if (!d) throw new Error('Das zu ersetzende Gerät gibt es nicht.');
    if (d.role === 'chef' && role !== 'chef' && !d.revoked && !chefBleibt(q, d.id)) throw new Error('Es muss mindestens ein Betriebsführer-Gerät bleiben.');
    replace = d.id; name = cleanName(p.name, d.name);
  }
  q("UPDATE srv_request SET status = 'ok', role = ?, repl = ?, name = ? WHERE id = ?", [role, replace, name, r.id]);
}
export const denyRequest = (q: Q, id: unknown) => { q("UPDATE srv_request SET status = 'denied' WHERE id = ? AND status = 'wait'", [String(id ?? '')]); };

/**
 * /api/devices: Aktionen des Betriebsführers (invite, drop, set, approve, deny, remove). Andere Rollen: 403.
 * Rückgabe: null = erledigt (main.ts schickt dann die Liste), sonst Fehler mit HTTP-Status; invite gibt die Einladung zurück.
 */
export function devicesAction(q: Q, me: Device, b: Record<string, any>): { status: number; body: unknown } | null {
  if (me.role !== 'chef') return { status:403, body:{ error:'Nur der Betriebsführer verwaltet Geräte.' } };
  try {
    if (b.action === 'invite') return { status:200, body:invite(q, b.name, b.role) };
    if (b.action === 'drop') dropInvite(q, b.code);
    if (b.action === 'set') setDevice(q, me, b.id, { role:b.role, name:b.name, revoked:b.revoked });
    if (b.action === 'approve') approveRequest(q, b.id, { role:b.role, replace:b.replace, name:b.name });
    if (b.action === 'deny') denyRequest(q, b.id);
    if (b.action === 'remove') removeDevice(q, me, b.id);
  } catch (e: any) { return { status:400, body:{ error:String(e?.message ?? e) } }; }
  return null;
}

// --- Was darf eine Rolle schicken? ---
/** Anhang plausibel: bekannte Art, bekannter Eintrag-Typ, PDF nicht zu groß (Bilder verkleinert die App selbst) */
function belegOk(row: Row) {
  if (!['zukauf', 'wd_abgabe', 'measure'].includes(String(row.tbl))) return false;
  if (!['image/jpeg', 'application/pdf'].includes(String(row.mime))) return false;
  const n = row.data instanceof Uint8Array ? row.data.length : 0;
  return n <= (row.mime === 'application/pdf' ? BELEG_PDF_MAX : 4 * 1024 * 1024);
}

/** Bei Mitarbeitern: an diesen Tabellen nur diese Spalten (Folgen einer eingetragenen Arbeit) */
const SIDE: Record<string, string[]> = {
  field:['cur_crop'],      // Saat/Ernte setzt die aktuelle Kultur
  product:['stock'],       // Lager wird abgebucht
};

/** offene Schläge eines Auftrags am Server: plan.fields minus Schläge nicht gelöschter Arbeiten mit plan_id (wie core/feldmodus.ts auftragStand) */
function planOffen(q: Q, plan: Row): string[] {
  let alle: string[] = [];
  try { alle = JSON.parse(String(plan.fields ?? '[]')); } catch { /* kaputt: als offen werten */ return ['?']; }
  const fertig = new Set(q('SELECT DISTINCT mf.field_id AS f FROM measure m JOIN measure_field mf ON mf.measure_id = m.id WHERE m.plan_id = ? AND m.deleted = 0',
    [plan.id]).map(r => String(r.f)));
  return alle.filter(f => !fertig.has(f));
}

/**
 * Prüft eine geschickte Zeile. Rückgabe: die Zeile, die übernommen werden darf (evtl. auf erlaubte Spalten gekürzt
 * und mit „eingetragen von“ versehen), oder null = abgelehnt.
 */
export function allowRow(q: Q, me: Device, tbl: string, row: Row): Row | null {
  const stamp = (r: Row) => tbl === 'measure' && !r.entered_dev ? { ...r, entered_by:me.name, entered_dev:me.id } : r;
  if (tbl === 'beleg_datei' && !belegOk(row)) return null;
  // Satellit: schreibt nur der Hof-Server selbst (Auswertungen und Stand des Abrufs) – von keinem Gerät annehmen
  if (NUR_SERVER.includes(tbl) || (tbl === 'setting' && NUR_SERVER_SETTING.includes(String(row.key)))) return null;
  // Pacht (Verträge, Zahlungen): nur der Betriebsführer schickt sie – und nur er bekommt sie (server/abgleich.ts pullRows)
  if (NUR_CHEF.includes(tbl) && me.role !== 'chef') return null;
  if (me.role === 'chef') {
    // neue Arbeit ohne Angabe (ältere App) → vom Server eintragen
    // (gelöschte nicht – z. B. beim Umzug auf einen neuen Hof-Server kommen sie unverändert an)
    return tbl === 'measure' && !row.deleted && !readRow(q, tbl, pkOf(tbl, row)) ? stamp(row) : row;
  }
  if (me.role !== 'mitarbeit') return null;
  const cur = readRow(q, tbl, pkOf(tbl, row));
  switch (tbl) {
    case 'measure':
      // neue Arbeit eintragen ja; eigene ändern und löschen ja; fremde nein. Eingetragen von: immer dieses Gerät (nicht fälschbar)
      if (cur) return cur.entered_dev === me.id ? { ...row, entered_by:cur.entered_by, entered_dev:cur.entered_dev } : null;
      if (row.deleted) return null;
      return { ...row, entered_by:me.name, entered_dev:me.id };
    case 'photo': return cur || row.deleted ? null : row;
    case 'beleg_datei': {
      // Anhang: erlaubt, wenn das Gerät den Eintrag ändern darf – Mitarbeiter nur an selbst eingetragenen Arbeiten
      // (Zukauf und Abgabe ändert nur der Betriebsführer). Ein Anhang wandert nicht zu einem anderen Eintrag.
      if (cur && (cur.tbl !== row.tbl || cur.ref_id !== row.ref_id)) return null;
      if (row.tbl !== 'measure') return null;
      const m = readRow(q, 'measure', String(row.ref_id));
      return m && m.entered_dev === me.id ? row : null;
    }
    case 'cover': return cur || row.deleted ? null : row;   // Begrünung beim Säen einer Mischung eintragen ja, ändern nein
    case 'fuel_price': return row;
    // Auftrag (Feld-Modus, ab 0.1.25): am Handy „Arbeit starten“ legt einen neuen an; einen bestehenden nur abhaken (fertig) oder
    // zurückholen (Rückgängig nach dem letzten Schlag) – Inhalt (Schläge, Mittel, Datum) ändert nur der Betriebsführer.
    // Schließen nur, wenn laut measure.plan_id alle Schläge erledigt sind; zurückholen nur, wenn wieder einer offen ist
    // (sonst könnte ein Mitarbeiter jeden geplanten Auftrag löschen). Wer ihn angelegt hat, speichert plan nicht.
    case 'plan': {
      if (!cur) return row.deleted ? null : row;
      const del = row.deleted ? 1 : 0;
      if (del !== Number(cur.deleted ?? 0) && (del === 1) !== !planOffen(q, cur).length) return null;
      return { ...cur, updated:row.updated, deleted:del };
    }
    case 'rotation': return row.deleted ? null : row;   // Saat trägt die Kultur in die Fruchtfolge ein
    default: {
      const cols = SIDE[tbl];
      if (!cols || !cur) return null;
      const out: Row = { ...cur, updated:row.updated };
      for (const c of cols) if (c in row) out[c] = row[c];
      delete out._fields;
      return out;
    }
  }
}
