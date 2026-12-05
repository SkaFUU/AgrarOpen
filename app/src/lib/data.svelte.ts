// Betriebsdaten für die Oberfläche: einmal aus der Datenbank laden, nach jeder Änderung neu laden.
// Für einen Betrieb (einige tausend Einträge) ist das schnell genug und hält den Code einfach.
import { db } from './db/client';
import { neuStmts, demoStmts, demoTiereStmts } from './db/seed';
import { STATES, type SeedCfg } from './laender/at';
import type { MCalc } from './core/maschinen';
import type { LatLon } from './core/geo';
import type { RegData } from './register';
import type { Komp } from './laender/types';
import { lvlLesen } from './core/ertragslage';
import { werteLesen, type Werte } from './core/werte';
import type { Pacht, Zahlung } from './core/pacht';
import type { SatFeld } from './core/satellit';
import { behaelterLesen, auftragStand, type Behaelter } from './core/feldmodus';
export type Crop = { id: string; name: string; short: string; color: string; grp: string; winter: boolean; price: number | null; own: boolean; active: boolean; cfg: SeedCfg };
/** rinfo: Sorte/Saatgut-Kategorie je Erntejahr, von Hand nachgetragen (für Jahre ohne Säen-Arbeit) */
export type Field = { id: string; name: string; ha: number; nr: string | null; cur: string; hidden: boolean; geom: LatLon[][] | null; rot: Record<number, string>; lvl: Record<number, number>;
  rinfo: Record<number, { variety: string | null; cat: SeedCat | null }>;
  /** Codes laut Mehrfachantrag je Erntejahr, z. B. „DIV“ (Biodiversitätsfläche) */
  codes: Record<number, string>;
  /** Wirtschaftsweise ab Erntejahr (aufsteigend); leer = konventionell. Stand je Jahr: bio.svelte.ts */
  ww: WwEintrag[];
  /** Pachtfläche: Ende des Pachtvertrags (YYYY-MM-DD), 'unbefristet' oder null – sehen alle Rollen (Stufe 18) */
  pachtBis?: string | null };
export type WwArt = 'konv' | 'umst' | 'bio';
export type WwEintrag = { year: number; art: WwArt; beginn: string | null };
export type Herkunft = 'bio' | 'umst' | 'konv';
/** Zukauf eines Betriebsmittels (erhöht das Lager) */
export type Zukauf = { id: string; at: string; productId: string; lotId: string | null; menge: number; lieferant: string | null; beleg: string | null; bioZert: boolean | null; note: string | null };
/** Tierhaltung (Stufe 14): durchschnittliche Tierplätze je Jahr und Tierart/Haltung (Schlüssel im Länderpaket) */
export type TierBestand = { id: string; year: number; art: string; plaetze: number; weideMonate: number | null; note: string | null };
export type WdArt = 'guelle' | 'jauche' | 'festmist';
/** Lager für Wirtschaftsdünger: Gülle/Jauche als Volumen, Festmist als Fläche × Stapelhöhe */
export type WdLager = { id: string; name: string; art: WdArt; volumen: number | null; flaeche: number | null; hoehe: number | null; note: string | null };
/** Abgabe von Wirtschaftsdünger an einen anderen Betrieb (kg N nach Stall- und Lagerverlust) */
export type WdAbgabe = { id: string; at: string; an: string | null; art: WdArt | 'sonst' | null; menge: number | null; einheit: string | null; nKg: number; beleg: string | null; note: string | null };
export type Machine = { id: string; name: string; note: string | null; costH: number; calc: MCalc | null; hidden: boolean };
/** settings: Einstellung je Kultur (Schlüssel = Kultur-ID), dazu settings.behaelter (Feld-Modus) – gelesen in `behaelter` */
export type Tool = { id: string; name: string; types: string[]; haH: number; costHa: number; contractor: boolean; sampleHa: number | null; settings: Record<string, { dos?: string; rw?: number; td?: number }>;
  behaelter: Behaelter | null; calc: MCalc | null; hidden: boolean };
/** Saatgut-Kategorie: Basis/Vorstufe, Z1, Z2 (zertifiziert), Nachbau (eigene Ernte), Handelssaatgut (z. B. Zwischenfrucht), eigene Mischung */
export type SeedCat = 'basis' | 'z1' | 'z2' | 'nachbau' | 'handel' | 'mix';
export const SEED_CATS: Record<SeedCat, string> = { basis:'Basis/Vorstufe', z1:'Z1', z2:'Z2', nachbau:'Nachbau', handel:'Handelssaatgut', mix:'eigene Mischung' };
/** clean/fee nur bei Nachbau: Reinigen/Beizen und Nachbaugebühr in € je kg */
export type Lot = { id: string; productId: string; name: string; year: number; tkg: number; germ: number; source: string;
  cat: SeedCat | null; variety: string | null; clean: number | null; fee: number | null;
  /** Bio: Herkunft der Partie; bei konventionellem Saatgut auf Bio-Flächen die Ausnahmegenehmigung */
  herkunft: Herkunft | null; ausnahme: { nr: string; datum: string } | null };
