# Weitere Geräte verbinden
<!-- kurz: Einladung mit QR-Code oder Code, „Zugang anfragen“, Rollen, Gerät sperren und entfernen, Hof-Code als Notweg. -->

Jedes Gerät am Hof – PC, Handy, Tablet – verbindet sich einmal mit dem Hof-Server. Danach gleicht es von selbst ab. Es gibt kein Passwort und keine Benutzerkonten: Jedes Gerät bekommt einen eigenen Schlüssel und eine Rolle.

Es gibt zwei Wege:

- **Einladung** (empfohlen): Der Betriebsführer erstellt einen QR-Code mit Rolle. Das neue Gerät scannt ihn oder tippt den Code ein.
- **Zugang anfragen**: Das neue Gerät fragt an, der Betriebsführer bestätigt mit einer Prüfzahl.

## Rollen

| Rolle | Was das Gerät darf |
|---|---|
| Betriebsführer | darf alles, auch Einrichten und Geräte verwalten |
| Mitarbeiter | trägt Arbeiten und Fotos ein, sieht alles, ändert nichts unter Einrichten |
| Nur ansehen | sieht alles, trägt nichts ein |

Ein Mitarbeiter darf am Handy auch „Arbeit starten“ (siehe [Feld-Modus](08-feld-modus.md)). Eigene Arbeiten darf er ändern und löschen, fremde nicht. Pachtverträge sieht nur ein Betriebsführer.

## Weg 1: mit Einladung

### Am Gerät des Betriebsführers

1. *Einrichten → Geräte & Hof-Server* öffnen.
2. Bei „Geräte und Personen“ auf „Gerät hinzufügen“ tippen.
3. Einen Namen eintragen, z. B. „Sepp Handy“, und die Rolle wählen.
4. „QR-Code erstellen“ tippen.

![Einladung erstellen: Name und Rolle](bilder/04-einladung-erstellen@2x.webp)
![QR-Code und Code zum Eintippen](bilder/04-einladung-qr@2x.webp)

Die Einladung gilt **einmal und 15 Minuten**. Ist sie abgelaufen, tippst du „Neu erstellen“ – gleicher Name, gleiche Rolle. Eine offene Einladung kannst du mit „Zurückziehen“ wieder löschen.

### Am neuen Handy (App)

1. AgrarOpen installieren (siehe [Installieren](02-installieren.md)) und öffnen.
2. „Mit dem Hof-Server verbinden“ tippen, dann „QR-Code scannen“.
3. Beim ersten Mal fragt Android, ob AgrarOpen die Kamera verwenden darf: „Zulassen“ tippen.
4. Den QR-Code am Bildschirm des Betriebsführers in den Rahmen halten. Ist es dunkel, hilft „Licht an“.
5. Meist verbindet sich die App danach von selbst. Sonst „Mit Code verbinden“ tippen. Fertig.

Die App merkt sich dabei den Hof-Server genau. Eine Zertifikatswarnung kommt in der App nicht.

Kamera nicht erlaubt? Dann zeigt die App, wo du sie erlauben kannst (Android-Einstellungen → Apps → AgrarOpen → Berechtigungen → Kamera). Es geht auch ohne Kamera: „Adresse und Code eintippen“, dann Adresse und Code aus der Einladung eintragen. Das Kamerabild wird nur am Handy ausgewertet und nicht gesendet.

### Am neuen PC oder im Browser

1. AgrarOpen öffnen. Im Browser genügt die Adresse des Hof-Servers, z. B. `https://192.168.1.20:8443`. Beim ersten Mal die Zertifikatswarnung bestätigen (*Erweitert → Weiter zu …*).
2. Im Programm: „Mit dem Hof-Server verbinden“ tippen und die Adresse eintragen, dann „Hof-Server suchen“. Kommt die Seite direkt vom Hof-Server, steht die Adresse schon da.
3. Bei „Wer benutzt dieses Gerät?“ einen Namen eintragen.
4. Bei „Code“ den Code aus der Einladung eintippen, z. B. `8A3F-XUL5`.
5. „Mit Code verbinden“ tippen.

![Am neuen Gerät: Name und Code aus der Einladung](bilder/04-code-eingetippt@2x.webp)

