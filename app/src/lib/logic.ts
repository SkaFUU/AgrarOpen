// Fachlogik für die Ansichten – verbindet die Betriebsdaten mit dem Rechenkern (lib/core)
import { data, crop, G, M, Pr, visibleFields, anhangZahl, type Field, type Measure } from './data.svelte';
import { belegText } from './core/beleg';
import { arbeitsKosten } from './core/maschinen';
import { erntejahr, mengeFuer, nPlan, planungsjahr, type NPlanResult } from './core/duengung';
import { fruchtfolgeHinweise, ffKey, ffFuerHeute, type FfHinweis } from './core/fruchtfolge';
import { N_EFF_ORGANIC, GL_VEREINFACHT, PAUSE } from './laender/at';
import { bereichText, vorschlag, type ErnteJahr } from './core/ertragslage';
import { can, serverKann, sperrText } from './sync/sync.svelte';
import { wdArtVon } from './forms';
import { WERTE_SCHEMA } from './core/werte';
import { zfAngaben } from './actions';
/** Grünland: bisherige Beispielwerte (nicht NAPV Abschnitt VI) */
const NBED_GL: Record<string, [string, string, number][]> = { GL:GL_VEREINFACHT };
import type { Product, SeedCat, TierBestand, WdArt } from './data.svelte';
import { tierhaltung, tiereModul, lagerM3 } from './tiere';
import { modul } from './module';
/** Anzeige der Lagerarten für Wirtschaftsdünger */
export const WD_NAME: Record<WdArt, string> = { guelle:'Gülle', jauche:'Jauche', festmist:'Festmist' };
import { fmt, rateStr } from './fmt';
import { pPruefung } from './core/phosphor';
import { erinnerung } from './core/pacht';
import { napvBilanz, fristOffen, schlaegeImJahr, type NapvBilanz, type NFeld, type NGabe, type WdBilanz } from './core/napvbilanz';
import { bioMoeglich, bioVorhanden, wwAm, flaeche, hatLeguminose, umstellungEndet } from './bio.svelte';
import { LAND } from './laender/index';
import type { Schlag, TierArt } from './laender/types';

// ---------- Werte einer Arbeit: eingefroren (Stufe 16, core/werte.ts) vor den Stammdaten von jetzt ----------
// Alle Rechnungen über gespeicherte Arbeiten (Kosten, NAPV, GLÖZ 10, Bio, Mappe) nehmen diese Werte – eine spätere Änderung am
// Mittel/Gerät/Traktor gilt ab jetzt und ändert alte Aufzeichnungen nicht. Ohne gespeicherte Werte (Vorschau im Assistenten): Stammdaten.
/** Mittel einer Arbeit mit N/P/K je Einheit, n_eff und Preis je Einheit (null = kein Mittel bzw. Mittel gelöscht) */
export function mittelWerte(m: Measure) {
  const p = Pr(m.productId); if (!p) return null;
  const w = m.werte?.p && m.werte.p.id === m.productId ? m.werte.p : null;
  return w ? { p, n:w.n ?? 0, P:w.p ?? 0, K:w.k ?? 0, nEff:w.n_eff, price:w.price ?? 0, gespeichert:true }
    : { p, n:p.n, P:p.p, K:p.k, nEff:p.nEff, price:seedPrice(p, m.lot), gespeichert:false };
}
/** Anrechenbarer Anteil des N: Wirtschaftsdünger nach n_eff (ohne: Annahme), mineralisch 1 */
export const nWirksam = (w: { p: Product; nEff: number | null }) => w.p.organic ? (w.nEff ?? N_EFF_ORGANIC) : 1;
/** Gerät einer Arbeit: €/ha und ha/Std. */
export function geraetWerte(m: Measure): { costHa: number; haH: number } | null {
  const w = m.werte?.g;
  if (w && w.id === m.toolId) return { costHa:w.cost_ha ?? 0, haH:w.ha_h ?? 1 };
  const g = G(m.toolId); return g ? { costHa:g.costHa, haH:g.haH } : null;
}
/** Traktor einer Arbeit: €/Std. wie beim Speichern eingefroren, sonst der Satz von jetzt */
export function traktorSatz(m: Measure): number | null {
  const tr = M(m.machineId), w = m.werte?.m;
  if (w && w.id === m.machineId) return w.cost_h ?? 0;
  return tr ? tr.costH : null;
}

/** Kosten einer Arbeit, gesamt oder für einen Schlag */
export function measureCost(m: Measure, fieldId?: string) {
  const all = m.fields.reduce((s, f) => s + f.ha, 0), ha = fieldId ? (m.fields.find(f => f.fieldId === fieldId)?.ha ?? 0) : all;
  // von Hand eingetragene Stunden gelten für die ganze Arbeit, je Schlag anteilig nach Fläche
  const hours = m.hours != null ? m.hours * (all ? ha / all : 0) : null;
  const k = arbeitsKosten(ha, geraetWerte(m), traktorSatz(m), hours);
  const w = mittelWerte(m);
  return { ha, std:k.std, mach:k.eur, mat:w && m.rate ? m.rate * ha * w.price : 0 };
}

/**
 * Womit wurde für die Ernte `y` auf dem Schlag gesät? Aus der Säen-Arbeit mit Partie (auto) oder von Hand in der Fruchtfolge.
 */
export function seedOf(f: Field, y: number): { variety: string | null; cat: SeedCat | null; auto: boolean } | null {
  for (const m of data.measures) {
    if (m.type !== 'saat' || !m.lot || !m.fields.some(x => x.fieldId === f.id)) continue;
    const p = Pr(m.productId); if (!p?.cropId || erntejahr(m.at, crop(p.cropId).winter) !== y) continue;
    const l = p.lots.find(x => x.id === m.lot);
    if (l && (l.variety || l.cat)) return { variety:l.variety, cat:l.cat, auto:true };
  }
  const r = f.rinfo[y];
  return r && (r.variety || r.cat) ? { ...r, auto:false } : null;
}
/**
 * ÖPUL-Begrünung: anstehende Termine für „Heute → Geplant“. Anbau (ab 3 Wochen vorher, auch bis 2 Wochen überfällig),
 * Antragsfrist im Mehrfachantrag (ab 3 Wochen vorher), frühester Umbruch (ab 2 Wochen vorher).
 */
export function coverTasks(heute = new Date().toISOString().slice(0, 10)) {
  const vis = new Set(visibleFields().map(f => f.id));
  return data.covers.filter(c => vis.has(c.fieldId)).flatMap(c => LAND.begruenung?.fristen({ ...c, field:c.fieldId }, heute) ?? [])
    .filter(t => t.kind === 'anbau' ? t.tage <= 21 && t.tage >= -14 : t.kind === 'antrag' ? t.tage <= 21 : t.tage <= 14)
    .sort((a, b) => a.date.localeCompare(b.date));
}
/**
 * Schon verwendete Sorten einer Kultur (aus Partien und Fruchtfolge), häufigste zuerst – als Vorschläge beim Eintippen.
 * Die amtliche Sortenliste darf nicht ohne Genehmigung übernommen werden, darum lernt die App aus den eigenen Einträgen.
 */
