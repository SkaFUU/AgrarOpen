// Selbst anlegen und bearbeiten: Kulturen, Traktoren, Geräte, Betriebsmittel, Schläge – ein Formular für alles
import { data, crop, F, M, G, Pr } from './data.svelte';
import { insert, update, remove, setSetting, psmFreiAufheben } from './actions';
import { TYPES, N_EFF_ORGANIC } from './laender/at';
import { LAND } from './laender/index';
import { ausVorlage } from './core/maschinen';
import { vorAenderung, nachAenderung } from './korrektur.svelte';
import { BEHAELTER_EINHEITEN, type Behaelter } from './core/feldmodus';
import { PALETTE, farbeOk } from './core/farbe';

/**
 * Art eines Wirtschaftsdüngers (kein eigenes Datenbankfeld): Einstellung „wdArt“ = { [Betriebsmittel-ID]: { art, tier? } }.
 * Einstellungen gleichen ab; ältere Apps übergehen den Schlüssel und rechnen mit dem gespeicherten n_eff.
 */
export type WdArtWahl = { art: string; tier?: string };
export const wdArtVon = (id: string): WdArtWahl | null => (data.settings.wdArt as Record<string, WdArtWahl> | undefined)?.[id] ?? null;
async function wdArtSetzen(id: string, w: WdArtWahl | null) {
  const alt = (data.settings.wdArt ?? {}) as Record<string, WdArtWahl>;
  if (!w && !alt[id]) return;
  const neu = { ...alt }; if (w) neu[id] = w; else delete neu[id];
  await setSetting('wdArt', neu);
}
/** Art laut Länderpaket */
const artVon = (d: D) => d.wa ? LAND.nRegeln?.wd.find(a => a.id === d.wa) ?? null : null;
/** jahreswirksamer Anteil aus Art (und Tierart bei Biogasgülle), bei „selbst eintragen“ der eingetragene; null = keiner */
const wdEff = (d: D) => {
  const a = artVon(d); if (!a) return null;
  if (a.selbst) { const v = parseFloat(String(d.ne ?? '').replace(',', '.')); return isFinite(v) && v > 0 && v <= 100 ? v / 100 : null; }
  return LAND.nRegeln?.jahreswirksam(d.wa, d.wt || null) ?? null;
};
const pct = (x: number) => (x * 100).toLocaleString('de-AT', { maximumFractionDigits:2 });

/** Behälter nur bei Geräten, die Mittel ausbringen (Spritze, Streuer, Sämaschine, Fass) */
const mitBehaelter = (d: D) => Array.isArray(d.ty) && d.ty.some((t: string) => t === 'psm' || t === 'dueng' || t === 'saat');

/** Gerätetyp-Vorlage des Länderpakets */
const vorlage = (id?: string) => id ? LAND.geraete?.vorlagen.find(v => v.id === id) : undefined;

export type D = Record<string, any>;
type Opt = Record<string, string>;
export type FormField = {
  // leistung: Hilfe Arbeitsbreite × km/h → Vorschlag für das Feld k (ha je Std.), Eingaben in d.br / d.kmh (nicht gespeichert)
  k: string; l: string | ((d: D) => string); t: 'text' | 'num' | 'chips' | 'multi' | 'toggle' | 'color' | 'leistung' | 'select';
  /** select: Vorschlag zum Übernehmen (wird nie selbst gesetzt); hilfe: Text darunter */
  vorschlag?: (d: D) => { id: string; text: string } | null; hilfe?: string | ((d: D) => string);
  ph?: string; u?: string | ((d: D) => string); st?: number | ((d: D) => number); o?: Opt | (() => Opt); show?: (d: D) => boolean; empty?: boolean;
  /** nach einer Änderung (Schalter, Auswahl): abhängige Felder nachziehen */
  on?: (d: D) => void;
};
export type FormDef = {
  title: string | ((d: D) => string);
  blank: (arg?: string) => D;
  from: (id: string) => D;
  fields: FormField[];
  save: (d: D, id: string | null) => Promise<string>;
  used: (id: string) => boolean;
  del: (id: string) => Promise<void>;
  hide: (id: string) => Promise<void>;
  isOff: (id: string) => boolean;
};
export const fval = <T>(x: T | ((d: D) => T), d: D): T => typeof x === 'function' ? (x as (d: D) => T)(d) : x;

