// „Zugang anfragen“ überlebt das Schließen der App (A16): Die offene Anfrage liegt am Gerät in der App-Datenbank
// (sync_state, Schlüssel „anfrage“). Nicht im localStorage: Der schreibt verzögert – wird die App kurz nach dem Anfragen
// hart beendet (Handy: weggewischt), war der Eintrag im Test weg. SQLite im OPFS schreibt sofort.
// Gespeichert wird nur, solange sie offen ist: nach Erfolg, Ablehnung, Ablauf oder „Abbrechen“ sofort weg
// (das secret holt den Schlüssel ab, nicht länger aufheben als nötig).
import type { Anfrage, Joined, Info } from './sync.svelte';

/** offene Anfrage mit allem, was die App nach einem Neustart zum Weiterfragen braucht */
export type OffeneAnfrage = Anfrage & {
  /** Adresse des Hof-Servers */ url: string;
  /** Server-ID (aus /api/info), damit nicht ein anderer Server unter derselben Adresse antwortet */ server: string;
  /** Name des Hofs (Anzeige) */ name: string;
  /** Name dieses Geräts („Wer benutzt dieses Gerät?“) */ who: string;
  /** Ablauf (ms seit 1970, Uhr dieses Geräts) */ bis: number;
};
/** wo die Anfrage liegt (in der App: sync_state; in Tests: im Speicher) */
export type Speicher = { lesen(): Promise<string | null>; schreiben(v: string): Promise<void>; loeschen(): Promise<void> };
export const ANFRAGE_KEY = 'anfrage';
/** wie REQUEST_MIN am Hof-Server (server/users.ts) */
export const ANFRAGE_MIN = 10;
/** Uhren von Gerät und Server gehen nicht gleich: erst nach dieser Nachfrist ohne Rückfrage „abgelaufen“ */
const NACHFRIST = 2 * 60_000;

const appDb = async () => (await import('../db/client')).db;
export const dbSpeicher: Speicher = {
  lesen:async () => ((await (await appDb()).get<{ v: string }>('SELECT v FROM sync_state WHERE k = ?', [ANFRAGE_KEY]))?.v ?? null),
  schreiben:async v => { await (await appDb()).run('INSERT OR REPLACE INTO sync_state (k, v) VALUES (?, ?)', [ANFRAGE_KEY, v]); },
  loeschen:async () => { await (await appDb()).run('DELETE FROM sync_state WHERE k = ?', [ANFRAGE_KEY]); },
};

export async function anfrageMerken(a: Omit<OffeneAnfrage, 'bis'>, jetzt = Date.now(), s = dbSpeicher): Promise<OffeneAnfrage> {
  const o = { ...a, bis:jetzt + ANFRAGE_MIN * 60_000 };
  try { await s.schreiben(JSON.stringify(o)); } catch (e) { console.warn('Anfrage nicht gespeichert', e); }   // wartet trotzdem, solange die App offen ist
  return o;
}
export async function anfrageVergessen(s = dbSpeicher) { try { await s.loeschen(); } catch { } }
/** gespeicherte offene Anfrage (kaputte Einträge werden gelöscht) */
export async function anfrageHolen(s = dbSpeicher): Promise<OffeneAnfrage | null> {
  let roh: string | null = null, o: any = null;
  try { roh = await s.lesen(); } catch { return null; }
  if (!roh) return null;
  try { o = JSON.parse(roh); } catch { }
  if (!o || typeof o.id !== 'string' || typeof o.secret !== 'string' || typeof o.check !== 'string' || typeof o.url !== 'string' || typeof o.bis !== 'number') {
    await anfrageVergessen(s); return null;
  }
  return o as OffeneAnfrage;
}

export type Antwort = { status: 'wait' | 'denied' | 'expired' } | { status: 'ok'; joined: Joined };
export type Schritt = { weiter: true } | { fertig: 'ok'; joined: Joined } | { fertig: 'denied' | 'expired' };
/**
 * Einmal nachfragen. Bestätigt, abgelehnt oder abgelaufen: gespeicherte Anfrage sofort löschen. Netz weg: weiter warten.
 * Lange über der Zeit (Gerät war aus): ohne Rückfrage abgelaufen.
 */
export async function anfrageSchritt(a: OffeneAnfrage, frage: (url: string, a: Anfrage) => Promise<Antwort>, jetzt = Date.now(), s = dbSpeicher): Promise<Schritt> {
  if (jetzt > a.bis + NACHFRIST) { await anfrageVergessen(s); return { fertig:'expired' }; }
  let r: Antwort;
  try { r = await frage(a.url, a); } catch { return { weiter:true }; }
  if (r.status === 'wait') return { weiter:true };
  await anfrageVergessen(s);
  return r.status === 'ok' ? { fertig:'ok', joined:r.joined } : { fertig:r.status };
}

