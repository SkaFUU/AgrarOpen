// eAMA-Import: Vorschau planen und übernehmen (Fruchtfolge, AMA-Nummern, fehlende Schläge)
import { db, now, uid } from './db/client';
import type { Stmt } from './db/worker';
import { upsert } from './db/upsert';
import { data, load } from './data.svelte';
import { amaSchlaege, unzip, matchFields, cropOfSnar, groupOfSnar, noCrop, invekosSchlag, INVEKOS_API, type AmaSchlag, type Hit } from './core/ama';
import type { LatLon } from './core/geo';

/** Dateien aus der Auswahl lesen: ZIPs entpacken, .shp/.dbf direkt */
export async function readAmaFiles(list: FileList | File[]) {
  const files: Record<string, ArrayBuffer> = {};
  for (const f of list) {
    if (/\.zip$/i.test(f.name)) for (const [n, b] of Object.entries(await unzip(await f.arrayBuffer()))) files[f.name + '/' + n] = b;
    else files[f.name] = await f.arrayBuffer();
  }
  const sl = amaSchlaege(files);
  if (!sl.length) throw new Error('Keine Schläge gefunden. Bitte den Export aus eAMA (INVEKOS-GIS → Extras → GIS-Datenexport → Shapefile, „beantragte Schläge“) wählen – die ZIP-Datei oder .shp und .dbf zusammen.');
  // derselbe Export doppelt gewählt → nur einmal
  const seen = new Set<string>();
  return sl.filter(s => { const k = `${s.year}|${s.fs}|${s.sl}`; if (seen.has(k)) return false; seen.add(k); return true; });
}

/**
 * Ältere Jahre aus den offenen INVEKOS-Daten holen: je Schlag mit Grenze nur das kleine Gebiet rundherum abfragen.
 * years = welche Antragsjahre; onStep(fertig, gesamt) für die Fortschrittsanzeige.
 */
export async function fetchInvekos(years: number[], onStep: (done: number, all: number) => void): Promise<AmaSchlag[]> {
  // Die Liste aller Sammlungen gibt der Dienst Browsern nicht frei (CORS) – darum je Jahr den neuesten Stand direkt probieren
  const cols = new Map<number, string>();
  await Promise.all(years.map(async y => {
    for (const id of [`i009501:invekos_schlaege_${y}_2_polygon`, `i009501:invekos_schlaege_${y}_1_polygon`, `i009501:invekos_schlaege_${y}_polygon`]) {
      try { const r = await fetch(`${INVEKOS_API}/collections/${encodeURIComponent(id)}?f=json`, { signal:AbortSignal.timeout(30_000) }); if (r.ok) { cols.set(y, id); return; } }
      catch { throw new Error('AMA-Daten nicht erreichbar – Internet?'); }
    }
  }));
  const fields = data.fields.filter(f => !f.hidden && f.geom?.[0]?.length);
  if (!fields.length) throw new Error('Dafür braucht es Schläge mit Grenze (z. B. aus einer KML-Datei oder dem eAMA-Export).');
  const boxes = mergeBoxes(fields.map(f => bbox(f.geom as LatLon[][])));
  const jobs = years.filter(y => cols.has(y)).flatMap(y => boxes.map(b => ({ y, b })));
  const out: AmaSchlag[] = [], seen = new Set<string>();
  let done = 0;
  const run = async ({ y, b }: { y: number; b: number[] }) => {
    let url: string | null = `${INVEKOS_API}/collections/${encodeURIComponent(cols.get(y)!)}/items?f=json&limit=500&bbox=${b.map(v => v.toFixed(6)).join(',')}`;
    while (url) {
      const j = await getJson(url);
      for (const f of j.features ?? []) {
        const s = invekosSchlag(f, y);
        if (s && !seen.has(y + ':' + s.sl)) { seen.add(y + ':' + s.sl); out.push(s); }
      }
      url = (j.links ?? []).find((l: any) => l.rel === 'next')?.href ?? null;
    }
    onStep(++done, jobs.length);
  };
  // höchstens 8 gleichzeitig (der Dienst antwortet je Abfrage in 1–3 s)
  let next = 0;
  await Promise.all(Array.from({ length:Math.min(8, jobs.length) }, async () => { while (next < jobs.length) await run(jobs[next++]); }));
  return out;
}
async function getJson(url: string) {
  let r: Response;
  try { r = await fetch(url, { signal:AbortSignal.timeout(60_000) }); } catch { throw new Error('AMA-Daten nicht erreichbar – Internet?'); }
  if (!r.ok) throw new Error(`AMA-Daten: Fehler ${r.status}`);
  return r.json();
}
/** [Länge min, Breite min, Länge max, Breite max] einer Grenze, etwas größer */
function bbox(g: LatLon[][]) {
  const la = g[0].map(p => p[0]), lo = g[0].map(p => p[1]), d = .0003;
  return [Math.min(...lo) - d, Math.min(...la) - d, Math.max(...lo) + d, Math.max(...la) + d];
}
/** Überlappende/nahe Kästchen zusammenfassen – weniger Abfragen, solange sie klein bleiben (≤ ~1,5 × 1,5 km, sonst kommen zu viele fremde Schläge mit) */
function mergeBoxes(list: number[][]) {
  const out = list.map(b => [...b]);
  for (let changed = true; changed;) {
    changed = false;
    for (let i = 0; i < out.length && !changed; i++) for (let j = i + 1; j < out.length && !changed; j++) {
      const a = out[i], b = out[j], u = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];
      const near = a[0] <= b[2] + .002 && b[0] <= a[2] + .002 && a[1] <= b[3] + .002 && b[1] <= a[3] + .002;
      if (near && u[2] - u[0] < .02 && u[3] - u[1] < .014) { out[i] = u; out.splice(j, 1); changed = true; }
    }
  }
  return out;
}