export type Product = { id: string; kind: 'dueng' | 'saat' | 'psm'; name: string; unit: string; price: number; stock: number | null; low: number | null;
  n: number; p: number; k: number; organic: boolean; nEff: number | null; cropId: string | null; regNr: string | null; waiting: string | null; conditions: string | null;
  presets: number[]; activeLot: string | null; hidden: boolean; lots: Lot[]; reg: RegData | null;
  /** Zwischenfrucht-Mischung: Komponenten mit Gewichts-% (leer = keine Mischung) */
  mix: Komp[];
  /** Bio: vom Nutzer als zugelassen markiert (mit Quelle); Herkunft organischer Dünger */
  bio: boolean; bioSrc: string | null; herkunft: 'bio' | 'konv' | null;
  /** Wirtschaftsdünger von einem anderen Betrieb: Zukauf = Übernahme (Stufe 14) */
  wdFremd: boolean };
/** Bodenprobe (Laborwerte in mg/1.000 g), gilt für die Schläge in `fields` */
export type Soil = { id: string; at: string; fields: string[]; lab: string | null; ph: number | null; p: number | null; k: number | null; mg: number | null;
  humus: number | null; ton: number | null; schwere: 'leicht' | 'mittel' | 'schwer' | null; kalk: number | null; pw: number | null; note: string | null };
/** Begrünung/Zwischenfrucht auf einem Schlag, angelegt im Antragsjahr `year` (zwischen Ernte `year` und der nächsten Hauptfrucht) */
export type Cover = { id: string; fieldId: string; year: number; variant: number | null; productId: string | null; rate: number | null;
  sown: string | null; ended: string | null; note: string | null };
export type Template = { id: string; name: string; type: string; machineId: string | null; toolId: string | null; productId: string | null; rate: number | null; water: number | null; bbch: string | null; yield: number | null };
/**
 * Auftrag. fields = noch OFFENE Schläge (Feld-Modus: abgeleitet aus den Arbeiten mit plan_id), alle = alle Schläge des Auftrags,
 * erledigt = Schlag → Arbeit. Aufträge ohne offene Schläge stehen nicht in data.plans (fertig, siehe data.planFertig).
 */
export type Plan = { id: string; templateId: string; date: string; note: string; productId: string | null; rate: number | null; fields: string[];
  alle: string[]; erledigt: Record<string, string> };
export type MeasureField = { fieldId: string; cropId: string | null; ha: number };
export type Measure = { id: string; at: string; type: string; name: string; templateId: string | null; machineId: string | null; toolId: string | null; productId: string | null;
  rate: number | null; water: number | null; bbch: string | null; yield: number | null; hours: number | null; person: string | null; note: string | null; fields: MeasureField[];
  weather: { src: string; t: string; temp: number; rh: number; wind: number; gust: number; rain: number; level: number } | null;
  /** wer eingetragen hat (Gerät/Person am Hof-Server), ohne Server leer */
  enteredBy?: string | null; enteredDev?: string | null;
  /** Ernte: Wiegeschein-/Lieferschein-Nr. oder Silo-Kubatur (Stufe 15) */
  beleg?: string | null;
  /** beim Säen: verwendete Partie (aus der Saatstärke-Berechnung) */
  lot?: string | null;
  /** Bio: bestätigte Warnungen mit Begründung */
  bioOk?: { text: string; grund: string }[];
  /** eingefrorene Werte (Stufe 16): Mittel, Gerät, Traktor am Tag der Arbeit – logic.ts mittelWerte/geraetWerte/traktorSatz */
  werte?: Werte | null;
  /** Feld-Modus (Stufe 19): Auftrag, zu dem diese Arbeit gehört */
  planId?: string | null };

const P =(v: string | null, fallback: any) => { try { return v ? JSON.parse(v) : fallback; } catch { return fallback; } };

