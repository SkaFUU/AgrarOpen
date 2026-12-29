// „Zugang anfragen“ für die ganze App (A16-M1): Eine offene Anfrage wird beim App-Start immer abgeholt, egal welche Ansicht
// offen ist und ob schon Daten am Gerät sind (Musterhof, eigener Betrieb). Gefragt wird im Hintergrund; „Heute“ zeigt einen
// Hinweis mit der Prüfzahl, Geräte & Hof-Server und Willkommen zeigen die Prüfzahl groß.
import { anfrageLauf, serverHatDaten, wieVerbinden, type Lauf, type OffeneAnfrage } from './anfrage';
import { sync, serverInfo, connect, requestCheck, requestCancel, type Info, type Joined } from './sync.svelte';
import { data, startFresh } from '../data.svelte';
import { say, warne } from '../nav.svelte';
import { behaltenText } from './behalten';

export const zugang = $state<Lauf>({ offen:null, antwort:'', fehler:'', verbindet:false });

export const TEXT_ABGELEHNT = 'Die Anfrage wurde abgelehnt. Frag beim Betriebsführer nach.';
export const TEXT_ABGELAUFEN = 'Die Anfrage ist abgelaufen (10 Minuten ohne Bestätigung). Bitte neu anfragen.';

/** bestätigt: verbinden wie mit dem Knopf im Formular (Daten vom Hof-Server übernehmen, sonst eigene hinauf) */
async function verbinden(a: OffeneAnfrage, joined: Joined) {
  let info: Info | null = null;
  try { info = await serverInfo(a.url); } catch { }
  const eigene = !data.empty && (data.fields.length > 0 || data.measures.length > 0);
  const how = wieVerbinden(serverHatDaten(info), eigene);
  if (how === 'new') await startFresh(false);
  const n = await connect(a.url, '', how === 'take' ? 'take' : 'give', a.who, joined);
  say(how === 'take' ? 'Zugang bestätigt – verbunden, Daten vom Hof-Server übernommen' + behaltenText(n) : 'Zugang bestätigt – verbunden, Daten liegen jetzt auch am Hof-Server');
}

export const zugangLauf = anfrageLauf({
  zustand:zugang,
  frage:requestCheck,
  zurueckziehen:requestCancel,
  verbunden:() => !!sync.conf,
  fertig:verbinden,
  melden:(r, text) => warne(r === 'denied' ? TEXT_ABGELEHNT : r === 'expired' ? TEXT_ABGELAUFEN : `Verbinden ging nicht: ${text}`),
});