export function varietiesOf(cropId: string | null | undefined) {
  if (!cropId) return [];
  const n = new Map<string, number>();
  const add = (v: string | null | undefined) => { const s = v?.trim(); if (s) n.set(s, (n.get(s) ?? 0) + 1); };
  for (const p of data.products) if (p.cropId === cropId) p.lots.forEach(l => add(l.variety));
  for (const f of data.fields) for (const [y, c] of Object.entries(f.rot)) if (c === cropId) add(f.rinfo[+y]?.variety);
  return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'de')).map(x => x[0]);
}
/** Schläge für die ÖPUL/GLÖZ-Prüfung: Kultur als botanische Art je Erntejahr, Winterung, Code DIV, Feldstück, Begrünungen */
export function oepulSchlaege(felder: Field[] = visibleFields()): Schlag[] {
  return felder.map(f => ({
    id:f.id, name:f.name, ha:f.ha, fs:/FS\s*(\d+)/.exec(f.nr ?? '')?.[0] ?? null,
    jahre:Object.fromEntries(Object.entries(f.rot).map(([y, c]) => {
      const cr = crop(c);
      return [y, { art:LAND.foerderung?.art(c, cr.name) ?? c, winter:cr.winter, div:/\bDIV\b/.test(f.codes[+y] ?? ''), bio:bioMoeglich() && wwAm(f, +y).art !== 'konv' }];
    })),
    begr:new Set(data.covers.filter(c => c.fieldId === f.id && (c.sown || c.variant)).map(c => c.year)),
  }));
}
/** stabilisierte N-Dünger (Nitrifikations-/Ureasehemmer) am Namen erkennen */
const STABIL = /stabil|entec|alzon|piadin|nitrifikation|urease|n-?lock|nexen|limus|sulfammo/i;

/**
 * Düngerecht (Österreich: NAPV) für eine Düngung auf den gewählten Schlägen. Welche Kultur steht?
 * Ab August die Winterung der kommenden Ernte bzw. die Zwischenfrucht, sonst die Kultur des Erntejahres.
 */
export function duengeHinweise(productId: string | null, rate: number | null, at: string, fieldIds: string[]) {
  const R = LAND.duengeRecht, p = Pr(productId);
  if (!R || !p || p.kind !== 'dueng' || !rate || !(p.n > 0)) return [];
  const day = at.slice(0, 10), y = +day.slice(0, 4), herbst = +day.slice(5, 7) >= 8;
  const form = R.form(p), art = (c: string) => LAND.foerderung?.art(c, crop(c).name) ?? c;
  const out: { field: string; text: string }[] = [];
  for (const id of fieldIds) {
    const f = data.fields.find(x => x.id === id); if (!f) continue;
    const mine = (type: string, from: string) => data.measures.filter(m => m.type === type && m.at.slice(0, 10) >= from && m.at.slice(0, 10) <= day && m.fields.some(x => x.fieldId === id));
    // Ernte der Hauptfrucht: ab Juli (ein Grünschnitt im Frühjahr zählt nicht)
    const geerntet = mine('ernte', `${y}-07-01`).length > 0 || (f.cur === 'ST' && day >= new Date().toISOString().slice(0, 10));
    const next = f.rot[y + 1], cover = data.covers.find(c => c.fieldId === id && c.year === y);
    let c = f.rot[y] ?? f.cur, angebaut: string | null = null, kulturArt: string;
    if (herbst && next && crop(next).winter) { c = next; kulturArt = art(next); angebaut = mine('saat', `${y}-07-01`)[0]?.at ?? null; }
    else if (herbst && cover && (geerntet || cover.sown)) { kulturArt = 'zwischenfrucht'; angebaut = cover.sown; }
    else kulturArt = art(c);
    const s = data.soils.find(x => x.fields.includes(id));
    const ka = art(c);
    for (const text of R.pruefe({
      at:day, nHa:rate * p.n, form, kulturArt, winterung:crop(c).winter, angebaut, geerntet: geerntet || kulturArt !== art(f.rot[y] ?? f.cur),
      flaeche:ka === 'gruenland' ? 'gruenland' : ka === 'ackerfutter' ? 'ackerfutter' : 'acker',
      stabilisiert:STABIL.test(p.name), tonUeber15:s ? (s.ton != null ? s.ton > 15 : s.schwere != null && s.schwere !== 'leicht') : false,
    })) out.push({ field:f.name, text });
    // Zwischenfrucht selbst: Obergrenze mit/ohne Leguminosen (Österreich: NAPV Anlage 3 Tab. 1) – nur Hinweis, nie sperren
    // (Zeitraum der Begrünung: angebaut bis Ende, vor dem Säen der Folgekultur – oder die Prüfung oben sieht die Zwischenfrucht)
    const ZM = LAND.nRegeln?.zwischenfruchtMax;
    // Säen einer Hauptkultur (Saatgut mit Kultur; das Säen der Begrünung selbst zählt nicht)
    const naechsteSaat = mine('saat', `${y}-07-01`).find(m => !!Pr(m.productId)?.cropId)?.at.slice(0, 10);
    const aufZf = !!cover && (kulturArt === 'zwischenfrucht' || (!!cover.sown && cover.sown.slice(0, 10) <= day && (!cover.ended || day < cover.ended.slice(0, 10)) && !naechsteSaat));
    if (ZM && aufZf && cover) {
      const leg = LAND.begruenung?.mitLeguminosen?.(Pr(cover.productId)?.mix ?? []) ?? (zfAngaben(cover.id).leg === true ? true : null);
      const g = ZM(leg), ab = (ernteDatum(f, y) ?? cover.sown ?? `${y}-07-01`).slice(0, 10);
      const vorher = data.measures.filter(m => m.type === 'dueng' && m.rate && m.at !== at && m.at.slice(0, 10) > ab && m.at.slice(0, 10) <= day && m.fields.some(x => x.fieldId === id))
        .reduce((sum, m) => { const w = mittelWerte(m); return sum + (w ? w.n * m.rate! * nWirksam(w) : 0); }, 0);
      const jetzt = rate * p.n * (p.organic ? (p.nEff ?? N_EFF_ORGANIC) : 1), ges = Math.round(vorher + jetzt);
      if (ges > g.kgN) out.push({ field:f.name, text:`NAPV Anlage 3 Tab. 1: ${g.zeile} höchstens ${g.kgN} kg jahreswirksamer N je ha – mit dieser Gabe ${ges} kg.`
        + (g.offen ? ' Ob Leguminosen in der Mischung sind, ist nicht angegeben – gerechnet mit der strengeren Grenze (Mischung beim Saatgut eintragen).' : '') });
    }
  }
  return out;
}

/**
 * Stickstoff aus Wirtschaftsdünger im Kalenderjahr, im Schnitt über die Fläche des Betriebs (Grenze laut Länderpaket).
 * Mit Tierhaltung (Österreich: NAPV § 7 Abs. 1): Anfall aus dem Bestand − Abgabe + Übernahme; ohne: der ausgebrachte (übernommene) Wirtschaftsdünger.
 */
export function wirtschaftsduengerN(year: number) {
  const ln = schlaegeJahr(year).reduce((a, f) => a + f.ha, 0);
  const b = wdBilanz(year), H = LAND.tierhaltung?.hoechstmenge;
  const kg = H ? H.rechne(b) : b.ausgebracht;
  const max = H?.kgHa ?? LAND.duengeRecht?.wirtschaftsduengerMax ?? null;
  return { kg, ln, ha:ln ? kg / ln : 0, max, bilanz:b, bestandFehlt:tierBestandFehlt(year) };
}
/** Tierhaltung eingeschaltet, aber für das Jahr kein Bestand eingetragen: Anfall unbekannt – nie „passt“ zeigen */
// Modul „Tiere“ aus: ein Jahr ohne Bestand heißt keine Tiere (früher eingetragene Jahre zählen weiter, module.ts)
export const tierBestandFehlt = (year: number) => tiereModul() && !data.tiere.some(t => t.year === year);
/** Text dazu */
export const bestandFehltText = (year: number) => `Tierbestand ${year} fehlt – Anfall unbekannt`;

