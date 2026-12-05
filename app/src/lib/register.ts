// Pflanzenschutzmittelregister Österreich (BAES): Suche und Mitteldaten direkt aus dem öffentlichen Register.
// Abgefragt wird nur, wenn man ein Mittel holt oder aktualisiert; das Ergebnis liegt dann auf dem Gerät (auch offline).
// Das Register lässt nur einfache Abfragen zu und bremst bei zu vielen – daher eine nach der anderen.

const API = 'https://psmregister.baes.gv.at/apipsm/api/v1/psm';
export const regLink = (nr: string) => `https://psmregister.baes.gv.at/de/details?regNr=${encodeURIComponent(nr)}`;
export const pdfLink = (file: string) => `https://psmregister.baes.gv.at/documents/${encodeURIComponent(file)}`;
export const DRIFT_LIST = 'https://www.baes.gv.at/zulassung/pflanzenschutzmittel/pflanzenschutzmittelregister/';

export type RegZone = { m: number; drift: string; use: string; kind: string };
export type RegInd = {
  nr: string; active: boolean; use: string[]; crops: string[]; pests: string[];
  rate: number | null; rateTxt: string; unit: string;   // Aufwand je ha, unit wie im Register (l/ha, kg/ha, g/ha, ml/ha)
  water: [number, number] | null; bbch: [string, string] | null; when: string[];
  max: string; interval: string; phi: string[]; kind: string[]; notes: string[];
};
export type RegData = {
  nr: string; name: string; at: string; state: string; expiry: string | null; sellOff: string | null; useBy: string | null;
  func: string[]; form: string; actives: { n: string; c: string; u: string }[];
  ghs: string[]; signal: string; h: string[]; buffers: { text: string; zones: RegZone[] }[]; notes: string[];
  pdf: string | null; ind: RegInd[];
};

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const num = (s: string | null | undefined) => { const v = parseFloat(String(s ?? '').replace(',', '.')); return isFinite(v) ? v : null; };
const real = (s: string | null | undefined) => !!s && !/^-+$/.test(s.trim());

async function get(path: string) {
  for (let i = 0; i < 6; i++) {
    const r = await fetch(API + path);
    if (r.status === 429) { await sleep(2000 * (i + 1)); continue; }   // zu viele Abfragen: kurz warten
    if (!r.ok) throw new Error('Register antwortet nicht (' + r.status + ')');
    return r.json();
  }
  throw new Error('Register ist gerade überlastet, bitte später nochmal');
}

/** Mittel nach Name oder Registernummer suchen */
export async function searchRegister(q: string): Promise<{ name: string; nr: string }[]> {
  const j = await get(`/suggest-tradename-regnr?searchString=${encodeURIComponent(q)}&page=1&size=30&terminatedProduct=false`);
  return (j.items ?? []).map((x: any) => ({ name:x.tradeName, nr:x.registrationNumber }));
}

function indication(x: any): RegInd {
  const ar = x.applicationRate?.[0] ?? {};
  const bb = (x.timeOfApplication ?? []).find((t: any) => t.fromBbch || t.toBbch);
  const wf = num(ar.waterVolumeFrom), wt = num(ar.waterVolumeTo);
  return {
    nr:x.indicationNr, active:x.activeIndication !== false, use:x.fieldOfUse ?? [],
    crops:(x.crop ?? []).map((c: any) => c.value), pests:(x.pest ?? []).map((c: any) => c.value),
    rate:num(ar.amount), rateTxt:[ar.amount, ar.unit].filter(Boolean).join(' ') + (ar.explanations ? ' (' + ar.explanations + ')' : ''), unit:ar.unit ?? '',
    water:wf != null ? [wf, wt ?? wf] : null, bbch:bb ? [bb.fromBbch || '', bb.toBbch || ''] : null,
    when:(x.timeOfApplication ?? []).flatMap((t: any) => t.text ?? []),
    max:(x.maxNumberOfApplications ?? '').trim(), interval:(x.timeIntervalInDays ?? []).filter(real).join(', '),
    phi:(x.preHarvestIntervalInDays ?? []).filter(real), kind:x.kindOfApplication ?? [],
    notes:[...(x.otherConditionsAndStatement ?? []), ...(x.additionalHazardAndSafetyStatement ?? []), ...(x.comment ?? [])]
      .map((s: any) => typeof s === 'string' ? s : s.wording ?? s.text ?? '').filter(Boolean)
  };
}