/** nr = Schlag aus dem eigenen Export (für die AMA-Nummer) */
/**
 * Ein Feld der Vorschau: pick = gewählter eAMA-Schlag (-1 = nichts), had = bisher eingetragene Kultur, on = übernehmen.
 * clash = bisher etwas anderes eingetragen → muss entschieden werden (decided), bevor übernommen werden kann.
 */
export type Cell = { hits: Hit[]; pick: number; had: string | null; clash: boolean; on: boolean; decided: boolean };
export type Row = { fieldId: string; name: string; isNew: boolean; cells: Record<number, Cell>; nr?: AmaSchlag };

/** Ist die bisherige Kultur dieselbe wie die laut AMA? (bekannte über die Zuordnung, eigene über den Namen) */
export function sameCrop(had: string, snar: string) {
  return cropOfSnar(snar) === had || (data.crops[had]?.name ?? '').toLowerCase() === snar.toLowerCase();
}
/**
 * all = alles übernehmen (Widersprüche gelten als „laut AMA“ entschieden); pick = auswählen: Widersprüche offen, bis man wählt.
 * Danach lässt sich jedes Feld einzeln an- und abhaken.
 */
export function preset(plan: Plan, mode: 'all' | 'pick') {
  for (const r of plan.rows) for (const c of Object.values(r.cells)) {
    c.on = mode === 'all' || !c.clash;
    c.decided = mode === 'all' || !c.clash;
  }
}
/** Widerspruch entscheiden: ama = Kultur laut AMA übernehmen, sonst die bisherige behalten */
export function decide(c: Cell, ama: boolean) { c.on = ama; c.decided = true; if (ama && c.pick < 0) c.pick = 0; }
/** count/ha = aus dem eigenen Export; open = Jahre aus den offenen Daten */
export type Plan = { years: number[]; rows: Row[]; newFields: { key: string; s: AmaSchlag; name: string; on: boolean }[]; count: number; ha: number; open: number[] };