// ---------- Tierhaltung (Stufe 1: Wirtschaftsdünger-Basis) ----------
export type TierZeile = { b: TierBestand; art: TierArt; plaetze: number; weideMonate: number; n: number; rgve: number | null };
/** Bestand, N-Anfall, Lagerraum und RGVE eines Kalenderjahres – null ohne Tierhaltung */
export function tierJahr(year: number) {
  const T = LAND.tierhaltung; if (!T || !tierhaltung()) return null;
  const rows: TierZeile[] = data.tiere.filter(t => t.year === year).flatMap(t => {
    const a = T.arten.find(x => x.id === t.art); if (!a) return [];
    return [{ b:t, art:a, plaetze:t.plaetze, weideMonate:t.weideMonate ?? 0, n:t.plaetze * a.nJahr, rgve:a.rgve != null ? t.plaetze * a.rgve : null }];
  }).sort((x, y) => T.arten.indexOf(x.art) - T.arten.indexOf(y.art));   // Reihenfolge wie in der Rechtsquelle
  const vorhanden: Partial<Record<WdArt, number>> = {};
  for (const l of data.wdLager) vorhanden[l.art] = (vorhanden[l.art] ?? 0) + lagerM3(l);
  const rg = rows.filter(r => r.rgve != null);
  return { rows, anfall:T.nAnfall(rows), lager:T.lager(rows, vorhanden, data.settings.wdNachweis === true, data.settings.wdFeldmiete === true),
    rgve:rg.length ? Math.round(rg.reduce((s, r) => s + r.rgve!, 0) * 100) / 100 : null };
}
/** Zeilen der Pflanzenschutz-Aufzeichnung (Berichte und Kontrollmappe): jede Anwendung mit Mittel und Menge, je Schlag.
 *  Bewusst OHNE Blick auf psmFrei („kein Pflanzenschutzmittel“): das schaltet nur die Reg.-Nr.-Prüfung der Doku-Ampel ab,
 *  nie die Pflichtaufzeichnung (Planung A6.1). ms: Arbeiten des Jahres, passt: Schlag-/Bio-Filter der Ansicht */
export const psmZeilen = (ms: Measure[], passt: (fieldId: string, at: string) => boolean = () => true) =>
  ms.filter(m => m.type === 'psm' && m.rate && Pr(m.productId)).flatMap(m => m.fields.filter(mf => passt(mf.fieldId, m.at)).map(mf => ({ m, mf, p:Pr(m.productId)! })));
/** Abgaben und Übernahmen (Zukauf von Wirtschaftsdünger eines anderen Betriebs) im Kalenderjahr */
export const abgabenJahr = (year: number) => data.wdAbgabe.filter(a => a.at.startsWith(String(year)));
export const uebernahmenJahr = (year: number) => data.zukauf.filter(z => { const p = Pr(z.productId); return z.at.startsWith(String(year)) && !!p?.wdFremd && nArt(p) === 'wd'; })
  .map(z => ({ z, p:Pr(z.productId)!, nKg:z.menge * (Pr(z.productId)?.n ?? 0) }));

/** Amtliche Sortenbeschreibungen nachschlagen (AGES) */
export const SORTENFINDER = 'https://www.ages.at/themen/landwirtschaft/sorte/sortenfinder-online/';
export const SEED_SHORT: Record<SeedCat, string> = { basis:'Basis', z1:'Z1', z2:'Z2', nachbau:'NB', handel:'H', mix:'Mix' };

/**
 * Preis je Einheit eines Mittels; bei Nachbau-Saatgut aus der Partie: eigener Erntepreis der Kultur (€/t → €/kg)
 * + Reinigen/Beizen + Nachbaugebühr. Sonst der Kaufpreis des Mittels.
 */
export function seedPrice(p: Product, lotId?: string | null) {
  const l = lotId ? p.lots.find(x => x.id === lotId) : null;
  if (!l || l.cat !== 'nachbau' || p.unit !== 'kg') return p.price;
  const grain = (crop(p.cropId ?? '').price ?? 0) / 1000;
  return grain + (l.clean ?? 0) + (l.fee ?? 0);
}

/** Kurzbeschreibung von Mittel/Menge oder Ertrag */
export function prodTxt(m: Measure) {
  const p = Pr(m.productId);
  if (p && m.rate) return ` · ${p.name} ${rateStr(m.rate, p.unit)} ${p.unit}/ha`;
  if (m.yield) return ` · ${fmt(m.yield, 1)} t/ha`;
  if (m.type === 'ernte') return ' · Menge folgt';
  return '';
}

const cropInfo = () => Object.fromEntries(Object.values(data.crops).map(c => [c.id, { name:c.name, grp:c.grp }]));

// ---------- Fruchtfolge-Hinweise (Empfehlungen, nicht Recht: GLÖZ 7 kommt aus dem Länderpaket und bleibt Warnung) ----------
/** Quittierte Hinweise („bewusst so“): Setting „ffOk“, Liste von Schlüsseln (core/fruchtfolge.ts ffKey) – gleicht wie alle Settings ab */
export const ffOk = () => new Set<string>(Array.isArray(data.settings.ffOk) ? data.settings.ffOk : []);
export type FfEintrag = FfHinweis & { key: string; ok: boolean };
/** Hinweise eines Schlags ab `abJahr`, mit Quittung; `rot` zum Durchspielen einer noch nicht gespeicherten Kultur */
export function ffListe(f: Field, abJahr = new Date().getFullYear(), rot = f.rot): FfEintrag[] {
  const ok = ffOk(), hs = fruchtfolgeHinweise(rot, cropInfo(), PAUSE, abJahr);
  // Bio-Acker: Leguminosen in der Fruchtfolge (Fachhinweis aus dem Länderpaket, quittierbar wie die anderen)
  const L = LAND.bio?.leguminosen, y = planungsjahr();
  if (L && y >= abJahr && bioVorhanden() && wwAm(f, y).art !== 'konv' && flaeche(f, y) === 'acker') {
    const text = L.pruefe(j => j === y && rot !== f.rot ? crop(rot[j]).grp === 'leg' : hatLeguminose(f, j), y);
    if (text) hs.push({ jahr:y, art:'leguminosen', kultur:rot[y] ?? '', bezugJahr:y - L.jahre + 1, bezug:'', text });
  }
  return hs.map(h => { const key = ffKey(f.id, h); return { ...h, key, ok:ok.has(key) }; });
}
/** offene (nicht quittierte) Hinweise als Text – für Kartei-Liste und Schlag */
export const warnings = (f: Field, abJahr = new Date().getFullYear()) => ffListe(f, abJahr).filter(h => !h.ok).map(h => h.text);
/** Ist auf dem Schlag für die Ernte `jahr` schon gesät? (Säen-Arbeit, die zu dieser Ernte zählt) */
export const gesaet = (fieldId: string, jahr: number) => data.measures.some(m => m.type === 'saat' && m.fields.some(mf =>
  mf.fieldId === fieldId && mf.cropId && erntejahr(m.at, crop(mf.cropId).winter) === jahr));
