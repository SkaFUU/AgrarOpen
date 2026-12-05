// Schnittstelle der Länderpakete. Die App kennt nur diese Bausteine – welches Land sie mit welchen Regeln füllt,
// steht im jeweiligen Paket (laender/at/ …). Fehlt ein Baustein, blendet die App den zugehörigen Bereich aus.
// Jede Regel nennt ihre Quelle (Merkblatt/Verordnung mit Stand), weil sich Vorschriften ändern.

// ---------- gemeinsame Begriffe ----------
/** Gehaltsklassen der Bodenuntersuchung (A sehr niedrig … E sehr hoch) */
export type Stufe = 'A' | 'B' | 'C' | 'D' | 'E';
export type Schwere = 'leicht' | 'mittel' | 'schwer';
/** Bodenprobe wie im Laborbefund (Einheiten legt das Land fest) */
export type Probe = { p?: number | null; k?: number | null; mg?: number | null; ph?: number | null; humus?: number | null; ton?: number | null; schwere?: Schwere | null; pw?: number | null };
/** Mischungskomponente einer Zwischenfrucht (Gewichts-%) */
export type Komp = { art: string; share: number };
/** Eine Arbeit, wie sie Regeln prüfen (Datum lokal YYYY-MM-DD…) */
export type Arbeit = { at: string; type: string; mineralN?: boolean };
/** Begrünung/Zwischenfrucht auf einem Schlag, angelegt im Antragsjahr `year` */
export type Begruenung = { variant: number | null; year: number; sown: string | null; ended?: string | null };
/** Für Prüfungen: Schlag mit Kultur je Erntejahr (als „Art“ im Sinn des Landes) */
export type Jahr = { art: string; winter: boolean; div: boolean; bio?: boolean };
export type Schlag = { id: string; name: string; ha: number; fs: string | null; jahre: Record<number, Jahr>; begr: Set<number> };
/** Ergebnis einer Prüfung: ok true = passt, false = nicht erfüllt, null = selbst prüfen */
export type Ergebnis = { id: string; titel: string; ok: boolean | null; text: string; schlaege?: string[] };
export type Quelle = { titel: string; stand: string; url?: string };

// ---------- Bausteine ----------
/** Bodenuntersuchung auswerten */
export type BodenRegeln = {
  quelle: Quelle;
  einheit: string;                                  // z. B. 'mg/1.000 g'
  schwereAusTon(ton: number): Schwere;
  stufeP(p: number, gruen?: boolean): Stufe;
  stufeK(k: number, s: Schwere, gruen?: boolean): Stufe;
  stufeMg(mg: number, s: Schwere): Stufe;
  stufeHumus(h: number, gruen?: boolean): 'A' | 'C' | 'E';
  humusZiel(s: Schwere): number;
  phText(ph: number): string;
  phZiel(s: Schwere, kultur?: 'tolerant' | 'uebrige' | 'gruen'): number;
  /** Empfehlung P₂O₅/K₂O in kg/ha für eine Kultur (null = kein Richtwert) */
  pkEmpfehlung(probe: Probe, cropId: string, grp: string, ertrag?: 0 | 1 | 2): { p?: { kg: number; why: string; st: Stufe }; k?: { kg: number; why: string; st: Stufe } } | null;
};

export type Art = { name: string; fam: string; ins: boolean; wh: boolean; v6?: boolean; getr?: boolean; tkg?: number };
export type Variante = { v: number; sow: string; end: string; partners: number; families: number; ins?: boolean; text: string };
/** Förderprogramm für Zwischenfrucht/Begrünung (Österreich: ÖPUL) */
export type BegruenungsRegeln = {
  quelle: Quelle;
  programm: string;                                 // Anzeige, z. B. 'ÖPUL'
  varianten: Variante[];
  arten: Art[];
  familien: Record<string, string>;
  art(name: string): Art | undefined;
  zeitraum(v: number, jahr: number, angebaut?: string | null): { sowBy: string; end: string } | null;
  pruefeMischung(k: Komp[]): { partners: number; families: number; ins: number; getr: number; ok: number[]; why: Record<number, string> };
  pruefeArbeit(b: Begruenung, a: Arbeit): string[];
  /** Mischung mit Leguminosen? null = keine Mischung eingetragen (oder keine Art bekannt) */
  mitLeguminosen?(k: Komp[]): boolean | null;
  fristen(b: Begruenung & { field: string }, heute: string): { kind: 'anbau' | 'antrag' | 'umbruch'; date: string; tage: number; field: string; variant: number }[];
};

