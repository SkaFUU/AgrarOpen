# Was ist AgrarOpen
<!-- kurz: Hofbuch für den eigenen Betrieb. Alleine auf einem Gerät oder mit Hof-Server. -->

AgrarOpen ist ein Hofbuch für deinen Betrieb. Du trägst ein, was du am Feld machst: düngen, spritzen, säen, ernten. Daraus macht die App die Aufzeichnungen, das Lager und die Kosten.

Die Idee: **am PC einrichten, am Handy nur antippen.** Schläge, Maschinen, Mittel und Vorlagen legst du einmal an. Danach reicht am Handy: Vorlage wählen, Schlag antippen, speichern.

AgrarOpen ist kostenlos. Es läuft auf Android-Handys, auf Windows- und Linux-PCs und im Browser. Die Vorgaben (Kulturen, Düngerecht, ÖPUL) sind für Österreich.

## Zwei Arten, AgrarOpen zu nutzen

| | Alleine auf einem Gerät | Mit Hof-Server |
|---|---|---|
| Wofür | Ausprobieren, oder du arbeitest nur an einem Gerät | Mehrere Geräte: PC im Büro, Handy am Traktor, Handys der Mitarbeiter |
| Daten | nur auf diesem Gerät | auf jedem Gerät eine Kopie, der Hof-Server gleicht ab |
| Sicherung | du lädst ab und zu eine Sicherung herunter | der Hof-Server hat alles, eine Sicherung zusätzlich schadet nie |
| Was du brauchst | nur die App | einen Rechner, der immer läuft (z. B. Proxmox, kleiner Linux-Rechner oder ein Windows-PC) |

Fang ruhig alleine an. Wenn du später einen Hof-Server dazunimmst, schickst du deine Daten beim Verbinden einfach auf den Server (siehe [Weitere Geräte verbinden](04-geraete-verbinden.md)).

## Was ist der Hof-Server?

Der Hof-Server ist ein kleines Programm auf einem Rechner bei dir am Hof. Er hält den gemeinsamen Stand für alle Geräte. Jedes Gerät hat eine eigene Kopie der Daten und arbeitet auch ohne Netz, zum Beispiel am Feld. Sobald das Gerät den Hof-Server wieder erreicht, gleicht es von selbst ab.

Der Hof-Server holt sich Updates selbst aus dem Internet und installiert sie auf Knopfdruck (siehe [Sicherung und Update](11-sicherung-und-update.md)).

## Deine Daten bleiben am Hof

- Es gibt kein Benutzerkonto und keine Cloud von uns.
- Deine Daten liegen auf deinen Geräten und auf deinem Hof-Server.
- Für Wetter, Karten und Satellitenbilder holt die App Daten aus dem Internet. Dabei schickt sie nur, was für die Abfrage nötig ist (zum Beispiel einen Ort für das Wetter). Mehr dazu unter [Datenschutz](13-datenschutz.md).

## Wie ist die App aufgebaut?

Unten (am PC links) sind fünf Bereiche:

- **Heute**: Was ist zu tun, was fehlt noch? Hier trägst du auch neue Arbeiten ein.
- **Karte**: deine Schläge auf dem Luftbild, mit Kultur-Farben.
- **Kartei**: die Schlagkartei, je Schlag alle Arbeiten, Fruchtfolge und Kosten.
- **Berichte**: Aufzeichnungen zum Drucken, Kosten und Prüfungen.
- **Einrichten**: Schläge, Maschinen, Mittel, Vorlagen, Module, Geräte und Sicherung.

Viele Seiten haben ein kleines **?**. Antippen zeigt eine kurze Erklärung.