/** Vorschau: je Schlag der App (sichtbar) und je Jahr die Kultur laut eAMA; eAMA-Schläge ohne Gegenstück als neue Schläge */
export function planAma(sl: AmaSchlag[]): Plan {
  const fields = data.fields.filter(f => !f.hidden).map(f => ({ id:f.id, name:f.name, geom:f.geom as LatLon[][] | null }));
  const first = matchFields(fields, sl);
  // neue Schläge nur aus dem neuesten Jahr (ältere Jahre ordnen sich darüber zu)
  const taken = new Set(data.fields.map(f => f.name.toLowerCase()));
  // (offene Daten enthalten auch die Schläge der Nachbarn – daraus nie neue Schläge)
  const latestFile = Math.max(0, ...sl.filter(s => s.src !== 'open').map(s => s.year));
  const newFields = first.free.filter(s => s.src !== 'open' && s.year === latestFile).map(s => {
    const same = sl.filter(t => t.src !== 'open' && t.year === latestFile && t.fs === s.fs).length > 1;
    let name = same ? `${s.fsName} ${s.sl}` : s.fsName;
    if (taken.has(name.toLowerCase())) name = `${s.fsName} (Schlag ${s.sl})`;
    taken.add(name.toLowerCase());
    return { key:`new:${s.fs}:${s.sl}`, s, name, on:true };
  });
  const m = matchFields([...fields, ...newFields.map(n => ({ id:n.key, name:n.name, geom:n.s.geom }))], sl);
  const rows: Row[] = [...fields.map(f => ({ id:f.id, name:f.name, isNew:false })), ...newFields.map(n => ({ id:n.key, name:n.name, isNew:true }))]
    .map(f => {
      const cells: Row['cells'] = {};
      let nr: AmaSchlag | undefined;
      for (const [y, all] of m.hits.get(f.id) ?? []) {   // Jahre aufsteigend → nr am Ende aus dem neuesten eigenen Export
        // Schläge ohne beantragte Kultur zählen nicht für die Fruchtfolge (die AMA-Nummer kommt trotzdem aus dem Export)
        const hits = all.filter(h => !noCrop(h.s));
        if (hits.length) {
          const had = f.isNew ? null : data.fields.find(x => x.id === f.id)?.rot[y] ?? null;
          // schon eine andere Kultur eingetragen → beim Auswählen zuerst nicht übernehmen (eigene Einträge schützen)
          const clash = !!had && !sameCrop(had, hits[0].s.snar);
          cells[y] = { hits, pick:0, had, clash, on:!clash, decided:!clash };
        }
        nr = all.find(h => h.s.src !== 'open')?.s ?? nr;
      }
      return { fieldId:f.id, name:f.name, isNew:f.isNew, cells, nr };
    })
    .filter(r => Object.keys(r.cells).length || r.nr);
  const years = m.years.filter(y => rows.some(r => r.cells[y]));
  return { years, rows, newFields, count:sl.filter(s => s.src !== 'open').length, ha:sl.filter(s => s.src !== 'open' && s.year === latestFile).reduce((a, s) => a + s.ha, 0),
    open:[...new Set(sl.filter(s => s.src === 'open').map(s => s.year))].sort() };
}

/** Kultur der App für eine Schlagnutzungsart – vorhandene eigene Kultur gleichen Namens oder neue anlegen */
function cropFor(snar: string, st: Stmt[], made: Map<string, string>, t: string) {
  const known = cropOfSnar(snar);
  if (known) {
    if (data.crops[known] && !data.crops[known].active) st.push({ sql:'UPDATE crop SET active = 1, updated = ? WHERE id = ?', params:[t, known] });
    return known;
  }
  if (made.has(snar)) return made.get(snar)!;
  const own = Object.values(data.crops).find(c => c.name.toLowerCase() === snar.toLowerCase());
  if (own) { made.set(snar, own.id); return own.id; }
  const id = uid('X'), winter = /^winter/i.test(snar) ? 1 : 0;
  // Kurzname für die Fruchtfolge-Kästchen: Klammerinhalt („Winterhartweizen (Durum)“ → Durum), sonst das erste Wort
  const short = (/\(([^)]+)\)/.exec(snar)?.[1] ?? snar.split(/\s+/)[0]).slice(0, 10);
  st.push({ sql:'INSERT INTO crop (id, name, short, color, grp, winter, own, active, updated) VALUES (?,?,?,?,?,?,1,1,?)',
    params:[id, snar, short, '#a0a890', groupOfSnar(snar), winter, t] });
  made.set(snar, id);
  return id;
}

