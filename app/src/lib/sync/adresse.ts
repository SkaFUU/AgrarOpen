/**
 * Adresse des Hof-Servers so, wie sie eingetippt wurde, in die Form bringen, mit der die App arbeitet.
 * Handys schreiben das erste Zeichen gern groß („Https://…“): Nur der Schema-Teil wird kleingeschrieben,
 * der Rest bleibt, wie er ist. Ohne Schema gilt https://. Schrägstriche am Ende fallen weg.
 */
export function hofAdresse(eingabe: string): string {
  let u = eingabe.trim().replace(/\/+$/, '');
  const m = /^(https?):\/\//i.exec(u);
  if (m) u = m[1].toLowerCase() + u.slice(m[1].length);
  else u = 'https://' + u;
  return u;
}

/** Eingabe-Attribute für Adress- und Code-Felder: keine Großschreibung, keine Autokorrektur, keine Rechtschreibprüfung */
export const ADRESS_FELD = { autocapitalize:'off', autocorrect:'off', spellcheck:false, inputmode:'url', autocomplete:'off' } as const;
