// Datenbank-Aufbau. Jede Stufe läuft genau einmal (PRAGMA user_version zählt mit).
// Neue Spalten/Tabellen immer als NEUE Stufe hinten anhängen, alte Stufen nie ändern –
// sonst passen bestehende Datenbanken auf den Geräten nicht mehr.
//
// Jede Tabelle hat `updated` (Zeitpunkt der letzten Änderung) und `deleted` (0/1) –
// das braucht der Abgleich mit dem Hof-Server. Die Datei lädt auch der Server (daher die .ts-Endung beim Import).
import { syncMigration, syncTriggers } from '../sync/core.ts';
import { werteSql } from '../core/werte.ts';

// Stufe 6 legte einen Spritpreis-Verlauf an. Spritpreise sind seit 0.1.29 gestrichen, kein Ersatz geplant; die Tabelle bleibt,
// weil alte Stufen nie geändert werden (sie wird nicht mehr gelesen oder beschrieben).
const PRICE_TABLE = `
  CREATE TABLE fuel_price (
    st      INTEGER NOT NULL,
    fuel    TEXT NOT NULL,
    t       TEXT NOT NULL,
    price   REAL NOT NULL,
    until   TEXT NOT NULL,
    updated TEXT, deleted INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (st, fuel, t)
  );
  CREATE INDEX fuel_price_st ON fuel_price (st, fuel, until);`;