/** Förder- und Konditionalitätsprüfung je Antragsjahr (Österreich: UBB, GLÖZ) */
export type FoerderPruefung = {
  quellen: Quelle[];
  titel: string;                                    // Reiter in den Berichten, z. B. 'ÖPUL / GLÖZ'
  /** Kultur der App → „Art“, wie sie die Regeln zählen */
  art(cropId: string, name: string): string;
  artName(k: string): string;
  pruefe(sl: Schlag[], y: number, lnHa?: number): Ergebnis[];
  anteile(sl: Schlag[], y: number): { A: number; sorted: [string, number][] };
};

/** Düngung, wie sie das Düngerecht prüft (je Schlag) */
export type Duengung = {
  at: string;                                       // YYYY-MM-DD…
  nHa: number;                                      // kg N je ha dieser Gabe
  form: 'leicht' | 'langsam' | 'ohne';              // Löslichkeit des Stickstoffs laut Recht
  flaeche: 'acker' | 'ackerfutter' | 'gruenland';
  kulturArt: string;                                // was steht (bzw. was angebaut wird) – „Art“ wie FoerderPruefung.art
  winterung: boolean;                               // im Herbst angebaut, Ernte nächstes Jahr
  angebaut?: string | null;                         // Anbaudatum der Kultur, wenn bekannt
  geerntet: boolean;                                // letzte Hauptfrucht dieses Jahres schon geerntet
  stabilisiert?: boolean;
  tonUeber15?: boolean;
};
/** Gesetzliche Düngevorgaben (Österreich: NAPV) */
export type DuengeRecht = {
  quelle: Quelle;
  titel: string;
  /** Warnungen zu einer Gabe (leer = passt) */
  pruefe(d: Duengung): string[];
  /** Löslichkeit eines Düngers laut Recht (aus Art und Name des Mittels) */
  form(p: { organic: boolean; n: number; name: string; unit: string }): Duengung['form'];
  /** Höchstmenge Stickstoff aus Wirtschaftsdünger im Betriebsschnitt (kg N/ha und Jahr) */
  wirtschaftsduengerMax: number;
  /** Betriebsbezogene Aufzeichnung je Kalenderjahr (Österreich: NAPV § 8) */
  aufzeichnung?: {
    quelle: Quelle;
    /** abschließen bis (MM-TT im Folgejahr) */
    frist: string;
    aufbewahrungJahre: number;
    /** befreit? Grund oder null. ln = LN ohne Almen/Gemeinschaftsweiden, gemuese = ha Gemüse, gruenAckerfutter = ha Dauergrünland + Ackerfutter */
    befreit(b: { ln: number; gemuese: number; gruenAckerfutter: number }): string | null;
  };
  /**
   * Verbotszeiträume als Termine im Jahr (für „Heute zu tun“ → Fristen): beginnt/endet am Tag `tag` (MM-TT).
   * Nur die Termine, die auch `pruefe` verwendet – keine eigene Regel.
   */
  verbote?: Verbot[];
};
/** Ein Termin eines Verbotszeitraums: art 'beginn' = ab diesem Tag verboten, 'ende' = ab diesem Tag wieder erlaubt */
export type Verbot = { id: string; tag: string; art: 'beginn' | 'ende'; text: string; par: string };

