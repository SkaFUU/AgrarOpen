# Sicherung und Update
<!-- kurz: Sicherung herunterladen und wiederherstellen, Updates in der richtigen Reihenfolge: zuerst der Hof-Server. -->

## Sicherung

Unter *Einrichten → Sicherung* siehst du, was auf diesem Gerät gespeichert ist, und machst eine Sicherung.

![Daten und Sicherung](bilder/11-sicherung@2x.webp)

- **„Sicherung herunterladen“**: speichert alle Daten dieses Geräts als eine Datei. Heb sie an einem zweiten Ort auf, z. B. auf einem USB-Stick oder einem anderen PC.
- **„Sicherung wiederherstellen“**: holt eine solche Datei zurück. Das darf nur ein Betriebsführer. Der Stand auf dem Gerät wird dabei durch die Sicherung ersetzt.

Wie oft?

- **Ohne Hof-Server**: ab und zu, mindestens einmal im Monat und vor jedem Update. Ohne Sicherung sind die Daten weg, wenn das Gerät kaputt geht. Die Android-Sicherung über das Google-Konto und der Umzug auf ein neues Handy nehmen die Daten von AgrarOpen bewusst nicht mit.
- **Mit Hof-Server**: Der Hof-Server hat ohnehin alles. Eine Sicherung zusätzlich schadet nie – vor allem vor einem Update.

> **Tipp:** Läuft der Hof-Server auf Proxmox, sichere den Container zusätzlich mit der Sicherung von Proxmox.

## Update: die richtige Reihenfolge

1. **Sicherung herunterladen** (siehe oben).
2. **Hof-Server aktualisieren.**
3. **Danach die Geräte**: Handys, PCs, Tablets. Zuerst die, die am Feld eintragen.

Warum diese Reihenfolge? Eine neue App kann Dinge speichern, die ein alter Hof-Server noch nicht kennt. Darum kommt immer zuerst der Hof-Server.

### Hof-Server aktualisieren

Der Hof-Server sieht alle paar Stunden selbst nach, ob es eine neue Version gibt.

1. An einem Betriebsführer-Gerät *Einrichten → Geräte & Hof-Server* öffnen.
2. Unten bei „Version des Hof-Servers“ auf „Nach Updates suchen“ tippen.
3. Gibt es eine neue Version, steht „Neue Version …“ mit den Neuigkeiten da. „Jetzt aktualisieren“ tippen.

Der Hof-Server lädt das Update, prüft die Signatur und startet neu. Er ist dabei etwa eine Minute nicht erreichbar. Die Daten bleiben erhalten. Danach lädt sich die App von selbst neu.

Angenommen werden nur Updates mit gültiger Signatur.

### Handy-App aktualisieren

**Aus Google Play installiert:** Google Play aktualisiert die App wie jede andere. Die App selbst zeigt dann keinen Hinweis auf neue Versionen.

**Als APK installiert:** Gibt es eine neue Handy-App, zeigt die App beim Start einen Hinweis. Unter *Einrichten → Geräte & Hof-Server* steht dann „Neue Handy-App …“.

1. „Handy-App herunterladen“ tippen. Das öffnet den Download im Browser.
2. Die Datei öffnen. Android fragt „Aktualisieren?“ – bestätigen.

Die Daten auf dem Handy bleiben. Dafür braucht das Handy Internet.

### Windows- und Linux-Programm aktualisieren

Unter *Einrichten → Geräte & Hof-Server* bei „Programm“ auf „Nach Updates suchen“ und dann „Programm aktualisieren“ tippen. Deine Daten bleiben erhalten. Das geht auch ohne Hof-Server.

### Im Browser

Öffnest du AgrarOpen im Browser über die Adresse des Hof-Servers, kommt die neue Version mit dem Hof-Server. Lade die Seite nach dem Update einmal neu.

## Hinweis „Hof-Server ist älter als diese App“

Hast du ein Gerät vor dem Hof-Server aktualisiert, steht unter *Einrichten → Geräte & Hof-Server*:

> Hof-Server ist älter als diese App – bitte zuerst den Hof-Server aktualisieren.

Das ist nicht schlimm. Bis der Hof-Server aktualisiert ist, sind neuere Funktionen gesperrt. Was das Gerät einträgt, bleibt auf dem Gerät gespeichert und wird danach nachgeholt. Aktualisiere einfach den Hof-Server wie oben beschrieben.