/** Farbauswahl: 24 klar unterscheidbare Farben (core/farbe.ts), dazu „Eigene Farbe“ im Formular */
export const COLORS = PALETTE;
export const GROUPS: Opt = { getr:'Getreide', mais:'Mais', leg:'Leguminose', hack:'Hackfrucht', raps:'Raps', sobl:'Sonnenblume', kuerb:'Kürbis', gl:'Grünland', zw:'Zwischenfrucht', '-':'Sonstige' };
export const UNITS: Opt = { kg:'kg', t:'t', l:'l', 'm³':'m³', 'Einh.':'Einheiten' };
export const PKIND: Opt = { dueng:'Dünger', saat:'Saatgut', psm:'Pflanzenschutzmittel' };
// Eingabe in % (bei m³ in kg/m³) → kg Nährstoff je Mengeneinheit
const nutF = (u: string) => u === 'm³' ? 1 : u === 't' ? 10 : .01;
const r2 = (x: number) => Math.round(x * 100) / 100;
const num = (v: unknown) => parseFloat(String(v ?? '').replace(',', '.')) || 0;
const defPre = (u: string, k: string) => ({ kg:k === 'saat' ? [120, 150, 180] : [100, 150, 200, 250], t:[10, 15, 20, 25], l:[.5, 1, 1.5, 2], 'm³':[15, 20, 25, 30], 'Einh.':[1.5, 1.7, 2] } as Record<string, number[]>)[u] ?? [1, 2, 3];
const newId = (p: string) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
const activeCrops = (): Opt => Object.fromEntries(Object.values(data.crops).filter(c => c.active).map(c => [c.id, c.name]));
const usedBy = (key: 'machineId' | 'toolId' | 'productId', id: string) =>
  data.measures.some(m => m[key] === id) || data.templates.some(t => t[key] === id) || (key === 'productId' && data.plans.some(a => a.productId === id));