export const MIGRATIONS: string[] = [
  /* Stufe 1: Grundaufbau */ `
  CREATE TABLE setting (
    key     TEXT PRIMARY KEY,
    value   TEXT                         -- JSON
  );

  CREATE TABLE crop (                    -- Kulturen (Katalog des Länderpakets + eigene)
    id      TEXT PRIMARY KEY,            -- z. B. WW, KM oder X… für eigene
    name    TEXT NOT NULL,
    short   TEXT,
    color   TEXT,
    grp     TEXT,                        -- Gruppe für Fruchtfolgeregeln: getr, mais, leg, …
    winter  INTEGER NOT NULL DEFAULT 0,
    price   REAL,                        -- €/t zum Rechnen
    own     INTEGER NOT NULL DEFAULT 0,  -- selbst angelegt
    active  INTEGER NOT NULL DEFAULT 1,  -- steht zur Auswahl
    cfg     TEXT,                        -- JSON: Saat-Vorgaben, Ertragsvorschläge …
    updated TEXT, deleted INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE field (                   -- Schläge
    id      TEXT PRIMARY KEY,
    name    TEXT NOT NULL,
    ha      REAL NOT NULL,
    nr      TEXT,                        -- Feldstück/Schlag laut AMA
    geom    TEXT,                        -- GeoJSON-Polygon (WGS84)
    cur_crop TEXT,                       -- was gerade am Feld steht
    hidden  INTEGER NOT NULL DEFAULT 0,
    updated TEXT, deleted INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE rotation (                -- Fruchtfolge: Kultur je Schlag und Erntejahr
    field_id TEXT NOT NULL,
    year     INTEGER NOT NULL,
    crop_id  TEXT NOT NULL,
    yield_level INTEGER,                 -- gewählte Ertragslage (Düngebedarf)
    updated TEXT, deleted INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (field_id, year)
  );

  CREATE TABLE machine (                 -- Traktoren
    id      TEXT PRIMARY KEY,
    name    TEXT NOT NULL,
    note    TEXT,
    cost_h  REAL,                        -- €/Std.
    calc    TEXT,                        -- JSON: Eingaben des Kostenrechners
    hidden  INTEGER NOT NULL DEFAULT 0,
    updated TEXT, deleted INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE tool (                    -- Geräte
    id      TEXT PRIMARY KEY,
    name    TEXT NOT NULL,
    types   TEXT NOT NULL,               -- JSON-Liste der Arbeitsarten
    ha_h    REAL,                        -- Flächenleistung ha/Std.
    cost_ha REAL,                        -- €/ha
    contractor INTEGER NOT NULL DEFAULT 0, -- Lohnunternehmer
    sample_ha REAL,                      -- Fläche der Abdrehprobe
    settings TEXT,                       -- JSON: Einstellung je Kultur (Dosierung, Reihenweite, Tiefe)
    calc    TEXT,
    hidden  INTEGER NOT NULL DEFAULT 0,
    updated TEXT, deleted INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE product (                 -- Betriebsmittel
    id      TEXT PRIMARY KEY,
    kind    TEXT NOT NULL CHECK (kind IN ('dueng', 'saat', 'psm')),
    name    TEXT NOT NULL,
    unit    TEXT NOT NULL,               -- kg, t, l, m³, Einh.
    price   REAL,                        -- € je Einheit
    stock   REAL,                        -- NULL = kein Lager führen
    low     REAL,                        -- Hinweis, wenn Lager darunter
    n       REAL, p REAL, k REAL,        -- kg Nährstoff je Einheit
    organic INTEGER NOT NULL DEFAULT 0,
    n_eff   REAL,                        -- anrechenbarer Anteil bei Wirtschaftsdünger
    crop_id TEXT,                        -- Saatgut: für welche Kultur
    reg_nr  TEXT, waiting TEXT, conditions TEXT,  -- Pflanzenschutz
    presets TEXT,                        -- JSON: Mengen-Vorschläge je ha
    active_lot TEXT,
    hidden  INTEGER NOT NULL DEFAULT 0,
    updated TEXT, deleted INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE seed_lot (                -- Saatgut-Partien
    id      TEXT PRIMARY KEY,
    product_id TEXT NOT NULL,
    name    TEXT,
    year    INTEGER,
    tkg     REAL,
    germ    REAL,                        -- Keimfähigkeit %
    source  TEXT,                        -- gewogen, Etikett, Labor
    updated TEXT, deleted INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE template (                -- Arbeitsvorlagen
    id      TEXT PRIMARY KEY,
    name    TEXT NOT NULL,
    type    TEXT NOT NULL,               -- dueng, psm, saat, boden, ernte, sonst
    machine_id TEXT, tool_id TEXT, product_id TEXT,
    rate    REAL, water REAL, bbch TEXT, yield REAL,
    updated TEXT, deleted INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE plan (                    -- Aufträge (am PC geplant)
    id      TEXT PRIMARY KEY,
    template_id TEXT NOT NULL,
    date    TEXT,
    note    TEXT,
    product_id TEXT, rate REAL,          -- abweichend von der Vorlage
    fields  TEXT NOT NULL,               -- JSON-Liste der Schläge
    updated TEXT, deleted INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE measure (                 -- Maßnahmen = Arbeitstagebuch
    id      TEXT PRIMARY KEY,
    at      TEXT NOT NULL,               -- Datum/Uhrzeit (lokal, YYYY-MM-DDTHH:MM)
    type    TEXT NOT NULL,
    name    TEXT,
    template_id TEXT, machine_id TEXT, tool_id TEXT, product_id TEXT,
    rate    REAL, water REAL, bbch TEXT, yield REAL,
    person  TEXT,
    note    TEXT,
    seed    TEXT,                        -- JSON: Saatstärke, TKG, Partie, Sämaschine
    weather TEXT,                        -- JSON: Wetter beim Eintragen (später)
    updated TEXT, deleted INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE measure_field (           -- auf welchen Schlägen, mit welcher Kultur und Fläche
    measure_id TEXT NOT NULL,
    field_id   TEXT NOT NULL,
    crop_id    TEXT,
    ha         REAL NOT NULL,            -- Fläche zum Zeitpunkt der Arbeit
    PRIMARY KEY (measure_id, field_id)
  );

  CREATE INDEX measure_at ON measure (at);
  CREATE INDEX measure_field_field ON measure_field (field_id);
  `,
  /* Stufe 2: Arbeitsstunden von Hand (z. B. Traktor ohne Gerät) */ `
  ALTER TABLE measure ADD COLUMN hours REAL;
  `,
  /* Stufe 3: Fotos vom Feld (verkleinertes JPEG + Vorschaubild) */ `
  CREATE TABLE photo (
    id       TEXT PRIMARY KEY,
    field_id TEXT,
    measure_id TEXT,
    at       TEXT NOT NULL,              -- Aufnahmezeit (lokal)
    lat REAL, lon REAL,                  -- Standort beim Aufnehmen, wenn bekannt
    note     TEXT,
    img      BLOB,                       -- JPEG, längste Seite 1600 px
    thumb    BLOB,                       -- JPEG, 320 px
    updated TEXT, deleted INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX photo_field ON photo (field_id);
  `,
  /* Stufe 4: Angaben aus dem Pflanzenschutzmittelregister (JSON, für offline) */ `
  ALTER TABLE product ADD COLUMN reg TEXT;
  `,
  /* Stufe 5: Abgleich mit dem Hof-Server (Merkliste, Zeitstempel per Trigger) */
  syncMigration(),
  /* Stufe 6: Spritpreis-Verlauf (seit 0.1.29 unbenutzt) */
  PRICE_TABLE + syncTriggers('fuel_price'),
  /* Stufe 7: wer eine Arbeit eingetragen hat (Name und Gerät beim Hof-Server; ohne Server leer) */ `
  ALTER TABLE measure ADD COLUMN entered_by TEXT;
  ALTER TABLE measure ADD COLUMN entered_dev TEXT;
  `,
  /* Stufe 8: Saatgut-Kategorie und Sorte. Partie: basis | z1 | z2 | nachbau | handel | mix, dazu bei Nachbau Kosten je kg
     (Reinigen/Beizen, Nachbaugebühr). Fruchtfolge: Sorte/Kategorie von Hand für Jahre ohne Säen-Arbeit in der App */ `
  ALTER TABLE seed_lot ADD COLUMN cat TEXT;
  ALTER TABLE seed_lot ADD COLUMN variety TEXT;
  ALTER TABLE seed_lot ADD COLUMN clean REAL;
  ALTER TABLE seed_lot ADD COLUMN fee REAL;
  ALTER TABLE rotation ADD COLUMN variety TEXT;
  ALTER TABLE rotation ADD COLUMN seed_cat TEXT;
  `,
  /* Stufe 9: Zwischenfrucht/Begrünung. Mischung beim Saatgut (JSON-Liste { art, share } in Gewichts-%), Begrünung je Schlag und
     Antragsjahr (= Jahr der Anlage, steht zwischen der Ernte dieses Jahres und der nächsten Hauptfrucht) mit ÖPUL-Variante */ `
  ALTER TABLE product ADD COLUMN mix TEXT;
  CREATE TABLE cover (
    id       TEXT PRIMARY KEY,
    field_id TEXT NOT NULL,
    year     INTEGER NOT NULL,           -- Antragsjahr (Anlage)
    variant  INTEGER,                    -- ÖPUL-Variante 1–7, NULL = ohne ÖPUL
    product_id TEXT, rate REAL,          -- Mischung/Saatgut und kg je ha
    sown     TEXT,                       -- angelegt am (YYYY-MM-DD)
    ended    TEXT,                       -- umgebrochen am
    note     TEXT,
    updated TEXT, deleted INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX cover_field ON cover (field_id, year);
  ` + syncTriggers('cover'),
  /* Stufe 10: Bodenproben (Werte in mg je 1.000 g Feinboden wie im Laborbefund; eine Probe kann für mehrere Schläge gelten) */ `
  CREATE TABLE soil (
    id      TEXT PRIMARY KEY,
    at      TEXT NOT NULL,               -- Probenahme (YYYY-MM-DD)
    fields  TEXT NOT NULL,               -- JSON-Liste der Schläge
    lab     TEXT,
    ph REAL, p REAL, k REAL, mg REAL,    -- pH (CaCl₂), P und K (CAL), Mg (CaCl₂)
    humus REAL, ton REAL,                -- %, Tongehalt %
    schwere TEXT,                        -- leicht | mittel | schwer (wenn kein Tongehalt bekannt)
    kalk REAL,                           -- Kalkbedarf laut Labor in t CaO je ha
    pw REAL,                             -- wasserlöslicher Phosphor (mg P/1.000 g), wenn untersucht
    note TEXT,
    updated TEXT, deleted INTEGER NOT NULL DEFAULT 0
  );
  ` + syncTriggers('soil'),
  /* Stufe 11: Codes aus dem Mehrfachantrag je Schlag und Jahr (z. B. DIV = Biodiversitätsfläche, MS, GI), für die ÖPUL-Prüfung */ `
  ALTER TABLE rotation ADD COLUMN codes TEXT;
  `,
  /* Stufe 12: Wirtschaftsweise (Bio). Je Schlag ab einem Erntejahr: konv | umst | bio, bei Umstellung der Beginn –
     Umstellungsstufe und Bio-Datum rechnet die App mit den Regeln des Länderpakets. Kein Eintrag = konventionell.
     Betriebsmittel: „für Bio zugelassen“ setzt der Nutzer selbst (mit Quelle); Herkunft bei organischen Düngern und
     Saatgut-Partien, Ausnahmegenehmigung für konventionelles Saatgut; bei der Arbeit bestätigte Warnungen mit Begründung */ `
  CREATE TABLE ww (
    field_id TEXT NOT NULL,
    year     INTEGER NOT NULL,           -- gilt ab diesem Erntejahr
    art      TEXT NOT NULL,              -- konv | umst | bio
    beginn   TEXT,                       -- Umstellungsbeginn (YYYY-MM-DD)
    updated TEXT, deleted INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (field_id, year)
  );
  ALTER TABLE product ADD COLUMN bio INTEGER;      -- 1 = für Bio zugelassen (vom Nutzer gesetzt)
  ALTER TABLE product ADD COLUMN bio_src TEXT;     -- Quelle, z. B. InfoXgen-Eintrag oder Link
  ALTER TABLE product ADD COLUMN herkunft TEXT;    -- organische Dünger: bio | konv
  ALTER TABLE seed_lot ADD COLUMN herkunft TEXT;   -- bio | umst | konv
  ALTER TABLE seed_lot ADD COLUMN ausnahme TEXT;   -- JSON { nr, datum }: Genehmigung für konventionelles Saatgut
  ALTER TABLE measure ADD COLUMN bio_ok TEXT;      -- JSON [{ text, grund }]: bestätigte Bio-Warnungen
  ` + syncTriggers('ww'),
  /* Stufe 13: Zukauf von Betriebsmitteln (Bio-Aufzeichnung: Kauf, Art, Menge; Lager). Eine Buchung erhöht product.stock,
     Löschen (deleted = 1) bucht zurück */ `
  CREATE TABLE zukauf (
    id         TEXT PRIMARY KEY,
    at         TEXT NOT NULL,            -- Datum (YYYY-MM-DD)
    product_id TEXT NOT NULL,
    lot_id     TEXT,                     -- Saatgut-Partie, wenn bekannt
    menge      REAL NOT NULL,            -- in der Einheit des Betriebsmittels
    lieferant  TEXT,
    beleg      TEXT,                     -- Rechnungs- oder Lieferschein-Nr.
    bio_zert   INTEGER,                  -- 1 = Bio-Zertifikat des Lieferanten liegt vor
    note       TEXT,
    updated TEXT, deleted INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX zukauf_product ON zukauf (product_id, at);
  ` + syncTriggers('zukauf'),
  /* Stufe 14: Tierhaltung (Wirtschaftsdünger-Basis, kein Herdenmanagement). Bestand je Jahr als durchschnittliche Tierplätze
     je Tierart/Haltung (Schlüssel aus dem Länderpaket, Österreich: NAPV Anlage 4), Lager für Wirtschaftsdünger, Abgaben an
     andere Betriebe. Übernahme = Zukauf (Stufe 13) eines Betriebsmittels mit wd_fremd = 1 */ `
  CREATE TABLE tier_bestand (
    id           TEXT PRIMARY KEY,
    year         INTEGER NOT NULL,       -- Kalenderjahr
    art          TEXT NOT NULL,          -- Tierart und Haltung (Schlüssel im Länderpaket)
    plaetze      REAL NOT NULL,          -- durchschnittlich belegte Tierplätze im Jahr
    weide_monate REAL,                   -- Monate ohne Stallhaltung zwischen 1. Oktober und 1. April
    note TEXT,
    updated TEXT, deleted INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX tier_bestand_year ON tier_bestand (year);
  CREATE TABLE wd_lager (
    id      TEXT PRIMARY KEY,
    name    TEXT NOT NULL,
    art     TEXT NOT NULL,               -- guelle | jauche | festmist
    volumen REAL,                        -- nutzbares Volumen m³ (Gülle, Jauche)
    flaeche REAL,                        -- Festmist: Fläche m² …
    hoehe   REAL,                        -- … × Stapelhöhe m
    note TEXT,
    updated TEXT, deleted INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE wd_abgabe (
    id     TEXT PRIMARY KEY,
    at     TEXT NOT NULL,                -- Datum (YYYY-MM-DD)
    an     TEXT,                         -- abnehmender Betrieb
    art    TEXT,                         -- guelle | jauche | festmist | sonst
    menge  REAL,                         -- Menge (Einheit in einheit)
    einheit TEXT,                        -- m³ | t
    n_kg   REAL NOT NULL,                -- kg N nach Stall- und Lagerverlust
    beleg  TEXT,
    note TEXT,
    updated TEXT, deleted INTEGER NOT NULL DEFAULT 0
  );
  ALTER TABLE product ADD COLUMN wd_fremd INTEGER;   -- 1 = Wirtschaftsdünger von einem anderen Betrieb (Zukauf = Übernahme)
  ` + syncTriggers('tier_bestand') + syncTriggers('wd_lager') + syncTriggers('wd_abgabe'),
  /* Stufe 15: Stickstoff nach NAPV Anlage 3. Futter- und Braugerste getrennt (eigene Obergrenzen): Braugerste als Katalog-Kultur nachtragen
     (nicht aktiv), Gerste heißt jetzt Futtergerste – nur wenn der Name noch der alte ist. Werte hier fest, nie aus dem Katalog lesen.
     Nur in bestehenden Datenbanken (Katalog schon da): eine neue bekommt den Katalog gleich danach aus dem Länderpaket. */ `
  INSERT OR IGNORE INTO crop (id, name, short, color, grp, winter, price, own, active, cfg)
    SELECT 'WBG', 'Winterbraugerste', 'W-Braug.', '#cdb35e', 'getr', 1, 180, 0, 0, '{"k":320,"kpm":[280,320,360],"tkg":48,"kf":95,"rw":12.5,"td":3,"yld":[6,7,8,9]}'
    WHERE EXISTS (SELECT 1 FROM crop)
    UNION ALL
    SELECT 'SBG', 'Sommerbraugerste', 'S-Braug.', '#bda65a', 'getr', 0, 190, 0, 0, '{"k":330,"kpm":[300,330,360],"tkg":46,"kf":95,"rw":12.5,"td":3,"yld":[4,5,6,7]}'
    WHERE EXISTS (SELECT 1 FROM crop);
  UPDATE crop SET name = 'Winterfuttergerste' WHERE id = 'WG' AND name = 'Wintergerste';
  UPDATE crop SET name = 'Sommerfuttergerste' WHERE id = 'SG' AND name = 'Sommergerste';
  -- Ertragslage 0–4 (niedrig … hoch 3). yield_level bleibt 0–3: ältere Apps lesen damit eine Tabelle mit 4 Zeilen.
  -- Gilt nur, solange min(ertragslage, 3) = yield_level (ändert eine ältere App die Stufe, zählt deren Wahl) – core/ertragslage.ts
  ALTER TABLE rotation ADD COLUMN ertragslage INTEGER;
  -- Ernte: Wiegeschein-/Lieferschein-Nr. oder Silo-Kubatur (NAPV § 8 Abs. 1 Z 6 bei Düngung über „mittel“)
  ALTER TABLE measure ADD COLUMN beleg TEXT;
  `,
  /* Stufe 16: Werte einer Arbeit einfrieren (core/werte.ts): Mittel (N/P/K, n_eff, Preis), Gerät (€/ha, ha/Std.), Traktor (€/Std.) als JSON.
     Bestehende Arbeiten bekommen einmalig die Stammdaten von heute – die bestmögliche Annahme (was damals galt, weiß die App nicht).
     Ohne Merkliste und ohne neuen Zeitstempel (applying ≠ 0): Hof-Server und jedes Gerät frieren selbst ein, gleiche Stammdaten = gleiche Werte.
     applying + 2 / − 2, weil der Hof-Server es dauerhaft auf 1 hat. */ `
  ALTER TABLE measure ADD COLUMN werte TEXT;
  UPDATE sync_flag SET applying = applying + 2;
  ${werteSql('1')};
  UPDATE sync_flag SET applying = applying - 2;
  `,
  /* Stufe 17: NAPV-Kulturen ohne Katalog-Eintrag nachtragen (nicht aktiv): Winter- und Sommerhartweizen (Zeile „Durum-Weizen“), Ackerbohne.
     Wie Stufe 15: Werte hier fest, nur in bestehenden Datenbanken (eine neue bekommt den Katalog aus dem Länderpaket); auf Geräten
     vorgemerkt (gehen an den Hof-Server und von dort an ältere Apps). Eigene Kulturen: Zuordnung zur NAPV-Zeile in crop.cfg (napv),
     Zwischenfrucht-Angaben in der Einstellung zfVf – dafür keine neuen Spalten. */ `
  INSERT OR IGNORE INTO crop (id, name, short, color, grp, winter, price, own, active, cfg)
    SELECT 'WDU', 'Winterhartweizen (Durum)', 'W-Durum', '#d0905a', 'getr', 1, NULL, 0, 0, NULL WHERE EXISTS (SELECT 1 FROM crop)
    UNION ALL
    SELECT 'SDU', 'Sommerhartweizen (Durum)', 'S-Durum', '#c27d4e', 'getr', 0, NULL, 0, 0, NULL WHERE EXISTS (SELECT 1 FROM crop)
    UNION ALL
    SELECT 'AB', 'Ackerbohne', 'A-Bohne', '#3f9a8a', 'leg', 0, NULL, 0, 0, NULL WHERE EXISTS (SELECT 1 FROM crop);
  `,
  /* Stufe 18: Belege als Foto oder PDF zu Einträgen mit Beleg-Nummer (Zukauf, Wirtschaftsdünger-Abgabe, Arbeit/Ernte) und Pacht.
     Belege: Bild wie Feldfotos verkleinert (1600 px + 320-px-Vorschau), PDF unverändert bis BELEG_PDF_MAX (sync/core.ts).
     Pacht nur für Betriebsführer (Hof-Server schickt sie nur an diese, sync/core.ts NUR_CHEF); am Schlag für alle nur
     field.pacht_bis (Ende des Pachtvertrags, 'unbefristet' oder leer = keine Pacht), gesetzt vom Betriebsführer-Gerät. */ `
  CREATE TABLE beleg_datei (
    id      TEXT PRIMARY KEY,
    tbl     TEXT NOT NULL,               -- zukauf | wd_abgabe | measure
    ref_id  TEXT NOT NULL,               -- id des Eintrags
    name    TEXT,                        -- Dateiname
    mime    TEXT NOT NULL,               -- image/jpeg | application/pdf
    data    BLOB,                        -- Bild (1600 px) bzw. PDF; nach dem Löschen leer
    thumb   BLOB,                        -- Vorschau 320 px (nur Bilder)
    at      TEXT NOT NULL,               -- hinzugefügt (lokal)
    updated TEXT, deleted INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX beleg_datei_ref ON beleg_datei (tbl, ref_id);
  CREATE TABLE pacht (
    id          TEXT PRIMARY KEY,
    verpaechter TEXT NOT NULL,
    kontakt     TEXT,                    -- frei: Adresse, Telefon
    grundstuecke TEXT,                   -- frei: KG und Grundstücksnummern
    flaeche_ha  REAL,                    -- Vertragsfläche
    beginn      TEXT,                    -- YYYY-MM-DD
    ende        TEXT,                    -- YYYY-MM-DD, leer = unbefristet
    kuendigung_monate INTEGER,           -- Kündigungsfrist laut Vertrag (vom Nutzer eingetragen)
    zins_art    TEXT NOT NULL DEFAULT 'ha',   -- ha = € je ha und Jahr | pauschal = € je Jahr
    zins        REAL,
    faellig     TEXT,                    -- frei, z. B. „1. November“
    notiz       TEXT,
    updated TEXT, deleted INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE pacht_feld (
    pacht_id TEXT NOT NULL,
    field_id TEXT NOT NULL,
    updated TEXT, deleted INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (pacht_id, field_id)
  );
  CREATE TABLE pacht_zahlung (           -- „bezahlt“ in der Pachtabrechnung je Vertrag und Jahr
    pacht_id   TEXT NOT NULL,
    jahr       INTEGER NOT NULL,
    betrag     REAL,
    bezahlt_am TEXT,
    updated TEXT, deleted INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (pacht_id, jahr)
  );
  ALTER TABLE field ADD COLUMN pacht_bis TEXT;
  ` + syncTriggers('beleg_datei') + syncTriggers('pacht') + syncTriggers('pacht_feld') + syncTriggers('pacht_zahlung'),
  /* Stufe 19: Feld-Modus – eine Arbeit gehört zu einem Auftrag. „Schlag erledigt“ legt eine eigene Arbeit mit plan_id an; offene Schläge =
     plan.fields minus die Schläge der (nicht gelöschten) Arbeiten mit dieser plan_id (core/feldmodus.ts auftragStand). plan.fields wird dafür
     nie umgeschrieben: zwei Geräte am selben Auftrag setzen sich so nichts zurück. Ältere Apps übergehen die Spalte, beim Ändern bleibt sie. */ `
  ALTER TABLE measure ADD COLUMN plan_id TEXT;
  CREATE INDEX measure_plan ON measure (plan_id);
  `,
  /* Stufe 20: Satellit (A11) – Bestandeskarte aus Sentinel-2. Eine Zeile je Schlag und Aufnahme, nur wenn der Schlag auf der
     Aufnahme wolkenfrei war (core/satellit.ts). Schreibt NUR der Hof-Server (sync/core.ts NUR_SERVER): darum keine Merkliste.
     raster: NDRE je 20-m-Pixel als Byte (1…255 ↔ −0,2…0,8, 0 = außerhalb/ungültig), Fenster w × h ab der linken oberen
     Ecke x0/y0 in UTM-Zone zone. Ältere Apps kennen die Tabelle nicht und übergehen sie beim Abgleich. */ `
  CREATE TABLE sat_feld (
    id      TEXT PRIMARY KEY,            -- <Schlag>@<Aufnahme> (kein Trennstrich: der trennt im Abgleich Schlüsselteile)
    field_id TEXT NOT NULL,
    datum   TEXT NOT NULL,               -- YYYY-MM-DD (UTC der Aufnahme)
    szene   TEXT NOT NULL,               -- STAC-Item-ID
    anteil  REAL NOT NULL,               -- gültige Pixel / Pixel im Schlag
    n       INTEGER NOT NULL,            -- gültige Pixel
    mittel  REAL, median REAL, p5 REAL, p25 REAL, p75 REAL, p95 REAL,   -- NDRE
    zone    INTEGER NOT NULL, x0 REAL NOT NULL, y0 REAL NOT NULL, res REAL NOT NULL, w INTEGER NOT NULL, h INTEGER NOT NULL,
    raster  BLOB,
    updated TEXT, deleted INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX sat_feld_datum ON sat_feld (datum);
  `
];
