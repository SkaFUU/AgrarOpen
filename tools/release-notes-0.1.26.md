Neu in 0.1.26 – Satellit: wie grün steht der Bestand

**Zuerst den Hof-Server aktualisieren, dann die Geräte.**

**Wichtig beim Update**
- Es gibt eine neue Datenbank-Stufe. Bitte vorher eine Sicherung machen (Einrichten → Sicherung).
- Geräte mit der alten App arbeiten am neuen Hof-Server weiter wie bisher, nur ohne Satellit.

**Neu: Modul Satellit** (Einrichten → Betrieb, Standard: aus)
- Braucht einen Hof-Server. Der Hof-Server sieht einmal am Tag nach neuen Aufnahmen der Sentinel-2-Satelliten; nach dem Einschalten sucht er innerhalb von 30 Minuten (oder gleich mit „Jetzt nachsehen“) die Aufnahmen der letzten 30 Tage.
- In der Karte zeigt die Ebene „Bestand“ je Schlag, wo der Bestand grüner und wo er schwächer ist. Auf „Heute“ steht bei „Felder“, wenn ein Schlag deutlich unter dem Mittel seiner Kultur liegt.
- Ehrlich gesagt: Das Bild misst nur, wie grün der Bestand ist. Es ist keine Düngeempfehlung. Saattermin, Sorte und Stadium verändern das Bild genauso. Verwendet werden nur Aufnahmen, auf denen der Schlag wolkenfrei ist – bei viel Wolken kann es länger keine neue geben.
- An der Karte steht dazu der Hinweis „Contains modified Copernicus Sentinel data <Jahr>“.

**Geändert**
- Der Hinweis „Hof-Server ist älter als diese App“ nennt jetzt, was erst nach dem Update des Hof-Servers geht.
- Die Quellenzeile unten an der Karte ist im Dunkelmodus dunkel und gut lesbar.
