# Installieren
<!-- kurz: Handy (Google Play oder APK), Windows, Linux und der Hof-Server auf Proxmox oder Linux. -->

Alle Dateien gibt es bei den [Releases auf GitHub](https://github.com/SkaFUU/AgrarOpen/releases/latest). Dort steht bei jeder Version, welche Datei wofür ist. Wähle immer die neueste Version.

| Gerät | Datei |
|---|---|
| Android-Handy oder -Tablet | Google Play oder `AgrarOpen-<Version>.apk` |
| Windows-PC | `AgrarOpen-<Version>-Setup.exe` |
| Linux-PC (Ubuntu 24.04, Debian 13 oder neuer) | `AgrarOpen-<Version>-amd64.deb` |
| Nur Hof-Server auf Linux oder Raspberry Pi | `agraropen-<Version>-linux-x64.tar.gz` bzw. `-linux-arm64.tar.gz` |
| Nur Hof-Server auf Proxmox | ein Befehl, siehe unten |
| Nur Hof-Server mit Docker | `docker-compose.yml`, siehe unten |

Die Datei `AgrarOpen-Altprogramm-<Version>.exe` brauchst du nicht. Sie ist nur für alte Windows-Installationen da.

## Handy (Android)

**Einfachster Weg: Google Play.** [AgrarOpen bei Google Play](https://play.google.com/store/apps/details?id=io.github.skafuu.agraropen) öffnen oder im Play Store nach „AgrarOpen“ suchen (Anbieter MT-Automation) und „Installieren“ tippen. Updates kommen dann über Google Play.

**Ohne Google Play:** die APK von GitHub.

1. Am Handy die [Release-Seite](https://github.com/SkaFUU/AgrarOpen/releases/latest) öffnen und die Datei `AgrarOpen-<Version>.apk` tippen. Das Handy lädt sie herunter.
2. Die heruntergeladene Datei öffnen.
3. Beim ersten Mal fragt Android, ob der Browser (bzw. der Datei-Manager) Apps installieren darf. Das heißt je nach Handy „Unbekannte Apps installieren“ oder „Aus dieser Quelle installieren“. Einmal erlauben und zurück.
4. „Installieren“ tippen. Danach „Öffnen“.

Bei einer APK von außerhalb des Play Store fragt Android so genau nach. Beide Wege liefern dieselbe App mit derselben Signatur. Die App-Dateien stecken in der App selbst, sie läuft also auch ohne Internet.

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
bash -c "$(curl -fsSL https://raw.githubusercontent.com/SkaFUU/AgrarOpen/main/proxmox.sh)"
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

### Mit Docker

Für Rechner mit Docker (Linux, NAS, Raspberry Pi). Das fertige Image `ghcr.io/skafuu/agraropen` gibt es für normale PCs und für den Raspberry Pi (linux/amd64 und linux/arm64).

1. Einen Ordner anlegen, zum Beispiel `agraropen`, und die [docker-compose.yml](https://github.com/SkaFUU/AgrarOpen/releases/latest/download/docker-compose.yml) hineinladen.
2. Im selben Ordner eine Datei `.env` anlegen und die Adresse dieses Rechners eintragen, zum Beispiel `AGRAROPEN_NAMES=192.168.1.20`. Dann passt das Zertifikat und die Adresse steht im QR-Code. Die `docker-compose.yml` selbst bleibt unverändert.
3. Im Ordner starten:

```
docker compose up -d
docker logs agraropen
```

`docker logs agraropen` zeigt die Adresse und den Hof-Code. Die Daten liegen im Docker-Volume `agraropen-daten`.

**Port ändern:** Ist Port 8443 schon belegt, in die `.env` eine zweite Zeile schreiben, zum Beispiel `AGRAROPEN_PORT=9443`, und `docker compose up -d` noch einmal ausführen.

**Handy findet den Hof-Server nicht von selbst:** Im normalen Docker-Netz kommt die Suche der Handy-App nicht an. Verbinde das Handy dann mit „QR-Code scannen“ oder gib die Adresse ein. Unter Linux kannst du stattdessen `network_mode: host` einschalten (steht in der Datei), dann findet die App ihn auch so.

**Aktualisieren:** Im Ordner mit der `docker-compose.yml`:

```
docker compose pull && docker compose up -d
```

Die App zeigt diesen Befehl auch an, wenn es eine neue Version gibt. Die Daten bleiben im Volume.

**Neue docker-compose.yml:** Normalerweise brauchst du sie nicht, `pull` reicht. Willst oder musst du sie doch ersetzen (Download oben), dann lege sie in **denselben Ordner**. Der Ordnername gehört zum Namen des Daten-Volumes. Hast du in der alten Datei selbst etwas geändert (Port, `AGRAROPEN_NAMES`), übernimm das vorher in die `.env`, sonst geht es verloren. Die `.env` bleibt beim Ersetzen erhalten. Danach wie oben aktualisieren.

Hast du den Hof-Server früher selbst mit `docker compose up -d --build` gebaut, musst du die `docker-compose.yml` einmal so ersetzen.

**Sichern:** Den Hof-Server kurz anhalten und das Volume in eine Datei packen:

```
docker compose stop
docker run --rm --user root -v agraropen_agraropen-daten:/data -v "$PWD":/sicherung ghcr.io/skafuu/agraropen tar czf /sicherung/agraropen-daten.tar.gz -C /data .
docker compose start
```

Der Name des Volumes beginnt mit dem Namen des Ordners (hier `agraropen_`). `docker volume ls` zeigt den genauen Namen. Zurückspielen geht genauso, nur mit `tar xzf /sicherung/agraropen-daten.tar.gz -C /data` (bei angehaltenem Hof-Server).

### Windows-PC als Hof-Server

Im Windows-Programm beim ersten Start „Diesen PC zum Hof-Server machen“ tippen, einen Namen für den PC eintragen und bestätigen. Windows fragt einmal nach Administrator-Rechten. Der Hof-Server läuft danach als Dienst im Hintergrund und startet mit dem PC, auch wenn das Fenster zu ist.

Der PC muss dafür eingeschaltet bleiben. Unter *Einrichten → Geräte & Hof-Server* bei „Einstellungen …“ kannst du „PC nicht einschlafen lassen“ einschalten.

## Nach der Installation des Hof-Servers

Öffne die Adresse des Hof-Servers im Browser, zum Beispiel `https://192.168.1.20:8443`. Beim ersten Mal warnt der Browser vor dem Zertifikat. Das ist normal: Der Hof-Server hat ein eigenes Zertifikat. Wähle *Erweitert* und *Weiter zu …*.

Danach richtest du den Hof ein. Das steht im nächsten Kapitel.