export const data = $state({
  ready: false, empty: false, error: '',
  info: { persistent:false, sqlite:'', schema:0 },
  settings: {} as Record<string, any>,
  crops: {} as Record<string, Crop>,
  fields: [] as Field[], machines: [] as Machine[], tools: [] as Tool[], products: [] as Product[],
  templates: [] as Template[], plans: [] as Plan[], measures: [] as Measure[],
  /** Aufträge, deren Schläge alle erledigt sind, die aber noch nicht gelöscht sind (z. B. zwei Geräte gleichzeitig) – sync schließt sie */
  planFertig: [] as string[], covers: [] as Cover[], soils: [] as Soil[], zukauf: [] as Zukauf[],
  tiere: [] as TierBestand[], wdLager: [] as WdLager[], wdAbgabe: [] as WdAbgabe[],
  /** Anzahl Beleg-Anhänge je Eintrag, Schlüssel „tbl:id“ (Stufe 18) */
  belege: {} as Record<string, number>,
  /** Pachtverträge und „bezahlt“ je Jahr (Stufe 18; nur am Betriebsführer-Gerät, sonst leer) */
  pacht: [] as Pacht[], pachtZahlung: [] as Zahlung[],
  /** Satellit (Stufe 20, schreibt nur der Hof-Server): Auswertung je Schlag und Aufnahme der letzten gut 13 Monate */
  sat: [] as SatFeld[]
});
/** Anzahl Anhänge eines Eintrags (Büroklammer in Listen, „2 Anhänge“ in der Kontrollmappe) */
export const anhangZahl = (tbl: 'zukauf' | 'wd_abgabe' | 'measure', id: string) => data.belege[`${tbl}:${id}`] ?? 0;