/** Ertragsbereich einer Ertragslage in t/ha (von null = „unter bis“, bis null = „über von“) mit Obergrenze kg jahreswirksamer N/ha */
export type ErtragsStufe = { von: number | null; bis: number | null; kgN: number };
/**
 * Obergrenze einer Ackerkultur. stufen: je Ertragslage (Index wie NRegeln.stufen), null = für diese Ertragslage nicht festgelegt;
 * zweit: zweiter Ertragsbereich bei gleicher Obergrenze (z. B. Weizen ≥ 14 % Rohprotein). fest: Werte ohne Ertragslage (Varianten).
 */
export type NObergrenze =
  | { art: 'stufen'; zeile: string; stufen: (ErtragsStufe | null)[]; zweit?: { zeile: string; kurz: string; stufen: (ErtragsStufe | null)[] }; fm?: boolean }
  | { art: 'fest'; zeile: string; varianten: { name: string; kgN: number }[] };
/**
 * Art eines organischen Düngers für den jahreswirksamen Stickstoff: Ausbringungsverlust und Faktor der Jahreswirksamkeit.
 * wirtschaftsduenger: zählt zur Höchstmenge aus Wirtschaftsdünger und in der Aufzeichnung als Wirtschaftsdünger (sonst „organischer Dünger“).
 * selbst: Faktor steht nicht in der Rechtsquelle – jahreswirksamen Anteil selbst eintragen (Fachliteratur).
 * alt: frühere, nicht eindeutige Art – nicht mehr wählbar; zählt vorsichtig als Wirtschaftsdünger, bis eine Art festgelegt ist.
 */
export type WdArtN = { id: string; name: string; verlust: number; faktor: number | null; annahme?: string; wirtschaftsduenger: boolean; selbst?: boolean; alt?: boolean };
/** Stickstoff-Obergrenzen Acker, Vorfruchtwirkung und Jahreswirksamkeit (Österreich: NAPV Anlage 3, § 1 Abs. 2 Z 12) */
export type NRegeln = {
  quelle: Quelle;
  /** Namen der Ertragslagen, z. B. niedrig … hoch 3 */
  stufen: string[];
  /** ab dieser Ertragslage (Index) muss die Erntemenge mit Beleg aufgezeichnet werden („höher als mittel“) */
  ueberMittelAb: number;
  /** Hinweis, wann die Erntemenge mit Beleg aufzuzeichnen ist (mit Fundstelle) */
  ernteBeleg: string;
  /** wie die Ertragslage einzustufen ist (Kurzfassung mit Fundstelle) */
  einstufung: string;
  /** Kultur der App → Obergrenze (null = nicht in der Tabelle: Wert aus Fachliteratur ableiten).
   *  zuordnung: bei eigenen Kulturen die gewählte Tabellenzeile (zuordnungen[].id), sonst ohne */
  obergrenze(cropId: string, zuordnung?: string | null): NObergrenze | null;
  /** Abzug für die Vorfrucht (Kultur der App) in kg N/ha und Tabellenzeile; null = keine Zeile in der Tabelle */
  vorfrucht(cropId: string, zuordnung?: string | null): { kgN: number; zeile: string } | null;
  /** Auswahl für eigene Kulturen: Zeilen der Tabelle (id → Name), dazu „keine“ */
  zuordnungen?: { id: string; zeile: string }[];
  /** Vorschlag einer Zeile nach dem Namen einer eigenen Kultur (nur Vorschlag, nie stillschweigend gesetzt) */
  vorschlagZuordnung?(name: string, winter: boolean): string | null;
  /** Zwischenfrucht vor der Kultur: Leguminosen über der Schwelle? genutzt? (null = noch offen). null = keine Tabellenzeile */
  zwischenfrucht?(leg: boolean | null, genutzt: boolean | null): { kgN: number; zeile: string; offen?: 'leg' | 'nutzung' };
  /** Obergrenze für die Zwischenfrucht selbst (mit/ohne Leguminosen); leg null = unbekannt → die strengere Zeile mit offen */
  zwischenfruchtMax?(leg: boolean | null): { kgN: number; zeile: string; offen?: boolean };
  /** Hinweis-Text, warum Dünger auf eine ungenutzte Zwischenfrucht der Folgekultur angerechnet wird (mit Fundstelle) */
  zfDuengerAnrechnen?: string;
  /** Arten von Wirtschaftsdünger; faktor null = hängt von der Tierart ab (tierFaktor) */
  wd: WdArtN[];
  /** Faktor je überwiegender Tierart (z. B. Biogasgülle) */
  tierFaktor: { id: string; name: string; wie: string }[];
  /** jahreswirksamer Anteil des Stickstoffs (nach Stall- und Lagerverlust); null = Art unbekannt */
  jahreswirksam(art: string, tier?: string | null): number | null;
};