/** Alle Angaben zu einem Mittel holen; `step` meldet den Fortschritt */
export async function fetchRegister(nr: string, step: (txt: string) => void = () => {}): Promise<RegData> {
  step('Mittel');
  const d = await get('/' + encodeURIComponent(nr));
  await sleep(200); step('Kennzeichnung und Abstände');
  const c = (await get('/' + encodeURIComponent(nr) + '/classification')).classificationItem ?? {};
  const hz = c.hazardClassStatement ?? [], extra = c.additionalHazardAndSafetyStatement ?? [];
  const ind: RegInd[] = [];
  // Anwendungen sind durchnummeriert; die Liste selbst gibt das Register nur der eigenen Seite heraus
  for (let i = 1, miss = 0; i <= 300 && miss < 2; i++) {
    await sleep(200); step(`Anwendung ${i}`);
    const x = (await get(`/${encodeURIComponent(nr)}/indications/${i}`)).indication;
    if (x) { ind.push(indication(x)); miss = 0; } else miss++;
  }
  return {
    nr:d.registrationNumber, name:d.tradeName, at:new Date().toISOString().slice(0, 10), state:d.state?.name ?? '',
    expiry:d.expiryDate ?? null, sellOff:d.sellOffPeriod ?? null, useBy:d.useByPeriod ?? null,
    func:d.function ?? [], form:(d.formulationType ?? []).join(', '),
    actives:(d.activeSubstance ?? []).map((a: any) => ({ n:a.name, c:a.contentPure, u:a.contentPureUnit })),
    ghs:[...new Set<string>(hz.map((h: any) => h.pictogram).filter(Boolean))], signal:hz[0]?.signalWord ?? '',
    h:hz.map((h: any) => `${h.statement} ${h.wording}`),
    buffers:extra.filter((s: any) => s.bufferZone?.length).map((s: any) => ({ text:s.wording,
      zones:s.bufferZone.map((z: any) => ({ m:num(z.distanceInMeter) ?? 0, drift:z.driftReduction ?? '', use:z.fieldOfUse ?? '', kind:z.kindOfApplication ?? '' })) })),
    notes:extra.filter((s: any) => !s.bufferZone?.length).map((s: any) => s.wording),
    pdf:d.currentPdfDocument ?? null, ind
  };
}

// Register-Kulturen tragen EPPO-Codes, z. B. „Winterweichweizen (TRZAW)“. Dazu passende eigene Kulturen:
const EPPO: Record<string, string[]> = {
  WW:['TRZAW', 'TRZAX', 'TRZDW'], WG:['HORVW', 'HORVX'], WBG:['HORVW', 'HORVX'], SG:['HORVS', 'HORVX'], SBG:['HORVS', 'HORVX'], TR:['TTLWI', 'TTLSS', 'TTLSO'], RO:['SECCW', 'SECCE'],
  DI:['3SPEC', 'TRZSP'], HA:['AVESA', 'AVESS'], KM:['ZEAMX'], SM:['ZEAMX'], SO:['GLXMA'], EB:['PIBSX', 'PIBSA'], ZR:['BEAVA', 'BEAVS'],
  WR:['BRSNW', 'BRSNN'], SB:['HELAN'], KU:['CUUPG', 'CUUPE'], GL:['7GRAC', '1GRAF'],
  // Hartweizen: eigene Zulassungen (Triticum durum), nicht die des Weichweizens; Ackerbohne: Vicia faba. Dazu die Sammelbegriffe (Getreide, Leguminosen)
  WDU:['TRZDW', 'TRZDU'], SDU:['TRZDU'], AB:['VICFX']
};
// Sammelbegriffe im Register, die eine ganze Gruppe abdecken
const WORDS: Record<string, string[]> = {
  getr:['Getreide'], mais:['Mais'], raps:['Raps'], leg:['Körnerleguminosen', 'Leguminosen'], gl:['Grünland', 'Wiesen und Weiden']
};
/** Passt eine Register-Kultur zu einer eigenen Kultur? `winter` = Winterform (Wintergetreide usw.) */
export function cropMatches(cropId: string, grp: string, winter: boolean, reg: string) {
  const code = /\(([^)]+)\)\s*$/.exec(reg)?.[1];
  if (code && EPPO[cropId]?.includes(code)) return true;
  const name = reg.replace(/\s*\(.*$/, '').trim();
  return (WORDS[grp] ?? []).some(w => name === w || name === (winter ? 'Winter' : 'Sommer') + w.toLowerCase());
}

/** Anwendungen, die zu einer Kultur passen */
export const indFor = (r: RegData, cropId: string, grp: string, winter: boolean) =>
  r.ind.filter(i => i.active && i.crops.some(c => cropMatches(cropId, grp, winter, c)));

/** Menge im Register in die Einheit des Betriebsmittels umrechnen (l oder kg) */
export function toUnit(rate: number | null, regUnit: string): { v: number; u: string } | null {
  if (rate == null) return null;
  const u = regUnit.replace(/\/ha$/, '').trim();
  if (u === 'ml') return { v:rate / 1000, u:'l' };
  if (u === 'g') return { v:rate / 1000, u:'kg' };
  if (u === 'l' || u === 'kg') return { v:rate, u };
  return null;
}

/** Kurztexte für die bisherigen Felder Wartezeit und Auflagen */
export function summary(r: RegData) {
  const phi = [...new Set(r.ind.filter(i => i.active).flatMap(i => i.phi))];
  const zones = r.buffers.flatMap(b => b.zones).filter(z => z.m > 0);
  const best = new Map<string, number>();   // je Abdriftklasse der größte verlangte Abstand
  for (const z of zones) best.set(z.drift, Math.max(best.get(z.drift) ?? 0, z.m));
  const gew = [...best].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'de', { numeric:true })).map(([d, m]) => `${m} m${d ? ' (' + d + ')' : ''}`).join(' / ');
  return { waiting:phi.length ? phi.join(', ') + (phi.every(p => /^\d+$/.test(p)) ? ' Tage' : '') : null, conditions:gew ? 'Gewässerabstand ' + gew : null };
}