/** Hat der Hof-Server schon einen Betrieb? (ein Name heißt: ein Gerät hat dort einen angelegt, auch ohne Schläge) */
/** daten: ab Server 0.1.35 (fremden Geräten nennt er keinen Namen und keine Anzahlen) */
export const serverHatDaten = (i: Pick<Info, 'fields' | 'measures' | 'name' | 'daten'> | null) => !!i && (i.daten ?? (i.fields > 0 || i.measures > 0 || !!i.name));
/** nach der Bestätigung wie im Formular: take = Daten vom Hof-Server, give = eigene hinauf, new = neuer Betrieb */
export const wieVerbinden = (serverDaten: boolean, eigeneDaten: boolean): 'take' | 'give' | 'new' => serverDaten ? 'take' : eigeneDaten ? 'give' : 'new';

/** Zustand für die Anzeige (Geräte & Hof-Server, Willkommen, Hinweis auf „Heute“) */
export type Lauf = { offen: OffeneAnfrage | null; antwort: '' | 'denied' | 'expired'; fehler: string; verbindet: boolean };
export type LaufOpt = {
  zustand: Lauf;
  frage: (url: string, a: Anfrage) => Promise<Antwort>;
  /** schon mit einem Hof-Server verbunden? Dann ist eine gespeicherte Anfrage erledigt */
  verbunden: () => boolean;
  /** bestätigt: mit dem Schlüssel verbinden (wirft bei Fehler) */
  fertig: (a: OffeneAnfrage, joined: Joined) => Promise<void>;
  /** Ende ohne Verbindung: Meldung zeigen */
  melden?: (r: 'denied' | 'expired' | 'fehler', text?: string) => void;
  /** „Abbrechen“: am Hof-Server zurückziehen (ältere Server: geht nicht, egal) – wird nicht abgewartet */
  zurueckziehen?: (url: string, a: Anfrage) => Promise<unknown>;
  s?: Speicher; jetzt?: () => number; takt?: number;
};
/**
 * Läuft unabhängig von der Ansicht (A16-M1): beim App-Start holt `weiter()` eine gespeicherte Anfrage ab – auch auf einem Gerät
 * mit Daten (Musterhof, eigener Betrieb), das auf „Heute“ startet – und fragt im Hintergrund nach, bis sie zu Ende ist.
 */
export function anfrageLauf(o: LaufOpt) {
  const z = o.zustand, s = o.s ?? dbSpeicher, jetzt = o.jetzt ?? Date.now, takt = o.takt ?? 2500;
  let poll: ReturnType<typeof setTimeout> | undefined;
  const stop = () => { clearTimeout(poll); poll = undefined; };
  function warten(ms = takt) {
    stop();
    poll = setTimeout(async () => {
      const a = z.offen; if (!a) return;
      const r = await anfrageSchritt(a, o.frage, jetzt(), s);
      if (z.offen !== a) return;   // inzwischen abgebrochen oder neu angefragt
      if (!('fertig' in r)) { warten(); return; }
      z.offen = null;
      if (r.fertig !== 'ok') { z.antwort = r.fertig; o.melden?.(r.fertig); return; }
      z.verbindet = true;
      try { await o.fertig(a, r.joined); }
      catch (e: any) { z.fehler = e?.message ?? String(e); o.melden?.('fehler', z.fehler); }
      z.verbindet = false;
    }, ms);
  }
  return {
    /** neue Anfrage: merken und warten */
    async starten(a: Omit<OffeneAnfrage, 'bis'>) {
      stop(); z.antwort = ''; z.fehler = '';
      z.offen = await anfrageMerken(a, jetzt(), s);
      warten();
    },
    /** App-Start: gespeicherte Anfrage weiterführen (verbunden: aufräumen) */
    async weiter() {
      if (o.verbunden()) { await anfrageVergessen(s); return; }
      const g = await anfrageHolen(s);
      if (!g || z.offen || o.verbunden()) return;   // inzwischen neu angefragt oder verbunden
      z.offen = g; warten(300);
    },
    abbrechen() {
      const a = z.offen;
      stop(); z.offen = null; z.antwort = ''; z.fehler = '';
      if (a && o.zurueckziehen) o.zurueckziehen(a.url, a).catch(() => {});
      return anfrageVergessen(s);
    },
    stop,
  };
}
