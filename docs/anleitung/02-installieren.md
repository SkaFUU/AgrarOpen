# Installieren
<!-- kurz: Handy (APK), Windows, Linux und der Hof-Server auf Proxmox oder Linux. -->

Alle Dateien gibt es bei den [Releases auf GitHub](https://github.com/SkaFUU/AgrarOpen-Releases/releases/latest). Dort steht bei jeder Version, welche Datei wofür ist. Wähle immer die neueste Version.

| Gerät | Datei |
|---|---|
| Android-Handy oder -Tablet | `AgrarOpen-<Version>.apk` |
| Windows-PC | `AgrarOpen-<Version>-Setup.exe` |
| Linux-PC (Ubuntu 24.04, Debian 13 oder neuer) | `AgrarOpen-<Version>-amd64.deb` |
| Nur Hof-Server auf Linux oder Raspberry Pi | `agraropen-<Version>-linux-x64.tar.gz` bzw. `-linux-arm64.tar.gz` |
| Nur Hof-Server auf Proxmox | ein Befehl, siehe unten |

Die Datei `AgrarOpen-Altprogramm-<Version>.exe` brauchst du nicht. Sie ist nur für alte Windows-Installationen da.

## Handy (Android)

1. Am Handy die [Release-Seite](https://github.com/SkaFUU/AgrarOpen-Releases/releases/latest) öffnen und die Datei `AgrarOpen-<Version>.apk` tippen. Das Handy lädt sie herunter.
2. Die heruntergeladene Datei öffnen.
3. Beim ersten Mal fragt Android, ob der Browser (bzw. der Datei-Manager) Apps installieren darf. Das heißt je nach Handy „Unbekannte Apps installieren“ oder „Aus dieser Quelle installieren“. Einmal erlauben und zurück.
4. „Installieren“ tippen. Danach „Öffnen“.

Die App ist nicht im Play Store. Darum fragt Android so genau nach. Die App-Dateien stecken in der APK, die App läuft also auch ohne Internet.

> **Tipp:** Hast du schon einen Hof-Server? Dann tippst du in der App „Mit dem Hof-Server verbinden“ und danach „QR-Code scannen“. Wie das geht, steht unter [Weitere Geräte verbinden](04-geraete-verbinden.md).

## Windows-PC

1. `AgrarOpen-<Version>-Setup.exe` herunterladen und doppelklicken.
2. Windows (SmartScreen) warnt eventuell vor einer unbekannten App („Der Computer wurde durch Windows geschützt“). Dann „Weitere Informationen“ und „Trotzdem ausführen“ wählen.
3. Dem Installationsprogramm folgen. Danach steht AgrarOpen im Startmenü.

Das Programm hat eine eigene Kopie der Daten und arbeitet auch ohne Netz. Beim ersten Start wählst du: Musterhof ansehen, eigenen Betrieb beginnen, mit einem Hof-Server verbinden – oder **„Diesen PC zum Hof-Server machen“** (siehe unten).

## Linux-PC

1. `AgrarOpen-<Version>-amd64.deb` herunterladen.
2. Im Terminal im Download-Ordner installieren:

```
sudo apt install ./AgrarOpen-*-amd64.deb
```

Danach steht AgrarOpen im Anwendungsmenü. Es läuft wie das Windows-Programm, auch „Diesen PC zum Hof-Server machen“ gibt es hier.

## Hof-Server

Der Hof-Server soll auf einem Rechner laufen, der immer an ist und im Heimnetz hängt. Es gibt mehrere Wege. Wähle den, der zu deinem Hof passt.

### Proxmox (ein Befehl)

In Proxmox links den Knoten wählen, dann *Shell* öffnen und diesen Befehl einfügen:

```
bash -c "$(curl -fsSL https://raw.githubusercontent.com/SkaFUU/AgrarOpen-Releases/main/proxmox.sh)"
```

Das Skript stellt ein paar Fragen. Enter nimmt jeweils den Vorschlag in eckigen Klammern:

| Frage | Vorschlag |
|---|---|
| Container-Nummer | die nächste freie Nummer |
| Name | `agraropen` |
| Speicher für den Container | `local-lvm` (sonst der erste vorhandene) |
| Festplatte in GB | `4` |
| Arbeitsspeicher in MB | `512` |
| Netzwerk-Brücke | `vmbr0` |
| Adresse | `dhcp` oder fest, z. B. `192.168.1.20/24` |
| Gateway (Router) | nur bei fester Adresse, z. B. `192.168.1.1` |
| root-Passwort für die Konsole | leer = Konsole nur über `pct enter <Nummer>` |

Danach holt es die neueste Version, prüft die Signatur und richtet alles ein. Am Ende zeigt es die Adresse des Hof-Servers, zum Beispiel `https://192.168.1.20:8443`.

> **Tipp:** Gib dem Container im Router eine feste Adresse (DHCP-Reservierung). Sonst finden die Geräte den Hof-Server nach einem Neustart vielleicht nicht mehr.

### Linux-Rechner oder Raspberry Pi

Die passende Datei herunterladen (`linux-x64` für normale PCs, `linux-arm64` für den Raspberry Pi) und im Terminal:

```
tar xzf agraropen-*-linux-*.tar.gz && cd agraropen && sudo sh install.sh
sudo agraropen
```

Der Hof-Server läuft dann als Dienst und startet mit dem Rechner. `sudo agraropen` zeigt die Adresse.

### Windows-PC als Hof-Server

Im Windows-Programm beim ersten Start „Diesen PC zum Hof-Server machen“ tippen, einen Namen für den PC eintragen und bestätigen. Windows fragt einmal nach Administrator-Rechten. Der Hof-Server läuft danach als Dienst im Hintergrund und startet mit dem PC, auch wenn das Fenster zu ist.

Der PC muss dafür eingeschaltet bleiben. Unter *Einrichten → Geräte & Hof-Server* bei „Einstellungen …“ kannst du „PC nicht einschlafen lassen“ einschalten.

## Nach der Installation des Hof-Servers

Öffne die Adresse des Hof-Servers im Browser, zum Beispiel `https://192.168.1.20:8443`. Beim ersten Mal warnt der Browser vor dem Zertifikat. Das ist normal: Der Hof-Server hat ein eigenes Zertifikat. Wähle *Erweitert* und *Weiter zu …*.

Danach richtest du den Hof ein. Das steht im nächsten Kapitel.
