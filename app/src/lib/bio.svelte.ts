// Bio in der App: Wirtschaftsweise je Schlag und Jahr, Stand der Umstellung, Prüfungen beim Eintragen.
// Die Regeln selbst (Umstellungszeit, Leguminosen, mineralischer N) stehen im Länderpaket (laender/*/bio.ts).
// Ohne LAND.bio – oder solange der verbundene Hof-Server die Daten noch nicht speichern kann – ist alles hier aus.
import { data, crop, F, Pr, visibleFields, type Field, type WwArt, type Lot } from './data.svelte';
import { LAND } from './laender/index';
import type { BioStand, Flaechenart } from './laender/types';
import { sync } from './sync/sync.svelte';
import { modul } from './module';

/** Ab dieser Datenbank-Stufe kann der Hof-Server die Wirtschaftsweise speichern (db/schema.ts Stufe 12) */
export const BIO_SCHEMA = 12;
/** Bio-Funktionen verfügbar? Mit Hof-Server erst, wenn er die neue Stufe hat (sonst gingen die Angaben beim Abgleich verloren) */
export const bioMoeglich = () => !!LAND.bio && (!sync.conf || sync.schema >= BIO_SCHEMA);
/** Hof-Server ist zu alt für Bio (für den Hinweis „zuerst den Hof-Server aktualisieren“) */
export const serverZuAlt = () => !!LAND.bio && !!sync.conf && sync.schema >= 0 && sync.schema < BIO_SCHEMA;

export const flaeche = (f: Field, jahr: number): Flaechenart => crop(f.rot[jahr] ?? f.cur).grp === 'gl' ? 'gruenland' : 'acker';
const heute = () => new Date().toISOString().slice(0, 10);

/** Eingetragene Wirtschaftsweise für ein Erntejahr (letzter Eintrag davor); ohne Eintrag konventionell */
export function wwAm(f: Field, jahr: number): { art: WwArt; beginn: string | null } {
  let w: { art: WwArt; beginn: string | null } = { art:'konv', beginn:null };
  for (const e of f.ww) if (e.year <= jahr) w = { art:e.art, beginn:e.beginn };
  return w;
}
/** Stand an einem Tag (Umstellungsjahr ausgerechnet) */
export function bioStand(f: Field, tag = heute()): { stand: BioStand; bioAb: string | null } {
  if (!LAND.bio) return { stand:'konv', bioAb:null };
  const j = Number(tag.slice(0, 4)), w = wwAm(f, j);
  return LAND.bio.stand(w.art, w.beginn, flaeche(f, j), tag);
}
/** Bio oder in Umstellung – hier gelten die Bio-Regeln für Betriebsmittel */
export const istBio = (f: Field, tag?: string) => bioStand(f, tag).stand !== 'konv';
export const standName = (s: BioStand) => LAND.bio?.standName(s) ?? s;

/** Gibt es überhaupt Bio/Umstellung im Betrieb (irgendein Eintrag)? Nur dann zeigt die App Bio-Spezifisches. */
/** Modul „Bio“ aus: Bio-Spezifisches ausgeblendet, die Wirtschaftsweise bleibt gespeichert (module.ts) */
export const bioVorhanden = () => bioMoeglich() && modul('bio') && data.fields.some(f => f.ww.some(e => e.art !== 'konv'));
/** Wirtschaftsweise eintragen (Einrichten → Betrieb): nur mit Modul „Bio“ */
export const bioModul = () => bioMoeglich() && modul('bio');
/** Betriebsart (abgeleitet, nicht gespeichert) für ein Jahr */
export function betriebsart(jahr = new Date().getFullYear()): 'konv' | 'bio' | 'gemischt' {
  const fs = visibleFields(); if (!fs.length) return 'konv';
  const b = fs.filter(f => wwAm(f, jahr).art !== 'konv').length;
  return b === 0 ? 'konv' : b === fs.length ? 'bio' : 'gemischt';
}

// ---------- Prüfungen beim Eintragen (Assistent) ----------
/** `grund`: braucht eine Begründung, die mit der Arbeit gespeichert wird. `why`: Eintrag im Nachschlagewerk „Auflagen“. */
export type BioMeldung = { text: string; grund: boolean; why: string };

/** mineralischer Stickstoff: Dünger mit N, nicht organisch */
const mineralN = (p: { kind: string; organic: boolean; n: number }) => p.kind === 'dueng' && !p.organic && p.n > 0;