/** Für „Heute“: offene Hinweise der kommenden Planung (laufendes Jahr nur, solange nicht gesät) */
export function ffHeute() {
  const plan = planungsjahr(), jetzt = new Date().getFullYear();
  return visibleFields().flatMap(f => ffListe(f).filter(h => !h.ok && ffFuerHeute(h, plan, jetzt, j => gesaet(f.id, j))).map(h => ({ f, h })));
}

/** Art eines organischen Düngers laut Länderpaket (null = keine gewählt oder unbekannt) */
export const orgArt = (productId: string) => { const a = wdArtVon(productId); return a ? LAND.nRegeln?.wd.find(x => x.id === a.art) ?? null : null; };
/**
 * Dünger für die Aufzeichnung: wd = Wirtschaftsdünger (zählt zur Höchstmenge), org = sonstiger organischer Dünger, min = mineralisch.
 * Organisch ohne Art (oder mit einer früheren, nicht eindeutigen Art): vorsichtig Wirtschaftsdünger – nie still umgestuft.
 * Ohne Arten im Länderpaket gilt jeder organische Dünger als Wirtschaftsdünger.
 */
export function nArt(p: Product): 'wd' | 'org' | 'min' {
  if (!p.organic) return 'min';
  const a = orgArt(p.id);
  return !a || a.wirtschaftsduenger ? 'wd' : 'org';
}
/** Organische Dünger ohne (eindeutige) Art (nur wenn das Länderpaket Arten kennt); mit Jahr: nur die im Kalenderjahr ausgebrachten */
export function wdOhneArt(year?: number): Product[] {
  if (!LAND.nRegeln) return [];
  const used = year == null ? null : new Set(data.measures.filter(m => m.type === 'dueng' && m.at.startsWith(String(year))).map(m => m.productId));
  return data.products.filter(p => p.kind === 'dueng' && p.organic && (!orgArt(p.id) || orgArt(p.id)!.alt) && (used ? used.has(p.id) : !p.hidden));
}
/** Hinweis zu einem organischen Dünger ohne Art: warum festlegen */
export const ART_FESTLEGEN = 'Art festlegen – Kompost, Klärschlamm und Handelsdünger zählen nicht zu den 170 kg';

