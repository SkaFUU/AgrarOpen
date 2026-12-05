// Saatstärke und Tausendkorngewicht

export type SeedInput = { k: number; tkg: number; kf: number; rw?: number };
export type SeedResult = { kgha: number; kha: number; ein: number | null; abst: number | null };

/** kg/ha = keimfähige Körner/m² × TKG (g) / Keimfähigkeit (%); bei Einzelkorn zusätzlich Einheiten/ha und Abstand in der Reihe (cm). */
export function seedCalc(s: SeedInput, kornJeEinheit?: number): SeedResult {
  const kha = s.k * 10000;
  return {
    kgha: s.k * s.tkg / s.kf,
    kha,
    ein: kornJeEinheit ? kha / kornJeEinheit : null,
    abst: s.rw ? 10000 / (s.k * s.rw) : null
  };
}

/** Sollmenge (kg) der Abdrehprobe für eine Teilfläche (ha). */
export const abdrehMenge = (kgha: number, flaeche: number) => kgha * flaeche;

export type TkgResult = { tkg: number; proben: number; abweichung: number | null } | null;
/** TKG aus gewogenen Proben mit je `koerner` Körnern. Abweichung = (max − min) / Mittel in %. */
export function tkgAusProben(gewichte: number[], koerner: number): TkgResult {
  const w = gewichte.filter(x => x > 0);
  if (!w.length || koerner <= 0) return null;
  const mittel = w.reduce((a, b) => a + b, 0) / w.length;
  return { tkg:mittel / koerner * 1000, proben:w.length, abweichung:w.length > 1 ? (Math.max(...w) - Math.min(...w)) / mittel * 100 : null };
}

/** Keimfähigkeit (%) aus Keimprobe; null wenn die Eingabe nicht stimmt. */
export const keimfaehigkeit = (ausgelegt: number, gekeimt: number) =>
  ausgelegt > 0 && gekeimt >= 0 && gekeimt <= ausgelegt ? gekeimt / ausgelegt * 100 : null;