export function bioPruefung(o: { type: string | null; productId: string | null; lotId?: string | null; fields: string[]; at: string; variety?: string | null }): BioMeldung[] {
  if (!bioVorhanden() || !o.type || !o.fields.length) return [];
  const tag = (o.at || heute()).slice(0, 10), fs = o.fields.map(F).filter((f): f is Field => !!f);
  const bio = fs.filter(f => istBio(f, tag)), konv = fs.filter(f => !istBio(f, tag));
  const out: BioMeldung[] = [];
  if (bio.length && konv.length)
    out.push({ text:`Gemischt: ${bio.map(f => f.name).join(', ')} Bio/Umstellung, ${konv.map(f => f.name).join(', ')} konventionell – getrennt eintragen ist übersichtlicher, die Bio-Regeln gelten für die Bio-Schläge.`, grund:false, why:'parallel' });
  if (!bio.length) return out;
  const names = bio.map(f => f.name).join(', '), p = Pr(o.productId);
  if (p && (o.type === 'dueng' || o.type === 'psm')) {
    if (LAND.bio?.mineralNVerboten && mineralN(p))
      out.push({ text:`${p.name} ist mineralischer Stickstoff – auf Bio- und Umstellungsflächen (${names}) nicht erlaubt.`, grund:true, why:'bio-dvo' });
    else if (!p.bio)
      out.push({ text:`${p.name} ist nicht als „für Bio zugelassen“ markiert (${names}). Zulassung prüfen (Betriebsmittelkatalog für Bio, Kontrollstelle) und beim Betriebsmittel eintragen.`, grund:true, why:'bio-dvo' });
    if (p.kind === 'dueng' && p.organic && p.herkunft === 'konv')
      out.push({ text:`${p.name} stammt aus konventioneller Tierhaltung – auf Bio-Flächen nur in den erlaubten Fällen und Mengen.`, grund:true, why:'bio-dvo' });
  }
  if (p && o.type === 'saat') {
    const lot: Lot | undefined = p.lots.find(l => l.id === (o.lotId ?? p.activeLot)) ?? undefined;
    const herkunft = lot?.herkunft ?? null;
    if (herkunft !== 'bio' && herkunft !== 'umst' && !lot?.ausnahme?.nr)
      out.push({ text:`${p.name}${lot ? ` (Partie ${lot.name})` : ''}: ${herkunft === 'konv' ? 'konventionelles Saatgut' : 'Herkunft nicht eingetragen'} ohne Ausnahmegenehmigung auf ${names}.`, grund:true, why:'bio-saatgut' });
    // Parallelerzeugung: dieselbe Sorte im selben Jahr auch auf konventionellen Schlägen
    const variety = o.variety ?? lot?.variety;
    if (variety && p.cropId) {
      const y = Number(tag.slice(0, 4));
      const andere = data.measures.filter(m => m.type === 'saat' && m.at.startsWith(String(y)) && m.productId && Pr(m.productId)?.cropId === p.cropId
        && m.fields.some(x => { const f = F(x.fieldId); return f && !istBio(f, m.at.slice(0, 10)); })
        && (Pr(m.productId)?.lots.find(l => l.id === m.lot)?.variety ?? null) === variety);
      if (andere.length) out.push({ text:`${crop(p.cropId).name} „${variety}“ steht ${y} auch auf konventionellen Schlägen – Parallelerzeugung: Ernte und Lager getrennt halten und dokumentieren.`, grund:false, why:'parallel' });
    }
  }
  return out;
}

/** Umstellung endet bald (innerhalb von `tage` Tagen) – für die Hinweise auf „Heute“ */
export function umstellungEndet(tage = 90) {
  if (!bioVorhanden()) return [];
  const h = heute(), bis = new Date(Date.now() + tage * 864e5).toISOString().slice(0, 10);
  return visibleFields().flatMap(f => { const s = bioStand(f, h); return s.stand.startsWith('umst') && s.bioAb && s.bioAb <= bis ? [{ f, bioAb:s.bioAb }] : []; });
}

/** Leguminose im Erntejahr `y` (Hauptfrucht oder Zwischenfrucht mit Leguminosen in der Mischung) – für die Bio-Fruchtfolge */
export function hatLeguminose(f: Field, y: number) {
  if (crop(f.rot[y]).grp === 'leg') return true;
  return data.covers.some(c => c.fieldId === f.id && (c.year === y || c.year === y - 1) && (Pr(c.productId)?.mix ?? [])
    .some(k => LAND.begruenung?.art(k.art)?.fam === 'leg'));
}