/** Phosphor-Mindeststandard (Österreich: Konditionalität GLÖZ 10) */
export type PhosphorRegel = {
  quelle: Quelle;
  /** zusätzlicher mineralischer P über dieser Menge je ha braucht eine Bodenuntersuchung als Bedarfsnachweis */
  schwelle: number;
  einheit: string;                                  // z. B. 'kg P₂O₅/ha'
  /** Bodenprobe höchstens so alt (Jahre) */
  probeMaxJahre: number;
  /** Zeitraum, in dem die Gaben zusammengezählt werden */
  zeitraum: string;
  text: string;
};

/** Biologische Landwirtschaft: Umstellung, Fruchtfolge, Betriebsmittel. Fehlt der Baustein, blendet die App alles zu Bio aus. */
export type BioStand = 'konv' | 'umst1' | 'umst2' | 'umst3' | 'bio';
export type Flaechenart = 'acker' | 'gruenland' | 'dauer';
export type BioRegeln = {
  quellen: Quelle[];
  /** Umstellungszeit in Jahren je Flächenart */
  umstellungJahre(f: Flaechenart): number;
  /** Stand eines Schlags an einem Tag (YYYY-MM-DD), bei Umstellung mit dem Tag, ab dem er Bio ist */
  stand(art: 'konv' | 'umst' | 'bio', beginn: string | null, f: Flaechenart, tag: string): { stand: BioStand; bioAb: string | null };
  standName(s: BioStand): string;
  /** mineralischer (synthetischer) Stickstoff ist auf Bio- und Umstellungsflächen nicht erlaubt */
  mineralNVerboten: boolean;
  /** Fruchtfolge auf Acker: Leguminosen als Haupt- oder Zwischenfrucht innerhalb von `jahre` Jahren (Fachhinweis) */
  leguminosen: { jahre: number; pruefe(hatLeguminose: (jahr: number) => boolean, bisJahr: number): string | null };
  /** ÖPUL: Bio-Maßnahme und UBB gleichzeitig? (Hinweistext für die Förderprüfung, null = kein Konflikt geregelt) */
  ubbHinweis: string | null;
};