/** Art eines Hinweises – ordnet ihn auf „Heute“ ein (cockpit.ts: Pflicht fehlt, Fristen oder Hinweise) */
export type HintArt = 'ohneKultur' | 'lager' | 'foerderung' | 'aufzeichnung' | 'wdArt' | 'beleg' | 'umstellung' | 'wd' | 'wdUeber' | 'bestand' | 'lagerraum' | 'pacht' | 'pachtAus';
/** why: Eintrag im Nachschlagewerk „Auflagen“ (auflagen.ts im Länderpaket) für das ⓘ „Warum?“ */
export type Hint = { art?: HintArt; icon: string; warn?: boolean; html: string; go?: { view: string; field?: string }; why?: string };
/** Förderprüfung → Eintrag im Nachschlagewerk */
export const warumFoerderung = (id: string) => id.startsWith('gloez') ? 'gloez' : id === 'bio-ubb' ? 'oepul-bio' : 'oepul-ubb';
export function hints(): Hint[] {
  const h: Hint[] = [], esc = (s: string) => s.replace(/[&<>]/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;' }[c]!));
  const na = visibleFields().filter(f => f.cur === 'NA').length;
  if (na) h.push({ art:'ohneKultur', icon:'book', html:`<b>${na} ${na === 1 ? 'Schlag' : 'Schläge'}</b> ohne Kultur. Tippe in der Schlagkartei auf einen Schlag und wähle, was gerade darauf steht.`, go:{ view:'kartei' } });
  // Fruchtfolge-Empfehlungen stehen auf „Heute“ zusammengefasst in einer Zeile (ffHeute), nicht als einzelne Warnungen
  for (const p of data.products) if (!p.hidden && p.stock != null && p.low != null && p.stock <= p.low)
    h.push({ art:'lager', icon:'box', html:`Lager ${p.stock <= 0 ? 'leer' : 'knapp'}: <b>${esc(p.name)}</b> (${fmt(Math.max(0, p.stock))} ${p.unit})`, go:{ view:'setup', field:'mittel' } });
  // ÖPUL/GLÖZ für die kommende Ernte: nur sichere Verstöße (nicht „prüfen“)
  const y = planungsjahr();
  for (const e of LAND.foerderung?.pruefe(oepulSchlaege(), y, visibleFields().reduce((a, f) => a + f.ha, 0)) ?? [])
    if (e.ok === false) h.push({ art:'foerderung', icon:'warn', warn:true, html:`<b>${esc(e.titel)}</b> (Antrag ${y}) nicht erfüllt: ${esc(e.text)}`, go:{ view:'ausw' }, why:warumFoerderung(e.id) });
  // NAPV § 8: im Jänner die Aufzeichnung des Vorjahres abschließen (nur wenn der Betrieb nicht befreit ist)
  const A = LAND.duengeRecht?.aufzeichnung, heute = new Date().toLocaleDateString('sv-SE');
  const vj = A ? fristOffen(heute, A.frist) : null;
  if (vj != null && !napvJahr(vj).befreit)
    h.push({ art:'aufzeichnung', icon:'doc', html:`<b>NAPV-Aufzeichnung ${vj}</b> bis ${A!.frist.split('-').reverse().join('.')}. abschließen – Stickstoff-Bilanz in den Berichten prüfen und ausdrucken`, go:{ view:'ausw', field:'napv8:' + vj }, why:'napv-aufzeichnung' });
  // Wirtschaftsdünger ohne Art: jahreswirksamer N ist nur eine Annahme → antippen öffnet das Formular
  if (can.setup()) for (const p of wdOhneArt())
    h.push({ art:'wdArt', icon:'spreader', html:`<b>${esc(p.name)}</b>: zählt als Wirtschaftsdünger, jahreswirksamer N ist eine Annahme (${fmt((p.nEff ?? N_EFF_ORGANIC) * 100)} %). ${ART_FESTLEGEN}.`,
      go:{ view:'setup', field:'prodedit:' + p.id } });
  // NAPV § 8 Abs. 1 Z 6: Plan über „mittel“ im laufenden Jahr, aber keine Erntemenge mit Beleg
  const R = LAND.nRegeln, jahr = new Date().getFullYear();
  const ohneBeleg = R ? napvJahr(jahr).ertrag.filter(x => x.belegFehlt) : [];
  if (ohneBeleg.length)
    h.push({ art:'beleg', icon:'warn', warn:true, html:`<b>${R!.ernteBeleg}</b> ${jahr}: ${ohneBeleg.map(x => `${esc(x.feld)} (${esc(x.grund ?? 'Plan ' + x.plan!)})`).join(', ')}`,
      go:{ view:'ausw', field:'napv8:' + jahr }, why:'napv-ertragslage' });
  // Bio: Umstellung endet bald
  for (const { f, bioAb } of umstellungEndet())
    h.push({ art:'umstellung', icon:'seed', html:`<b>${esc(f.name)}</b>: Umstellung endet – ab ${bioAb.split('-').reverse().join('.')} Bio`, go:{ view:'kartei', field:f.id }, why:'umstellung' });
  // Düngerecht: Wirtschaftsdünger-N im laufenden Jahr ab 90 % der Grenze
  const wd = wirtschaftsduengerN(new Date().getFullYear());
  // mit Tierhaltung ist Anfall − Abgabe + Übernahme nur eine Näherung der ausgebrachten Menge (Länderpaket)
  const naeh = tierhaltung() ? LAND.tierhaltung?.hoechstmenge.naeherung : undefined;
  if (wd.max != null && wd.ha >= wd.max * .9)
    h.push({ art:wd.ha > wd.max ? 'wdUeber' : 'wd', icon:'warn', warn:wd.ha > wd.max, html:`<b>Wirtschaftsdünger</b> ${new Date().getFullYear()}: ${fmt(wd.ha)} kg N je ha – Grenze ${wd.max} kg (${esc(LAND.duengeRecht!.titel)})${naeh ? `<br><small>${esc(naeh.text)}</small>` : ''}`,
      go:{ view:'ausw' }, why:naeh?.warum ?? (LAND.tierhaltung ? 'wd-170' : 'napv') });
  // Tierhaltung eingeschaltet, aber kein Bestand für das laufende Jahr: Anfall unbekannt (statt still „0 kg“)
  if (tierBestandFehlt(new Date().getFullYear()))
    h.push({ art:'bestand', icon:'warn', warn:true, html:`<b>${bestandFehltText(new Date().getFullYear())}</b> – Wirtschaftsdünger-Stickstoff und 170 kg lassen sich nicht prüfen. Bestand eintragen.`, go:{ view:'setup', field:'tiere' }, why:'wd-170' });
  // Tierhaltung: Lagerraum unter dem Minimum (Bestand des laufenden Jahres)
  if (tiereModul()) for (const l of tierJahr(new Date().getFullYear())?.lager ?? []) if (l.ok === false)
    h.push({ art:'lagerraum', icon:'warn', warn:true, html:`<b>Lagerraum ${WD_NAME[l.art]}</b> reicht ${fmt(l.monateVorhanden ?? 0, 1)} Monate – nötig ${l.monateNoetig} (${fmt(l.vorhandenM3)} von ${fmt(Math.ceil(l.m3 * l.monateNoetig / 6))} m³)`, go:{ view:'setup', field:'tiere' }, why:'wd-lager' });
  h.push(...pachtHinweise(heute));
  return h;
}

/**
 * Pacht (nur Betriebsführer): Vertrag läuft aus (ab Ende − Kündigungsfrist − 1 Monat bzw. 3 Monate vorher, core/pacht.ts erinnerung);
 * abgelaufen und ein Schlag noch sichtbar → „Schlag ausblenden?“ (nichts automatisch). Nur Hinweise, keine Rechtsaussage zu Fristen.
 */
export function pachtHinweise(heute: string): Hint[] {
  if (!can.setup() || data.info.schema < 18 || !modul('pacht')) return [];
  const h: Hint[] = [], esc = (s: string) => s.replace(/[&<>]/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;' }[c]!));
  const dmy = (s: string) => s.split('-').reverse().join('.');
  for (const p of data.pacht) {
    const e = erinnerung(p, heute); if (!e) continue;
    if (e.art === 'laeuftAus')
      h.push({ art:'pacht', icon:'contract', warn:true, html:`Pachtvertrag <b>${esc(p.verpaechter)}</b> läuft am ${dmy(p.ende!)} aus${p.kuendigungMonate != null ? ` – eingetragene Kündigungsfrist ${p.kuendigungMonate} Monate` : ''}.`,
        go:{ view:'setup', field:'pacht' } });
    else {
      const offen = p.fields.map(id => data.fields.find(f => f.id === id)).filter(f => f && !f.hidden).map(f => f!.name);
      if (offen.length) h.push({ art:'pachtAus', icon:'contract', html:`Pachtvertrag <b>${esc(p.verpaechter)}</b> ist am ${dmy(p.ende!)} ausgelaufen. ${esc(offen.join(', '))} ausblenden? (Einrichten → Schläge)`,
        go:{ view:'setup', field:'schlag' } });
    }
  }
  return h;
}

/** Ertragslage hoch 3 und Ernte-Beleg (Stufe 15): erst, wenn auch der Hof-Server sie speichern kann – sonst gingen sie beim Abgleich verloren */
export const ERTRAGSLAGE_SCHEMA = 15;
export const stufe15 = () => data.info.schema >= ERTRAGSLAGE_SCHEMA && serverKann(ERTRAGSLAGE_SCHEMA) === 'ok';
/** Eingefrorene Werte korrigieren (Stufe 16): erst, wenn der Hof-Server sie speichert – sonst ginge die Korrektur beim Abgleich verloren */
export const stufe16 = () => data.info.schema >= WERTE_SCHEMA && serverKann(WERTE_SCHEMA) === 'ok';
/** Warum über „mittel“ gedüngt (Beleg-Pflicht): Plan über mittel, oder mehr jahreswirksamer N als die Obergrenze „mittel“ minus Vorfrucht */
export const UEBER_MITTEL_GRUND = { plan:'Plan über mittel', gedüngt:'mehr gedüngt als mittel erlaubt' } as const;
/**
 * Über „mittel“ gedüngt (Österreich: NAPV § 8 Abs. 1 Z 6 – Erntemenge mit Beleg)? Vorsichtige Lesart von „entsprechend einer Ertragslage
 * höher als mittel gedüngt“: Plan-Ertragslage über mittel ODER tatsächlich gedüngter jahreswirksamer N über der Obergrenze „mittel“
 * (abzüglich Vorfrucht). Nur Kulturen mit Ertragslagen; Grünland vereinfacht und Ackerfutter ausgenommen.
 */
export function ueberMittelGrund(n: NStatus): keyof typeof UEBER_MITTEL_GRUND | null {
  const ab = LAND.nRegeln?.ueberMittelAb;
  if (ab == null || n.quelle !== 'napv' || n.fest || !n.c || istAckerfutter(n.c)) return null;
  if ((n.lvl ?? 0) >= ab) return 'plan';
  const mittel = n.opts?.find(o => o.i === ab - 1)?.kgN;
  return mittel != null && (n.gedüngt ?? 0) > Math.max(0, mittel - (n.vf ?? 0)) + 1e-9 ? 'gedüngt' : null;
}
export const ueberMittel = (n: NStatus) => ueberMittelGrund(n) != null;
/** Eine wählbare Ertragslage (bzw. Variante): Index, Name, Obergrenze kg N/ha, Ertragsbereich; gesperrt = Grund */
export type NOption = { i: number; name: string; kgN: number; bereich: string; zweit?: string; gesperrt?: string };
/**
 * Stickstoff-Düngebedarf eines Schlags für die kommende Ernte. quelle 'napv' = NAPV Anlage 3 Tabelle 1 (Länderpaket);
 * 'vereinfacht' = Grünland mit den bisherigen Beispielwerten (nicht NAPV Abschnitt VI); none = Kultur nicht in der Tabelle.
 */
export type NStatus = { Y: number; c: string | null; none?: boolean; quelle?: 'napv' | 'vereinfacht'; zeile?: string; fest?: boolean; fm?: boolean;
  opts?: NOption[]; lvl?: number; bedarf?: number; vf?: number; vfZeile?: string; prev?: string;
  /** vf = abgezogen (der größere aus Hauptfrucht und Zwischenfrucht); vfHaupt = Hauptfrucht; zf = Zwischenfrucht mit Zeile und offener Angabe */
  vfHaupt?: number; zf?: ZfVorfrucht | null;
  /** Dünger auf die Zwischenfrucht davor, der Kultur angerechnet (kg jahreswirksamer N/ha); offen = Nutzung noch nicht angegeben */
  zfDuenger?: { kg: number; offen: boolean } | null;
  /** Plan aus eigenen Ernten dieser Kultur auf dem Schlag (frühere Jahre); gewaehlt = Stufe ist gespeichert (sonst gilt der Vorschlag) */
  vorschlag?: { jahre: ErnteJahr[]; mittel: number; stufe: number; name: string }; gewaehlt?: boolean } & Partial<NPlanResult>;
/** Ernten einer Kultur auf einem Schlag vor dem Erntejahr Y (t/ha, Kalenderjahr der Ernte) */
export const fruehereErnten = (f: Field, c: string, Y: number): ErnteJahr[] => data.measures.filter(m => m.type === 'ernte' && m.yield).flatMap(m => {
  const jahr = Number(m.at.slice(0, 4));
  return jahr < Y ? m.fields.filter(x => x.fieldId === f.id && (x.cropId ?? f.rot[jahr]) === c).map(() => ({ jahr, t:m.yield! })) : [];
});
/** Zwischenfrucht vor der Ernte Y auf dem Schlag (Begrünung des Jahres Y−1) mit dem Abzug nach dem Länderpaket */
export type ZfVorfrucht = { kgN: number; zeile: string; offen?: 'leg' | 'nutzung'; coverId: string };
export function zfVorfrucht(f: Field, Y: number): ZfVorfrucht | null {
  const R = LAND.nRegeln?.zwischenfrucht; if (!R) return null;
  const c = data.covers.find(x => x.fieldId === f.id && x.year === Y - 1); if (!c) return null;
  const a = zfAngaben(c.id);
  return { ...R(a.leg, a.genutzt), coverId:c.id };
}
/**
 * Dünger auf die Zwischenfrucht vor der Ernte Y (Österreich: NAPV Anlage 3 Fußnote 3 – auf nicht genutzte Zwischenfrucht voll der
 * Folgekultur anrechnen). Zeitraum: nach der Ernte der Vorfrucht (sonst ab Anbau der Begrünung bzw. 1. Juli) bis zum Säen der Folgekultur;
 * Arbeiten, die schon zur Kultur c im Erntejahr Y zählen, nicht doppelt. Genutzte Zwischenfrucht: nichts anrechnen.
 * Nutzung „noch offen“ bzw. Arbeit mit Kultur „Zwischenfrucht“ ohne Begrünung: vorsichtig anrechnen, mit offen = true.
 */
export function zfDuengung(f: Field, Y: number, c: string): { kg: number; offen: boolean; gaben: { nJeEinheit: number; menge: number; organisch: boolean; anrechenbar?: number }[] } | null {
  if (!LAND.nRegeln?.zfDuengerAnrechnen) return null;
  const cover = data.covers.find(x => x.fieldId === f.id && x.year === Y - 1);
  const genutzt = cover ? zfAngaben(cover.id).genutzt : null;
  if (genutzt === true) return null;
  const ab = ernteDatum(f, Y - 1) ?? cover?.sown ?? `${Y - 1}-07-01`, bis = saatDatum(f, Y) ?? `${Y}-12-31`, vorher = f.rot[Y - 1];
  const gaben = data.measures.filter(m => m.type === 'dueng' && m.rate && m.at.slice(0, 10) > ab.slice(0, 10) && m.at.slice(0, 10) < bis.slice(0, 10)).flatMap(m => {
    const mf = m.fields.find(x => x.fieldId === f.id), w = mittelWerte(m);
    if (!mf || !w?.n) return [];
    if (mf.cropId === c && erntejahr(m.at, crop(c).winter) === Y) return [];   // zählt schon zur Kultur
    if (mf.cropId && mf.cropId !== 'ZW' && mf.cropId !== c && mf.cropId === vorher) return [];   // ausdrücklich zur Vorfrucht
    if (!cover && mf.cropId !== 'ZW') return [];   // ohne Begrünung nur Arbeiten „zur Zwischenfrucht“
    return [{ nJeEinheit:w.n, menge:m.rate!, organisch:w.p.organic, anrechenbar:w.nEff ?? undefined }];
  });
  if (!gaben.length) return null;
  const kg = gaben.reduce((s, g) => s + g.nJeEinheit * g.menge * (g.organisch ? (g.anrechenbar ?? N_EFF_ORGANIC) : 1), 0);
  return { kg, offen:genutzt == null, gaben };
}
/** NAPV-Zeile einer eigenen Kultur (Einrichten → Kulturen, crop.cfg.napv); Katalog-Kulturen haben eine feste Zuordnung im Länderpaket */
export const napvZuordnung = (c: string | null | undefined): string | null => c && crop(c).own ? crop(c).cfg.napv ?? null : null;
/** Obergrenze einer Kultur nach dem Länderpaket, bei eigenen Kulturen über die Zuordnung */
export const obergrenzeVon = (c: string) => LAND.nRegeln?.obergrenze(c, napvZuordnung(c)) ?? null;
/** Eigene Kultur ohne Zuordnung (Hinweis in der Düngekarte) */
export const ohneZuordnung = (c: string | null | undefined) => !!c && !!LAND.nRegeln?.zuordnungen && crop(c).own && napvZuordnung(c) == null;
/** Vorschlag der NAPV-Zeile einer eigenen Kultur nach ihrem Namen (Länderpaket) */
export const zuordnungVorschlag = (c: string) => LAND.nRegeln?.vorschlagZuordnung?.(crop(c).name, crop(c).winter) ?? null;
/**
 * Katalog-Kultur, die einer eigenen Kultur entspricht (gleiche NAPV-Zeile laut Zuordnung bzw. Vorschlag und gleiche Winterung) –
 * nur wenn genau eine passt (z. B. „Winterhartweizen (Durum)“ aus dem eAMA → Katalog Winterhartweizen). Zum Zusammenführen anbieten.
 */
export function katalogGleich(c: string): string | null {
  const z = napvZuordnung(c) ?? zuordnungVorschlag(c), R = LAND.nRegeln; if (!R || !z || z === 'keine') return null;
  const zeile = R.obergrenze(c, z)?.zeile, w = crop(c).winter;
  const k = Object.values(data.crops).filter(x => !x.own && x.id !== c && x.winter === w && !['NA', 'ST'].includes(x.id) && R.obergrenze(x.id)?.zeile === zeile);
  return k.length === 1 ? k[0].id : null;
}
/** Was das Zusammenführen ändern würde (zur Bestätigung) */
export const zusammenfuehrenUmfang = (c: string) => ({
  rot:data.fields.reduce((s, f) => s + Object.values(f.rot).filter(x => x === c).length, 0),
  arbeiten:data.measures.filter(m => m.fields.some(x => x.cropId === c)).length,
  jetzt:data.fields.filter(f => f.cur === c).length,
  saatgut:data.products.filter(p => p.cropId === c).length,
});
export function nOptionen(c: string): Pick<NStatus, 'quelle' | 'zeile' | 'fest' | 'fm' | 'opts'> | null {
  const R = LAND.nRegeln, og = obergrenzeVon(c);
  if (R && og?.art === 'stufen') {
    const sperre = stufe15() ? undefined : sperrText(ERTRAGSLAGE_SCHEMA) ?? 'geht nach dem Update der App';
    const opts = og.stufen.flatMap((s, i) => s ? [{ i, name:R.stufen[i], kgN:s.kgN, bereich:bereichText(s) + (og.fm ? ' t FM' : ' t'),
      zweit:og.zweit?.stufen[i] ? `bei ${og.zweit.kurz}: ${bereichText(og.zweit.stufen[i]!)} t` : undefined, gesperrt:i === 4 ? sperre : undefined }] : []);
    return { quelle:'napv', zeile:og.zeile, fm:og.fm, opts };
  }
  if (R && og?.art === 'fest') return { quelle:'napv', zeile:og.zeile, fest:true, opts:og.varianten.map((v, i) => ({ i, name:v.name, kgN:v.kgN, bereich:'' })) };
  // Grünland: bisherige Beispielwerte, bis NAPV Abschnitt VI umgesetzt ist
  if (NBED_GL[c]) return { quelle:'vereinfacht', zeile:'Grünland (vereinfacht)', opts:NBED_GL[c].map(([name, b, kgN], i) => ({ i, name, kgN, bereich:b })) };
  return null;
}
export function nStatus(f: Field, Y = planungsjahr()): NStatus {
  const c = f.rot[Y] ?? (Y === planungsjahr() && !['NA', 'ST'].includes(f.cur) ? f.cur : null);
  if (!c) return { Y, c:null };
  const o = nOptionen(c); if (!o?.opts?.length) return { Y, c, none:true };
  // NAPV: liegen Aufzeichnungen über die Erträge vor, ist danach einzustufen → Vorschlag aus allen früheren Ernten (keine feste Jahreszahl)
  const og = obergrenzeVon(c);
  const vs = og?.art === 'stufen' && o.quelle === 'napv' ? vorschlag(fruehereErnten(f, c, Y), og.stufen) : null;
  const vorschl = vs ? { ...vs, name:LAND.nRegeln!.stufen[vs.stufe] } : undefined;
  // gespeicherte Stufe, sonst der Vorschlag, sonst mittel; gibt es sie bei dieser Kultur nicht (z. B. hoch 2 beim Ölkürbis), die nächst niedrigere
  const want = f.lvl[Y] ?? vs?.stufe ?? (o.fest ? 0 : 1), opt = [...o.opts].reverse().find(x => x.i <= want) ?? o.opts[0];
  // Vorfrucht je Kultur (NAPV Anlage 3 Abschnitt III); nicht in der Tabelle = kein Abzug
  const lvl = opt.i, prev = f.rot[Y - 1], bedarf = opt.kgN, vt = prev ? LAND.nRegeln?.vorfrucht(prev, napvZuordnung(prev)) ?? null : null;
  // Zwischenfrucht vor der Kultur (Begrünung, angelegt nach der Ernte Y−1): Leguminosenanteil und Nutzung aus den Angaben.
  // Mit Hauptfrucht-Vorfrucht zusammen: NICHT addiert – Abschnitt III spricht von „einer Vorfrucht bzw. aus Ernterückständen“ und regelt
  // das Zusammentreffen nicht eindeutig; gerechnet wird der größere Abzug, beide werden angezeigt (Frage an die LK offen)
  const zf = zfVorfrucht(f, Y);
  const vfHaupt = vt?.kgN ?? 0, vf = Math.max(vfHaupt, zf?.kgN ?? 0), vfZeile = vt?.zeile;
  const gaben = data.measures.filter(m => m.type === 'dueng').flatMap(m => {
    const mf = m.fields.find(x => x.fieldId === f.id), w = mittelWerte(m);
    if (!mf || mf.cropId !== c || erntejahr(m.at, crop(c).winter) !== Y || !w?.n || !m.rate) return [];
    return [{ nJeEinheit:w.n, menge:m.rate, organisch:w.p.organic, anrechenbar:w.nEff ?? undefined }];
  });
  // Dünger auf die (ungenutzte) Zwischenfrucht davor zählt wie gedüngt (NAPV Anlage 3 Fußnote 3)
  const zd = zfDuengung(f, Y, c), zfDuenger = zd ? { kg:zd.kg, offen:zd.offen } : null;
  return { Y, c, ...o, lvl, bedarf, vf, vfHaupt, vfZeile, zf, zfDuenger, prev, vorschlag:vorschl, gewaehlt:f.lvl[Y] != null,
    ...nPlan({ bedarf, vorfruchtAbschlag:vf, gaben:[...gaben, ...zd?.gaben ?? []], organischAnrechenbar:N_EFF_ORGANIC }) };
}
// ---------- NAPV § 8: Jahresbilanz ----------
/**
 * Wirtschaftsdünger-Bilanz eines Kalenderjahres (kg N nach Stall- und Lagerverlust).
 * SCHNITTSTELLE für die spätere Tierhaltung: Anfall und Abgabe kommen dann aus Tierbestand und Abgabeverträgen.
 * Ohne Tierhaltung: Anfall 0, Abgabe 0, Übernahme = ausgebrachter Wirtschaftsdünger (der N-Gehalt beim Betriebsmittel gilt als
 * Wert nach Stall- und Lagerverlust).
 */
export function wdBilanz(year: number): WdBilanz {
  const ausgebracht = napvGaben(year).filter(g => g.art === 'wd').reduce((s, g) => s + g.nHa * g.ha, 0);
  const t = tierJahr(year);
  if (!t) return { anfall:0, abgabe:0, uebernahme:ausgebracht, ausgebracht };
  // Tierhaltung: Anfall aus dem Bestand (Anlage 4), Abgabe eingetragen, Übernahme = Zukauf von Wirtschaftsdünger anderer Betriebe
  return { anfall:t.anfall, abgabe:abgabenJahr(year).reduce((s, a) => s + a.nKg, 0), uebernahme:uebernahmenJahr(year).reduce((s, u) => s + u.nKg, 0), ausgebracht };
}
/**
 * Düngungen eines Kalenderjahres je Schlag, getrennt nach Wirtschaftsdünger, sonstigem organischem und mineralischem Dünger (nArt).
 * Die Einstufung kommt aus der Art des Mittels und wird nicht eingefroren: die Art beschreibt, WAS das Mittel ist (ändert sich nicht
 * mit der Zeit wie Gehalt oder Preis) – wer sie nachträglich festlegt, berichtigt damit auch alte Aufzeichnungen.
 */
export function napvGaben(year: number): NGabe[] {
  return data.measures.filter(m => m.type === 'dueng' && m.at.startsWith(String(year)) && m.rate).flatMap(m => {
    const w = mittelWerte(m); if (!w || !(w.n > 0)) return [];
    const eff = nWirksam(w), art = nArt(w.p);
    return m.fields.map(mf => ({ feld:mf.fieldId, ha:mf.ha, nHa:w.n * m.rate!, wirksamHa:w.n * m.rate! * eff, art }));
  });
}
/** Schläge, die im Kalenderjahr bewirtschaftet wurden (Fruchtfolge oder Arbeit; ab dem laufenden Jahr auch sichtbare ohne Eintrag) */
export const schlaegeJahr = (year: number) => schlaegeImJahr(data.fields, data.measures, year);
/** Bilanz für das Kalenderjahr: Kultur, N-Bedarf (Ertragslage, Vorfrucht) und Ernte je Schlag aus Fruchtfolge und Arbeiten */
/** Ackerfutter (Kleegras, Luzerne, Wechselwiese …) laut Länderpaket – zählt bei der Befreiung mit dem Dauergrünland, keine Beleg-Pflicht */
export const istAckerfutter = (c: string) => LAND.foerderung?.art(c, crop(c).name) === 'ackerfutter';
/** Gemüse: eigene Kultur mit dem Merkmal „Gemüse“ (Einrichten → Kulturen); der Katalog hat keine Gemüse-Kultur */
export const istGemuese = (c: string) => !!crop(c).cfg.gemuese;
export function napvJahr(year: number): NapvBilanz {
  const jetzt = new Date().getFullYear();
  const felder: NFeld[] = schlaegeJahr(year).map(f => {
    // Kultur des Jahres aus der Fruchtfolge; was jetzt am Feld steht, nur für das laufende Jahr (früher: „nicht eingetragen“)
    const c = f.rot[year] ?? (year === jetzt && !['NA', 'ST'].includes(f.cur) ? f.cur : null), n = nStatus(f, year);
    // Ist: Ernten des Kalenderjahres auf dem Schlag (Menge, flächengewichteter Ertrag, Beleg)
    // Beleg: Nummer und/oder angehängtes Foto/PDF (Stufe 18) – Text wie beim Zukauf „Nr. 123 (2 Anhänge)“
    const em = data.measures.filter(m => m.type === 'ernte' && m.yield && m.at.startsWith(String(year))).flatMap(m => m.fields.filter(x => x.fieldId === f.id).map(x => {
      const txt = belegText(m.beleg, anhangZahl('measure', m.id));
      return { t:m.yield! * x.ha, ha:x.ha, beleg:!!txt, txt };
    }));
    // Ernte eingetragen, Menge folgt noch (Wiegeschein) → in der Mappe „Menge fehlt“
    const mengeFehlt = data.measures.some(m => m.type === 'ernte' && !m.yield && m.at.startsWith(String(year)) && m.fields.some(x => x.fieldId === f.id));
    const t = em.reduce((a, b) => a + b.t, 0), eha = em.reduce((a, b) => a + b.ha, 0);
    // Plan: gewählte Ertragslage (nur NAPV-Kulturen mit Ertragslagen) mit Ertragsbereich
    const o = n.opts?.find(x => x.i === n.lvl), og = c ? obergrenzeVon(c) : null;
    const plan = o && n.quelle === 'napv' && !n.fest ? { stufe:o.name, bereich:o.bereich, von:og?.art === 'stufen' ? og.stufen[o.i]?.von ?? null : null } : null;
    return { id:f.id, name:f.name, ha:f.ha, gruen:!!c && (crop(c).grp === 'gl' || istAckerfutter(c)), gemuese:!!c && istGemuese(c), kultur:c ? crop(c).name : 'nicht eingetragen',
      bedarfHa:n.c && !n.none ? (n.erlaubt ?? null) : null, ueberMittel:ueberMittel(n), ernteT:em.length ? Math.round(t * 10) / 10 : null,
      ueberMittelGrund:(g => g ? UEBER_MITTEL_GRUND[g] : null)(ueberMittelGrund(n)), ...(mengeFehlt ? { mengeFehlt:true } : {}),
      plan, tHa:eha ? Math.round(t / eha * 100) / 100 : null, beleg:em.some(e => e.beleg), belegText:[...new Set(em.map(e => e.txt).filter(Boolean))].join('; '),
      vereinfacht:n.quelle === 'vereinfacht' };
  });
  return napvBilanz(felder, napvGaben(year), wdBilanz(year), LAND.duengeRecht?.aufzeichnung?.befreit ?? (() => null));
}
// ---------- Kontrollmappe: Begrünung, Bodenproben, Phosphor ----------
/** Säen der Hauptkultur für das Erntejahr `ej` auf dem Schlag (Datum der Arbeit), sonst null */
export const saatDatum = (f: Field, ej: number) => data.measures.filter(m => m.type === 'saat' && m.fields.some(x => x.fieldId === f.id && x.cropId
  && x.cropId === f.rot[ej] && erntejahr(m.at, crop(x.cropId).winter) === ej)).map(m => m.at).sort()[0] ?? null;
/** Ernten ohne Menge („Menge folgt“) – Aufgabe „Ertrag eintragen“ auf Heute, älteste zuerst */
export const ernteOhneMenge = () => data.measures.filter(m => m.type === 'ernte' && !m.yield).sort((a, b) => a.at.localeCompare(b.at));
/** Ernte auf dem Schlag im Kalenderjahr (letzte), sonst null */
export const ernteDatum = (f: Field, y: number) => data.measures.filter(m => m.type === 'ernte' && m.at.startsWith(String(y)) && m.fields.some(x => x.fieldId === f.id))
  .map(m => m.at).sort().at(-1) ?? null;
/** Letzte Bodenprobe des Schlags */
export const letzteProbe = (f: Field) => data.soils.find(s => s.fields.includes(f.id)) ?? null;
/**
 * Phosphor je Schlag für das Erntejahr `y` (Länderregel, z. B. GLÖZ 10): mineralische P-Gaben – Acker: die zur Ernte `y` zählen
 * (Ernte der Vorfrucht bis Ernte der Hauptkultur), Grünland: Kalenderjahr. Nur Schläge über der Schwelle.
 */
export function pUeber(y: number) {
  const R = LAND.phosphor; if (!R) return [];
  // Bericht: Schläge, die im Jahr bewirtschaftet wurden (auch später ausgeblendete)
  return schlaegeJahr(y).flatMap(f => {
    const gruen = crop(f.rot[y] ?? f.cur).grp === 'gl';
    const gaben = data.measures.filter(m => m.type === 'dueng' && m.rate).flatMap(m => {
      const w = mittelWerte(m); if (!w || w.p.organic || !(w.P > 0)) return [];
      return m.fields.filter(x => x.fieldId === f.id && (gruen ? m.at.startsWith(String(y)) : erntejahr(m.at, crop(x.cropId).winter) === y))
        .map(() => ({ datum:m.at, p2o5Ha:w.P * m.rate!, mittel:w.p.name }));
    });
    const erg = pPruefung(gaben, data.soils.filter(s => s.fields.includes(f.id)).map(s => s.at), R.schwelle, R.probeMaxJahre);
    return erg.ueber ? [{ f, erg, gaben }] : [];
  });
}
export const nProducts = () => data.products.filter(p => !p.hidden && p.kind === 'dueng' && p.n > 0);
export const nMenge = (p: Product, offen: number) => mengeFuer(offen, p.n, p.unit, p.organic, p.nEff ?? N_EFF_ORGANIC);

/** Anbau je Schlag: Arbeiten gruppiert nach Erntejahr und Kultur, mit Kosten, Nährstoffen und Deckungsbeitrag */
export function seasons(f: Field) {
  const groups: Record<string, { y: number; c: string; ms: Measure[] }> = {};
  for (const m of data.measures) {
    const mf = m.fields.find(x => x.fieldId === f.id); if (!mf) continue;
    const c = mf.cropId || 'NA', y = erntejahr(m.at, crop(c).winter), k = y + c;
    (groups[k] ??= { y, c, ms:[] }).ms.push(m);
  }
  return Object.values(groups).sort((a, b) => b.y - a.y).map(s => {
    let mach = 0, mat = 0, N = 0, P2 = 0, K2 = 0, rev = 0, yld: number | null = null;
    for (const m of s.ms) {
      const k = measureCost(m, f.id); mach += k.mach; mat += k.mat;
      const w = mittelWerte(m);
      if (w && m.rate) { N += w.n * m.rate * nWirksam(w); P2 += w.P * m.rate; K2 += w.K * m.rate; }
      if (m.type === 'ernte' && m.yield) { yld = m.yield; rev += m.yield * f.ha * (crop(s.c).price ?? 0); }
    }
    return { ...s, mach, mat, N, P2, K2, rev, yld, db:rev - mach - mat };
  });
}