/** ÖPUL-Begrünungsvariante aus dem eigenen Export („VARIANTE 4 ÖPUL“) → 4 */
export const coverOf = (r: Row) => { const v = /VARIANTE\s*(\d)/i.exec(r.nr?.oepul ?? '')?.[1]; return v ? { year:r.nr!.year, variant:Number(v) } : null; };

/** Übernehmen. rot = Fruchtfolge eintragen, nr = AMA-Nummer (Feldstück/Schlag des neuesten Jahres) bei den Schlägen, cover = Begrünungen laut Antrag */
export async function applyAma(plan: Plan, o: { rot: boolean; nr: boolean; cover?: boolean }) {
  const st: Stmt[] = [], t = now(), made = new Map<string, string>(), ids = new Map<string, string>();
  let neu = 0, rot = 0, covers = 0;
  for (const n of plan.newFields.filter(x => x.on)) {
    const id = uid('f'); ids.set(n.key, id); neu++;
    st.push({ sql:'INSERT INTO field (id, name, ha, nr, geom, cur_crop, hidden, updated) VALUES (?,?,?,?,?,?,0,?)',
      params:[id, n.name, Math.round(n.s.ha * 100) / 100, `FS ${n.s.fs}/${n.s.sl}`, JSON.stringify(n.s.geom), 'NA', t] });
  }
  for (const r of plan.rows) {
    const fid = r.isNew ? ids.get(r.fieldId) : r.fieldId;
    if (!fid) continue;   // neuer Schlag abgewählt
    if (o.rot) for (const [y, c] of Object.entries(r.cells)) {
      const h = c.on ? c.hits[c.pick] : undefined; if (!h) continue;   // abgehakt oder „nichts“ gewählt
      // Codes (z. B. DIV) nur aus dem eigenen Export – die offenen Daten haben keine
      const codes = h.s.src !== 'open' ? (h.s.codes || null) : null;
      st.push(...upsert('rotation', { field_id:fid, year:Number(y) }, { crop_id:cropFor(h.s.snar, st, made, t), codes:{ keep:codes }, deleted:0, updated:t }));
      rot++;
    }
    // AMA-Nummer nur aus dem eigenen Export (die offenen Daten haben nur bundesweite Kennungen)
    if (o.nr && !r.isNew && r.nr) st.push({ sql:'UPDATE field SET nr = ?, updated = ? WHERE id = ?', params:[`FS ${r.nr.fs}/${r.nr.sl}`, t, fid] });
    // Begrünung laut Antrag: nur anlegen, wenn für Schlag und Jahr noch keine eingetragen ist (Anbau/Umbruch trägt man selbst ein)
    const cv = o.cover ? coverOf(r) : null;
    if (cv && !data.covers.some(c => c.fieldId === fid && c.year === cv.year)) {
      st.push({ sql:'INSERT INTO cover (id, field_id, year, variant, note, updated) VALUES (?,?,?,?,?,?)', params:[uid('c'), fid, cv.year, cv.variant, 'aus dem Mehrfachantrag', t] });
      covers++;
    }
  }
  // Kulturen zuerst anlegen (die Fruchtfolge verweist darauf)
  st.sort((a, b) => Number(/^INSERT INTO crop|^UPDATE crop/.test(b.sql)) - Number(/^INSERT INTO crop|^UPDATE crop/.test(a.sql)));
  await db.batch(st);
  await load();
  return { neu, rot, crops:made.size, covers };
}