/** Tierhaltung (Wirtschaftsdünger-Basis): Stickstoffanfall, Lagerraum, Höchstmenge. Fehlt der Baustein, blendet die App Tiere aus. */
export type WdLagerArt = 'guelle' | 'jauche' | 'festmist';
export type TierArt = {
  /** fester Schlüssel (steht in der Datenbank, darf sich nie ändern) */
  id: string;
  gruppe: string;                                   // z. B. 'Rinder'
  name: string;                                     // Bezeichnung wie in der Rechtsquelle
  /** Haltungs-/Entmistungssystem, wenn die Quelle danach unterscheidet */
  haltung?: string;
  /** kg N je Tierplatz und Jahr nach Abzug der Stall- und Lagerverluste */
  nJahr: number;
  /** anfallende Wirtschaftsdüngermenge je Tierplatz für 6 Monate (m³) je Lagerart; fehlt = kein Wert in der Quelle */
  lager6?: Partial<Record<WdLagerArt, number>>;
  /** Raufutterverzehrende Großvieheinheit je Tier (nur wo amtlich festgelegt) */
  rgve?: number;
  /** Fundstelle zum Zitieren, z. B. 'NAPV Anlage 4, Rinder, Zeile 3' */
  zeile: string;
};
export type LagerBedarf = { art: WdLagerArt; m3: number; vorhandenM3: number; monateNoetig: number; monateVorhanden: number | null; ok: boolean | null; text: string };
export type TierRegeln = {
  quellen: Quelle[];
  arten: TierArt[];
  /** N-Anfall des Betriebs kg/Jahr aus durchschnittlichen Tierplätzen */
  nAnfall(b: { art: TierArt; plaetze: number }[]): number;
  /** Lagerraum: Bedarf und vorhandene Monate je Lagerart; nachweis = Lagerraum über Kooperation/Güllebank/Biogas nachgewiesen, feldmiete = Stallmist auf Feldmieten */
  lager(b: { art: TierArt; plaetze: number; weideMonate: number }[], vorhanden: Partial<Record<WdLagerArt, number>>, nachweis?: boolean, feldmiete?: boolean): LagerBedarf[];
  /** Mindest-Lagerdauer in Monaten (Anzeige/Nachschlagewerk) */
  lagerMonate: { regel: number; mitNachweis: number; festmistKlein: { bisKgN: number; monate: number } };
  /** Höchstmenge N aus Wirtschaftsdünger (kg N je ha und Jahr): welche Menge zählt, Quelle */
  hoechstmenge: { kgHa: number; text: string; rechne(b: { anfall: number; abgabe: number; uebernahme: number; ausgebracht: number }): number;
    /** Die Rechnung ist nur eine Näherung der Rechtsgrundlage: Hinweistext und Eintrag im Nachschlagewerk (ⓘ Warum?) */
    naeherung?: { text: string; warum: string } };
  /** Quelle der RGVE-Werte (nur wenn amtlich vorhanden) */
  rgveQuelle?: Quelle;
};

/**
 * Gerätetyp-Vorlage: ein Gerät in Sekunden anlegen (Einrichten → Maschinen). Keine Modell-Datenbank – nur Typ, Arbeitsart
 * und ein öffentlicher Vergleichspreis. Der Preis gilt für das Gespann (Traktor + Gerät): beim Lohnunternehmer als Preis je ha,
 * beim eigenen Gerät nur als Vergleich (sonst wäre der Traktor doppelt gerechnet).
 */
export type GeraetVorlage = {
  id: string;
  name: string;                                     // Vorschlag für den Namen, z. B. 'Grubber'
  arten: string[];                                  // Arbeitsarten der App: dueng, psm, saat, boden, ernte, sonst
  symbol: string;                                   // Symbol (Icon-Name)
  /** Eintrag in der Quelle mit Preis je ha (netto) */
  richtwert: { name: string; eurHa: number };
  /** meist vom Lohnunternehmer (Mähdrescher, Häcksler …) – Startwert des Lohn-Schalters */
  lohn: boolean;
  /** typische Arbeitsbreite in m – nur, wenn die Quelle sie nennt */
  breiteM?: number;
};
export type GeraeteVorlagen = { quelle: Quelle; vorlagen: GeraetVorlage[] };

/** Eintrag im Nachschlagewerk „Auflagen“: eigene Kurzfassung (keine kopierten Texte) mit Quelle, Stand und offiziellem Link */
export type Auflage = { id: string; thema: string; gilt: 'alle' | 'bio' | 'konv'; text: string; quelle: string; stand: string; url: string; stichworte?: string };

export type Land = {
  code: string;                                     // ISO, z. B. 'AT'
  name: string;
  boden?: BodenRegeln;
  begruenung?: BegruenungsRegeln;
  foerderung?: FoerderPruefung;
  duengeRecht?: DuengeRecht;
  /** Stickstoff-Obergrenzen je Kultur und Ertragslage; fehlt der Baustein, gibt es keinen Düngebedarf */
  nRegeln?: NRegeln;
  bio?: BioRegeln;
  auflagen?: Auflage[];
  phosphor?: PhosphorRegel;
  tierhaltung?: TierRegeln;
  /** Gerätetyp-Vorlagen zum Anlegen; fehlt der Baustein, gibt es nur das leere Formular */
  geraete?: GeraeteVorlagen;
};