export async function load() {
  try {
    data.info = await db.info();
    const crops = await db.all('SELECT * FROM crop WHERE deleted = 0');
    data.empty = crops.length === 0;
    data.crops = Object.fromEntries(crops.map(c => [c.id, { id:c.id, name:c.name, short:c.short, color:c.color, grp:c.grp, winter:!!c.winter, price:c.price, own:!!c.own, active:!!c.active, cfg:P(c.cfg, {}) }]));
    for (const [id, s] of Object.entries(STATES)) data.crops[id] = { id, name:s.name, short:s.short, color:s.color, grp:s.grp, winter:false, price:null, own:false, active:false, cfg:{} };
    data.settings = Object.fromEntries((await db.all('SELECT key, value FROM setting')).map(r => [r.key, P(r.value, null)]));

    const rot = await db.all('SELECT * FROM rotation WHERE deleted = 0');
    const ww = data.info.schema >= 12 ? await db.all('SELECT * FROM ww WHERE deleted = 0 ORDER BY year') : [];
    data.fields = (await db.all('SELECT * FROM field WHERE deleted = 0 ORDER BY name')).map(f => ({
      id:f.id, name:f.name, ha:f.ha, nr:f.nr, cur:f.cur_crop || 'NA', hidden:!!f.hidden, geom:P(f.geom, null),
      rot:Object.fromEntries(rot.filter(r => r.field_id === f.id).map(r => [r.year, r.crop_id])),
      lvl:Object.fromEntries(rot.filter(r => r.field_id === f.id && lvlLesen(r.yield_level, r.ertragslage) != null).map(r => [r.year, lvlLesen(r.yield_level, r.ertragslage)!])),
      rinfo:Object.fromEntries(rot.filter(r => r.field_id === f.id && (r.variety || r.seed_cat)).map(r => [r.year, { variety:r.variety ?? null, cat:r.seed_cat ?? null }])),
      codes:Object.fromEntries(rot.filter(r => r.field_id === f.id && r.codes).map(r => [r.year, r.codes])),
      ww:ww.filter(w => w.field_id === f.id).map(w => ({ year:w.year, art:w.art, beginn:w.beginn ?? null })),
      pachtBis:f.pacht_bis ?? null
    }));
    data.machines = (await db.all('SELECT * FROM machine WHERE deleted = 0')).map(m => ({ id:m.id, name:m.name, note:m.note, costH:m.cost_h ?? 0, calc:P(m.calc, null), hidden:!!m.hidden }));
    data.tools = (await db.all('SELECT * FROM tool WHERE deleted = 0')).map(g => ({ id:g.id, name:g.name, types:P(g.types, []), haH:g.ha_h ?? 1, costHa:g.cost_ha ?? 0,
      contractor:!!g.contractor, sampleHa:g.sample_ha, settings:P(g.settings, {}), behaelter:behaelterLesen(P(g.settings, null)), calc:P(g.calc, null), hidden:!!g.hidden }));
    const lots = (await db.all('SELECT * FROM seed_lot WHERE deleted = 0 ORDER BY year')).map(l => ({ id:l.id, productId:l.product_id, name:l.name, year:l.year, tkg:l.tkg, germ:l.germ, source:l.source,
      cat:l.cat ?? null, variety:l.variety ?? null, clean:l.clean ?? null, fee:l.fee ?? null, herkunft:l.herkunft ?? null, ausnahme:P(l.ausnahme ?? null, null) }));
    data.products = (await db.all('SELECT * FROM product WHERE deleted = 0')).map(p => ({ id:p.id, kind:p.kind, name:p.name, unit:p.unit, price:p.price ?? 0, stock:p.stock, low:p.low,
      n:p.n ?? 0, p:p.p ?? 0, k:p.k ?? 0, organic:!!p.organic, nEff:p.n_eff, cropId:p.crop_id, regNr:p.reg_nr, waiting:p.waiting, conditions:p.conditions,
      presets:P(p.presets, []), activeLot:p.active_lot, hidden:!!p.hidden, reg:P(p.reg, null), lots:lots.filter(l => l.productId === p.id), mix:P(p.mix, []),
      bio:!!p.bio, bioSrc:p.bio_src ?? null, herkunft:p.herkunft ?? null, wdFremd:!!p.wd_fremd }));
    data.covers = (await db.all('SELECT * FROM cover WHERE deleted = 0 ORDER BY year')).map(c => ({ id:c.id, fieldId:c.field_id, year:c.year, variant:c.variant,
      productId:c.product_id, rate:c.rate, sown:c.sown, ended:c.ended, note:c.note }));
    data.soils = (await db.all('SELECT * FROM soil WHERE deleted = 0 ORDER BY at DESC')).map(s => ({ id:s.id, at:s.at, fields:P(s.fields, []), lab:s.lab,
      ph:s.ph, p:s.p, k:s.k, mg:s.mg, humus:s.humus, ton:s.ton, schwere:s.schwere, kalk:s.kalk, pw:s.pw, note:s.note }));
    data.templates = (await db.all('SELECT * FROM template WHERE deleted = 0')).map(t => ({ id:t.id, name:t.name, type:t.type, machineId:t.machine_id, toolId:t.tool_id,
      productId:t.product_id, rate:t.rate, water:t.water, bbch:t.bbch, yield:t.yield }));
    const plaene = (await db.all('SELECT * FROM plan WHERE deleted = 0 ORDER BY date')).map(a => ({ id:a.id, templateId:a.template_id, date:a.date, note:a.note || '',
      productId:a.product_id, rate:a.rate, alle:P(a.fields, []) as string[] }));
    const mf = await db.all('SELECT * FROM measure_field');
    data.measures = (await db.all('SELECT * FROM measure WHERE deleted = 0 ORDER BY at DESC')).map(m => ({ id:m.id, at:m.at, type:m.type, name:m.name, templateId:m.template_id,
      machineId:m.machine_id, toolId:m.tool_id, productId:m.product_id, rate:m.rate, water:m.water, bbch:m.bbch, yield:m.yield, hours:m.hours, person:m.person, note:m.note, weather:P(m.weather, null), enteredBy:m.entered_by, enteredDev:m.entered_dev, lot:P(m.seed, null)?.lot ?? null, bioOk:P(m.bio_ok ?? null, undefined), beleg:m.beleg ?? null, werte:werteLesen(m.werte), planId:m.plan_id ?? null,
      fields:mf.filter(x => x.measure_id === m.id).map(x => ({ fieldId:x.field_id, cropId:x.crop_id, ha:x.ha })) }));
    // Aufträge: offene Schläge aus den Arbeiten mit plan_id (Stufe 19); ganz erledigte gehören nicht mehr zu den offenen Aufträgen
    const stand = plaene.map(a => ({ ...a, ...auftragStand(a.id, a.alle, data.measures) }));
    data.plans = stand.filter(a => a.offen.length).map(({ offen, ...a }) => ({ ...a, fields:offen }));
    data.planFertig = stand.filter(a => !a.offen.length && a.alle.length).map(a => a.id);
    data.zukauf = data.info.schema >= 13 ? (await db.all('SELECT * FROM zukauf WHERE deleted = 0 ORDER BY at DESC')).map(z => ({ id:z.id, at:z.at, productId:z.product_id,
      lotId:z.lot_id ?? null, menge:z.menge, lieferant:z.lieferant ?? null, beleg:z.beleg ?? null, bioZert:z.bio_zert == null ? null : !!z.bio_zert, note:z.note ?? null })) : [];
    const s14 = data.info.schema >= 14;
    data.tiere = s14 ? (await db.all('SELECT * FROM tier_bestand WHERE deleted = 0 ORDER BY year, art')).map(t => ({ id:t.id, year:t.year, art:t.art, plaetze:t.plaetze,
      weideMonate:t.weide_monate ?? null, note:t.note ?? null })) : [];
    data.wdLager = s14 ? (await db.all('SELECT * FROM wd_lager WHERE deleted = 0 ORDER BY name')).map(l => ({ id:l.id, name:l.name, art:l.art, volumen:l.volumen ?? null,
      flaeche:l.flaeche ?? null, hoehe:l.hoehe ?? null, note:l.note ?? null })) : [];
    data.wdAbgabe = s14 ? (await db.all('SELECT * FROM wd_abgabe WHERE deleted = 0 ORDER BY at DESC')).map(a => ({ id:a.id, at:a.at, an:a.an ?? null, art:a.art ?? null,
      menge:a.menge ?? null, einheit:a.einheit ?? null, nKg:a.n_kg ?? 0, beleg:a.beleg ?? null, note:a.note ?? null })) : [];
    // Pacht: nur am Betriebsführer-Gerät vorhanden (der Hof-Server schickt sie keinem anderen)
    const s18 = data.info.schema >= 18;
    const pf = s18 ? await db.all('SELECT pacht_id, field_id FROM pacht_feld WHERE deleted = 0') : [];
    data.pacht = s18 ? (await db.all('SELECT * FROM pacht WHERE deleted = 0 ORDER BY verpaechter')).map(p => ({ id:p.id, verpaechter:p.verpaechter, kontakt:p.kontakt ?? null,
      grundstuecke:p.grundstuecke ?? null, flaecheHa:p.flaeche_ha ?? null, beginn:p.beginn ?? null, ende:p.ende ?? null, kuendigungMonate:p.kuendigung_monate ?? null,
      zinsArt:p.zins_art === 'pauschal' ? 'pauschal' : 'ha', zins:p.zins ?? null, faellig:p.faellig ?? null, notiz:p.notiz ?? null,
      fields:pf.filter(x => x.pacht_id === p.id).map(x => x.field_id) })) : [];
    data.pachtZahlung = s18 ? (await db.all('SELECT * FROM pacht_zahlung WHERE deleted = 0')).map(z => ({ pachtId:z.pacht_id, jahr:z.jahr, betrag:z.betrag ?? null, bezahltAm:z.bezahlt_am ?? null })) : [];
    data.belege = data.info.schema >= 18 ? Object.fromEntries((await db.all('SELECT tbl, ref_id, count(*) AS n FROM beleg_datei WHERE deleted = 0 GROUP BY tbl, ref_id'))
      .map(r => [`${r.tbl}:${r.ref_id}`, Number(r.n)])) : {};
    const seit = new Date(Date.now() - 400 * 864e5).toISOString().slice(0, 10);
    data.sat = data.info.schema >= 20 ? (await db.all('SELECT * FROM sat_feld WHERE deleted = 0 AND datum >= ? ORDER BY datum', [seit])).map(z => ({ id:z.id, fieldId:z.field_id,
      datum:z.datum, szene:z.szene, anteil:z.anteil, n:z.n, mittel:z.mittel, median:z.median, p5:z.p5, p25:z.p25, p75:z.p75, p95:z.p95, zone:z.zone, x0:z.x0, y0:z.y0, res:z.res,
      w:z.w, h:z.h, raster:z.raster instanceof Uint8Array ? z.raster : new Uint8Array(z.raster ?? []) })) : [];
    data.error = '';
  } catch (e: any) {
    data.error = String(e?.message ?? e);
  }
  data.ready = true;
  hooks.afterLoad?.();
}
/** Für den Abgleich: wird nach jedem Laden (also nach jeder Änderung) aufgerufen */
export const hooks = { afterLoad:null as null | (() => void) };

/** Neue Datenbank: leerer Betrieb, Musterhof (Ackerbau) oder Musterhof mit Tieren */
export async function startFresh(demo: boolean | 'tiere') {
  await db.wipe();
  await db.batch(demo === 'tiere' ? demoTiereStmts() : demo ? demoStmts() : neuStmts());
  await load();
}

// Kleine Helfer für die Ansichten
export const F = (id: string) => data.fields.find(f => f.id === id);
export const M = (id: string | null) => data.machines.find(m => m.id === id);
export const G = (id: string | null) => data.tools.find(g => g.id === id);
export const Pr = (id: string | null) => data.products.find(p => p.id === id);
export const T = (id: string | null) => data.templates.find(t => t.id === id);
export const crop = (id: string | null | undefined) => data.crops[id || 'NA'] ?? data.crops.NA;
export const visibleFields = () => data.fields.filter(f => !f.hidden);
export const isDemo = () => !!data.settings.farm?.demo;