export const FORMS: Record<'crop' | 'tr' | 'tool' | 'prod' | 'field', FormDef> = {
  crop:{
    title:'Kultur',
    blank:() => ({ n:'', c:COLORS[0], g:'getr', w:false, eks:false, pr:200, napv:'', gem:false }),
    from:id => { const c = crop(id); return { n:c.name, c:c.color, g:c.grp, w:c.winter, eks:!!c.cfg.eks, pr:c.price ?? 0, napv:c.cfg.napv ?? '', gem:!!c.cfg.gemuese }; },
    fields:[
      { k:'n', l:'Name', t:'text', ph:'z. B. Hirse' },
      { k:'c', l:'Farbe auf der Karte', t:'color' },
      { k:'g', l:'Gruppe (für die Fruchtfolge-Warnungen)', t:'chips', o:GROUPS },
      { k:'w', l:'Winterung (Aussaat im Herbst)', t:'toggle' },
      { k:'eks', l:'Einzelkornsaat', t:'toggle' },
      { k:'pr', l:'Preis zum Rechnen', t:'num', u:'€ je t', st:10 },
      // Stickstoff-Obergrenze (Österreich: NAPV Anlage 3 Tabelle 1) – Zeile wählen; Vorschlag nach dem Namen, nie stillschweigend
      { k:'napv', l:'Stickstoff nach NAPV wie …', t:'select', show:() => !!LAND.nRegeln?.zuordnungen,
        o:() => ({ '':'noch nicht festgelegt', ...Object.fromEntries((LAND.nRegeln?.zuordnungen ?? []).map(z => [z.id, z.zeile])) }),
        vorschlag:d => { const v = LAND.nRegeln?.vorschlagZuordnung?.(String(d.n ?? ''), !!d.w); const z = v ? LAND.nRegeln?.zuordnungen?.find(x => x.id === v) : null; return z ? { id:z.id, text:z.zeile } : null; },
        hilfe:'Bestimmt Obergrenze und Ertragslagen im Düngebedarf. Nicht in der Tabelle: „keine“ – dann ist der Wert aus der Fachliteratur abzuleiten.' },
      // Gemüse (Österreich: NAPV § 8 Abs. 2 Z 1 – befreit nur bei weniger als 2 ha Gemüse); im Katalog gibt es keine Gemüse-Kultur
      { k:'gem', l:'Gemüse', t:'toggle', show:() => !!LAND.duengeRecht?.aufzeichnung }],
    async save(d, id) {
      const row = { name:d.n, short:d.n.length > 9 ? d.n.slice(0, 8) + '.' : d.n, color:farbeOk(d.c) ?? COLORS[0], grp:d.g, winter:d.w ? 1 : 0, price:num(d.pr) };
      // napv: Zuordnung zur NAPV-Zeile (leer = nicht festgelegt → Hinweis in der Düngekarte); gemuese nur, wenn gesetzt
      const napv = { ...(d.napv ? { napv:d.napv } : {}), ...(d.gem ? { gemuese:true } : {}) };
      if (id) { const { napv:_, gemuese:_g, ...alt } = crop(id).cfg; await update('crop', id, { ...row, cfg:{ ...alt, eks:d.eks, ...napv } }); return id; }
      const code = 'X' + Date.now().toString(36).toUpperCase();
      const cfg = { ...(d.eks ? { k:8, kpm:[6, 8, 10], tkg:300, kf:95, rw:75, td:4, eks:true, ein:50000, yld:[3, 4, 5, 6] } : { k:300, kpm:[250, 300, 350], tkg:40, kf:95, rw:12.5, td:3, yld:[3, 4, 5, 6] }), ...napv };
      await insert('crop', { id:code, ...row, own:1, active:1, cfg });
      return code;
    },
    used:id => data.fields.some(f => f.cur === id || Object.values(f.rot).includes(id)) || data.products.some(p => p.cropId === id)
      || data.measures.some(m => m.fields.some(x => x.cropId === id)),
    del:id => remove('crop', id),
    hide:id => update('crop', id, { active:crop(id).active ? 0 : 1 }),
    isOff:id => !crop(id).active
  },
  tr:{
    title:'Traktor',
    blank:() => ({ n:'', d:'', eph:40 }),
    from:id => { const m = M(id)!; return { n:m.name, d:m.note ?? '', eph:m.costH }; },
    fields:[
      { k:'n', l:'Name', t:'text', ph:'z. B. Steyr 6130' },
      { k:'d', l:'Beschreibung (optional)', t:'text', ph:'z. B. Allrad, Fronthydraulik' },
      { k:'eph', l:'Kostensatz (nach dem Speichern genau nach ÖKL rechnen)', t:'num', u:'€ je Std.', st:1 }],
    async save(d, id) {
      const row = { name:d.n, note:d.d || null, cost_h:num(d.eph) };
      if (id) { const v = vorAenderung('m', id); await update('machine', id, row); nachAenderung('m', id, v); return id; }
      const nid = newId('m'); await insert('machine', { id:nid, ...row }); return nid;
    },
    used:id => usedBy('machineId', id),
    del:id => remove('machine', id),
    hide:id => update('machine', id, { hidden:M(id)!.hidden ? 0 : 1 }),
    isOff:id => !!M(id)?.hidden
  },
  tool:{
    title:'Gerät / Maschine',
    // arg = Gerätetyp-Vorlage des Länderpakets (vl); ohne = leeres Formular („Anderes“)
    blank:arg => { const v = vorlage(arg); if (!v) return { n:'', ty:['boden'], hah:2, eha:20, lohn:false, br:'', kmh:'', beh:'', behE:'l' };
      const a = ausVorlage(v); return { n:a.n, ty:a.ty, hah:2, eha:a.eha, lohn:a.lohn, vl:v.id, br:v.breiteM ?? '', kmh:'', beh:'', behE:a.ty.includes('psm') ? 'l' : 'kg' }; },
    from:id => { const g = G(id)!; return { n:g.name, ty:[...g.types], hah:g.haH, eha:g.costHa, lohn:g.contractor, br:'', kmh:'',
      beh:g.behaelter?.menge ?? '', behE:g.behaelter?.einheit ?? (g.types.includes('psm') ? 'l' : 'kg') }; },
    fields:[
      { k:'n', l:'Name', t:'text', ph:'z. B. Scheibenegge 4 m' },
      { k:'ty', l:'Wofür wird es verwendet?', t:'multi', o:() => Object.fromEntries(Object.entries(TYPES).map(([k, t]) => [k, t.n])) },
      // beim Lohnunternehmer zählt nur der Preis je ha – keine Rechenhilfe
      { k:'hah', l:'Flächenleistung ausrechnen', t:'leistung', show:d => !d.lohn },
      { k:'hah', l:'Flächenleistung', t:'num', u:'ha je Std.', st:.1 },
      { k:'eha', l:d => { const v = vorlage(d.vl); return !v ? 'Kostensatz' : d.lohn ? `Preis Lohnunternehmer (ÖKL-Pauschalrichtwert, Traktor + Gerät)`
        : `Kostensatz – leer lassen und nach dem Speichern im Kostenrechner ausrechnen (Lohnunternehmer zum Vergleich: ${v.richtwert.eurHa} €/ha)`; },
        t:'num', u:'€ je ha', st:1, empty:true },
      // Vorlage: Lohn an → Preis je ha = Richtwert, Lohn aus → Kostensatz leer
      { k:'lohn', l:'Lohnunternehmer (nur Preis je ha)', t:'toggle', on:d => { const v = vorlage(d.vl); if (v) d.eha = ausVorlage(v, !!d.lohn).eha; } },
      // Feld-Modus: Füllungen und Mittel je Füllung; leer = nur Gesamtmenge
      { k:'beh', l:'Behälter (Feld-Modus: Füllungen, Mittel je Füllung)', t:'num', u:d => d.behE, st:100, empty:true, show:mitBehaelter },
      { k:'behE', l:'Behälter misst in', t:'chips', o:{ l:'Liter', kg:'kg', 'm³':'m³' }, show:mitBehaelter,
        hilfe:'Fassungsvermögen von Tank, Trichter oder Fass. Leer lassen, dann zeigt der Feld-Modus nur die Gesamtmenge.' }],
    async save(d, id) {
      const menge = num(d.beh), behaelter: Behaelter | null = menge > 0 && BEHAELTER_EINHEITEN.includes(d.behE) ? { menge, einheit:d.behE } : null;
      // settings: Einstellung je Kultur bleibt; behaelter nur, solange das Gerät düngt, sät oder spritzt
      const alt: Record<string, unknown> = id ? { ...G(id)!.settings } : {};
      delete alt.behaelter;
      const settings = behaelter && mitBehaelter(d) ? { ...alt, behaelter } : alt;
      const row = { name:d.n, types:d.ty, ha_h:num(d.hah) || 1, cost_ha:num(d.eha), contractor:d.lohn ? 1 : 0,
        ...(id || Object.keys(settings).length ? { settings } : {}) };
      if (id) { const v = vorAenderung('g', id); await update('tool', id, row); nachAenderung('g', id, v); return id; }
      // eigenes Gerät aus einer Vorlage: Kostenrechner mit dem Richtwert als Vergleich „Lohnunternehmer“ (nicht als Kostensatz)
      const v = vorlage(d.vl), calc = v ? ausVorlage(v, !!d.lohn).calc : null;
      const nid = newId('g'); await insert('tool', { id:nid, ...row, ...(calc ? { calc } : {}) }); return nid;
    },
    used:id => usedBy('toolId', id),
    del:id => remove('tool', id),
    hide:id => update('tool', id, { hidden:G(id)!.hidden ? 0 : 1 }),
    isOff:id => !!G(id)?.hidden
  },
  prod:{
    title:d => PKIND[d.k],
    blank:k => ({ k, n:'', u:k === 'psm' ? 'l' : 'kg', pr:1, stock:'', N:'', P:'', K:'', org:false, wa:'', wt:'', ne:'', crop:Object.keys(activeCrops())[0] ?? '', reg:'', wz:'', auf:'' }),
    from:id => {
      const p = Pr(id)!, f = nutF(p.unit), a = wdArtVon(id);
      return { k:p.kind, n:p.name, u:p.unit, pr:p.price, stock:p.stock ?? '', N:p.n ? r2(p.n / f) : '', P:p.p ? r2(p.p / f) : '', K:p.k ? r2(p.k / f) : '',
        org:p.organic, wa:a?.art ?? '', wt:a?.tier ?? '', ne:p.organic && p.nEff != null ? r2(p.nEff * 100) : '', crop:p.cropId ?? '', reg:p.regNr ?? '', wz:p.waiting ?? '', auf:p.conditions ?? '' };
    },
    fields:[
      { k:'n', l:'Name', t:'text', ph:'z. B. Kalkammonsalpeter 27 %' },
      { k:'u', l:'Einheit', t:'chips', o:UNITS },
      { k:'pr', l:'Preis', t:'num', u:d => '€ je ' + d.u, st:d => num(d.pr) < 2 ? .01 : .5 },
      { k:'stock', l:'Lagerbestand (leer = kein Lager führen)', t:'num', u:d => d.u, st:d => d.u === 'kg' ? 10 : 1, empty:true },
      { k:'N', l:d => d.u === 'm³' ? 'Stickstoff N (kg je m³)' : 'Stickstoff N (%)', t:'num', st:.5, show:d => d.k === 'dueng' },
      { k:'P', l:d => d.u === 'm³' ? 'Phosphat P₂O₅ (kg je m³)' : 'Phosphat P₂O₅ (%)', t:'num', st:.5, show:d => d.k === 'dueng' },
      { k:'K', l:d => d.u === 'm³' ? 'Kali K₂O (kg je m³)' : 'Kali K₂O (%)', t:'num', st:.5, show:d => d.k === 'dueng' },
      { k:'org', l:'Organischer Dünger (Gülle, Mist, Jauche, Kompost, Klärschlamm …)', t:'toggle', show:d => d.k === 'dueng' },
      // Art → jahreswirksamer Stickstoff nach dem Länderpaket (Österreich: NAPV § 1 Abs. 2 Z 12) und ob es Wirtschaftsdünger ist (170 kg);
      // ohne Art gilt die Annahme N_EFF_ORGANIC und das Mittel zählt vorsichtig als Wirtschaftsdünger
      { k:'wa', l:d => { const e = wdEff(d), a = artVon(d);
          return `Art${a ? (a.wirtschaftsduenger && !a.alt ? ' · Wirtschaftsdünger (zählt zu den 170 kg)' : a.alt ? '' : ' · kein Wirtschaftsdünger (zählt nicht zu den 170 kg)') : ' (für den jahreswirksamen Stickstoff und die 170 kg)'}${e != null ? ` · jahreswirksam ${pct(e)} % des N` : ''}`; },
        t:'chips', o:() => Object.fromEntries((LAND.nRegeln?.wd ?? []).filter(a => !a.alt).map(a => [a.id, a.name])), show:d => d.k === 'dueng' && !!d.org && !!LAND.nRegeln,
        hilfe:d => { const a = artVon(d); return a?.alt ? 'Bisher nur „Kompost“: bitte Stallmistkompost (Wirtschaftsdünger) oder Kompost aus Bio-/Grünschnitt wählen.' : a?.annahme ?? (d.org && !a ? 'Ohne Art zählt der Dünger vorsichtig als Wirtschaftsdünger.' : ''); } },
      { k:'ne', l:'Jahreswirksamer Anteil des N (aus der Fachliteratur)', t:'num', u:'%', st:1, show:d => d.k === 'dueng' && !!d.org && !!artVon(d)?.selbst },
      { k:'wt', l:'Biogasgülle: überwiegender Anteil der tierischen Ausscheidungen', t:'chips', o:() => Object.fromEntries((LAND.nRegeln?.tierFaktor ?? []).map(t => [t.id, t.name])),
        show:d => d.k === 'dueng' && !!d.org && d.wa === 'biogas' },
      // Zwischenfrucht/Begrünung ist keine Hauptkultur: dann ohne Kultur, die Mischung kommt danach beim Mittel dazu
      { k:'crop', l:'Für welche Kultur?', t:'chips', o:() => ({ ...activeCrops(), '':'Zwischenfrucht / Begrünung' }), show:d => d.k === 'saat' },
      { k:'reg', l:'Pflanzenschutzmittel-Registernummer', t:'text', ph:'z. B. 3011-0', show:d => d.k === 'psm' },
      { k:'wz', l:'Wartezeit', t:'text', ph:'z. B. 35 Tage oder F', show:d => d.k === 'psm' },
      { k:'auf', l:'Auflagen', t:'text', ph:'z. B. Abstand 5 m zu Gewässern', show:d => d.k === 'psm' }],
    async save(d, id) {
      const f = nutF(d.u), row: Record<string, unknown> = { kind:d.k, name:d.n, unit:d.u, price:num(d.pr), stock:String(d.stock ?? '').trim() === '' ? null : num(d.stock) };
      // n_eff aus der Art (bleibt in der bestehenden Spalte – auch ältere Apps rechnen damit); ohne Art: bisheriger Wert, sonst Annahme
      if (d.k === 'dueng') Object.assign(row, { n:num(d.N) * f, p:num(d.P) * f, k:num(d.K) * f, organic:d.org ? 1 : 0,
        n_eff:d.org ? (wdEff(d) ?? (id ? Pr(id)?.nEff : null) ?? N_EFF_ORGANIC) : null });
      if (d.k === 'saat') row.crop_id = d.crop || null;
      if (d.k === 'psm') Object.assign(row, { reg_nr:d.reg || null, waiting:d.wz || null, conditions:d.auf || null });
      const pid = id ?? newId('p');
      // gilt ab jetzt: gespeicherte Arbeiten behalten ihre Werte; geänderte Werte → Frage „Waren frühere Einträge falsch?“ (korrektur.svelte.ts)
      const vorher = id ? vorAenderung('p', id) : null;
      if (id) await update('product', id, row);
      else await insert('product', { id:pid, ...row, presets:defPre(d.u, d.k) });
      // frühere Art „Kompost“ bleibt nur, solange keine neue gewählt ist (die Auswahl bietet sie nicht mehr an)
      await wdArtSetzen(pid, d.k === 'dueng' && d.org && d.wa ? { art:d.wa, ...(d.wa === 'biogas' && d.wt ? { tier:d.wt } : {}) } : null);
      if (id) nachAenderung('p', id, vorher);
      if (d.k === 'psm' && String(d.reg ?? '').trim()) await psmFreiAufheben(pid);   // mit Reg.-Nr. nie mehr „kein PSM“ (A6.2)
      return pid;
    },
    used:id => usedBy('productId', id),
    del:id => remove('product', id),
    hide:id => update('product', id, { hidden:Pr(id)!.hidden ? 0 : 1 }),
    isOff:id => !!Pr(id)?.hidden
  },
  field:{
    title:'Schlag',
    blank:() => ({ n:'', ha:1, nr:'' }),
    from:id => { const f = F(id)!; return { n:f.name, ha:f.ha, nr:f.nr ?? '' }; },
    fields:[
      { k:'n', l:'Name', t:'text', ph:'z. B. Hausacker' },
      { k:'ha', l:'Fläche', t:'num', u:'ha', st:.1 },
      { k:'nr', l:'Feldstück / Schlag laut AMA (optional)', t:'text', ph:'z. B. Feldstück 12 · Schlag 1' }],
    async save(d, id) {
      const row = { name:d.n, ha:r2(num(d.ha)), nr:d.nr || null };
      if (id) { await update('field', id, row); return id; }
      const nid = newId('f'); await insert('field', { id:nid, ...row, cur_crop:'NA' }); return nid;
    },
    used:id => data.measures.some(m => m.fields.some(x => x.fieldId === id)) || data.plans.some(a => a.alle.includes(id)),
    del:id => remove('field', id),
    hide:id => update('field', id, { hidden:F(id)!.hidden ? 0 : 1 }),
    isOff:id => !!F(id)?.hidden
  }
};