> **Hast du auf diesem Gerät schon Daten?** Ist der Hof-Server noch leer, heißt der Knopf „Meine Daten auf den Hof-Server“. So nimmst du einen Betrieb mit, den du alleine begonnen hast. Hat der Hof-Server schon Daten, ersetzt sein Stand das, was auf dem Gerät ist. Vorher bei Bedarf eine Sicherung herunterladen.

## Weg 2: Zugang anfragen

Ohne Einladung geht es auch so:

1. Am neuen Gerät wie oben bis zum Namen gehen.
2. Weiter unten bei „Oder: Zugang anfragen“ auf „Zugang anfragen“ tippen.
3. Das Gerät zeigt eine dreistellige **Prüfzahl**.
4. Am Gerät des Betriebsführers unter *Einrichten → Geräte & Hof-Server* erscheint bei „Anfragen“ dieselbe Zahl. Auf *Heute* steht ebenfalls ein Hinweis.
5. Nur wenn die Zahl gleich ist: Rolle wählen und „Zulassen“ tippen. Sonst „Ablehnen“.

![Am neuen Gerät: die Prüfzahl](bilder/04-pruefzahl@2x.webp)
![Beim Betriebsführer: Anfrage mit derselben Zahl](bilder/04-anfrage@2x.webp)

Die Anfrage gilt 10 Minuten. Du kannst AgrarOpen am neuen Gerät dabei auch schließen oder dir inzwischen anderes ansehen. Das Gerät fragt im Hintergrund weiter nach. Beim nächsten Öffnen steht wieder „Wartet auf Bestätigung …“ mit derselben Prüfzahl. Sind am Gerät schon Daten (z. B. der Musterhof), öffnet AgrarOpen auf *Heute*. Dort steht „Warte auf Bestätigung am Betriebsführer-Gerät · Prüfzahl …“. Tippen zeigt die Prüfzahl groß. Sobald der Betriebsführer zugelassen hat, verbindet sich das Gerät von selbst und sagt es dir.

- Abgelehnt oder nach 10 Minuten abgelaufen: Das Gerät sagt es dir. Dann einfach neu anfragen.
- „Abbrechen“ nimmt die Anfrage am Gerät zurück.

Bei „Ersetzt ein bestehendes Gerät?“ kannst du ein altes Gerät wählen, z. B. wenn ein Handy getauscht wurde. Das neue Gerät übernimmt dann dessen Eintrag und Rechte und darf dessen Arbeiten weiter ändern.

## Geräte verwalten

Unter *Einrichten → Geräte & Hof-Server → Geräte und Personen* siehst du alle Geräte mit Rolle und wann sie zuletzt abgeglichen haben.

![Liste der Geräte](bilder/04-geraete-liste@2x.webp)

- „Umbenennen“: anderer Name für das Gerät.
- „Rolle“: Rolle ändern.
- „Sperren“: für ein verlorenes Handy oder wenn ein Mitarbeiter geht. Das Gerät gleicht dann nicht mehr ab. Was es schon eingetragen hat, bleibt.
- „Entfernen“: Ein gesperrtes Gerät kannst du danach ganz entfernen. Seine Arbeiten bleiben.

## Hof-Code: der Notweg

Der Hof-Code ist nur für den Notfall: wenn **kein Betriebsführer-Gerät mehr da ist** (zum Beispiel PC kaputt, Handy verloren). Mit ihm meldet sich ein Gerät als Betriebsführer an.

- Den Hof-Code zeigt nur der Hof-Server selbst: unter Linux mit `sudo agraropen`, auf Proxmox in der Konsole des Containers.
- In der App klappst du beim Verbinden „Kein Betriebsführer-Gerät mehr da? (Notweg)“ auf und trägst den Hof-Code im Feld „Code“ ein.
- Läuft der Hof-Server auf einem Windows-PC („Diesen PC zum Hof-Server machen“), brauchst du den Code nicht abzutippen: Öffne AgrarOpen an diesem PC. Dort steht „Auf diesem PC läuft schon ein Hof-Server“. Mit „Daten vom Hof-Server übernehmen“ ist das Programm wieder Betriebsführer.
- Gib den Hof-Code nicht weiter. Wer ihn hat, sieht alle Daten des Betriebs.
- Unter *Geräte & Hof-Server* kann ein Betriebsführer mit „Hof-Code (Notweg) neu erzeugen“ einen neuen machen. Der alte gilt dann nicht mehr, verbundene Geräte bleiben verbunden.
