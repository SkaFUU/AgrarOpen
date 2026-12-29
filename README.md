# AgrarOpen

Schlagkartei, Arbeitstagebuch und Aufzeichnungen für landwirtschaftliche Betriebe in Österreich –
am Handy, am PC und mit einem eigenen Hof-Server im Betrieb. Deine Daten bleiben auf deinen Geräten.

**Open Source (AGPL-3.0)** · © 2026 Michael Thallmayer (MT-Automation)

- **Android:** [AgrarOpen bei Google Play](https://play.google.com/store/apps/details?id=io.github.skafuu.agraropen)
- **Herunterladen:** [Releases](https://github.com/SkaFUU/AgrarOpen/releases/latest) (Windows, Linux, Android, Hof-Server, Proxmox, Docker)
- **Anleitung:** [www.mt-automation.at/agraropen/anleitung/](https://www.mt-automation.at/agraropen/anleitung/)
- **Nutzungsbedingungen und Datenschutz:** [Nutzungsbedingungen](https://www.mt-automation.at/agraropen/nutzungsbedingungen) · [Datenschutz](https://www.mt-automation.at/agraropen/datenschutz)
- **Fehler melden, Wünsche:** [Issues](https://github.com/SkaFUU/AgrarOpen/issues)

## Installieren

Kurz, Einzelheiten in der [Anleitung](https://www.mt-automation.at/agraropen/anleitung/installieren.html):

- **Hof-Server auf Proxmox** (in der Shell des Proxmox-Hosts):
  `bash -c "$(curl -fsSL https://raw.githubusercontent.com/SkaFUU/AgrarOpen/main/proxmox.sh)"`
- **Windows:** `AgrarOpen-<Version>-Setup.exe` aus dem neuesten Release.
- **Linux (Ubuntu 24.04, Debian 13):** `AgrarOpen-<Version>-amd64.deb`; nur Hof-Server: `agraropen-<Version>-linux-x64.tar.gz`.
- **Android:** [Google Play](https://play.google.com/store/apps/details?id=io.github.skafuu.agraropen) oder `AgrarOpen-<Version>.apk`.
- **Hof-Server mit Docker:** siehe unten.

Updates sind signiert. Hof-Server und Programme prüfen die Signatur vor jedem Update.

## Mit Docker

Fertiges Image `ghcr.io/skafuu/agraropen` für linux/amd64 und linux/arm64 (Raspberry Pi):

1. [docker-compose.yml](https://github.com/SkaFUU/AgrarOpen/releases/latest/download/docker-compose.yml) in einen leeren Ordner laden.
2. Darin `AGRAROPEN_NAMES` auf die Adresse des Rechners setzen (z. B. `192.168.1.20`) – für Zertifikat und QR-Code.
3. `docker compose up -d`, dann zeigt `docker logs agraropen` Adresse und Hof-Code.

- **Port ändern:** bei `ports` beide Zahlen ändern (z. B. `"9443:9443"`) und `AGRAROPEN_PORT: 9443` setzen.
- **Aktualisieren:** `docker compose pull && docker compose up -d` – die Daten bleiben im Volume.
- **Sichern:** Die Daten liegen im Volume `<Ordner>_agraropen-daten`. Mit `docker compose stop` anhalten, dann
  `docker run --rm --user root -v <Ordner>_agraropen-daten:/data -v "$PWD":/sicherung ghcr.io/skafuu/agraropen tar czf /sicherung/agraropen-daten.tar.gz -C /data .`
  und `docker compose start`.
- Im normalen Docker-Netz findet die Handy-App den Hof-Server nicht von selbst: mit „QR-Code scannen“ verbinden,
  oder unter Linux `network_mode: host` einschalten.
- Selbst bauen: in der `docker-compose.yml` statt `image:` die Zeile `build: .` verwenden.

## Lizenz

AgrarOpen ist freie Software unter der **GNU Affero General Public License Version 3**, mit
Zusatzbedingungen nach § 7: Namensnennung im Info-Bereich, eigener Name für geänderte Versionen,
keine Rechte an Name und Logo. Den vollen Text findest du in [LICENSE](LICENSE), die
Zusammenfassung in [NOTICE](NOTICE).

Was das heißt:

- Du darfst AgrarOpen kostenlos nutzen, ansehen, ändern und weitergeben.
- Gibst du eine geänderte Fassung weiter oder betreibst sie als Online-Dienst für andere, musst du
  deren Quellcode unter derselben Lizenz offenlegen.

**Name und Logo:** AgrarOpen sowie Name und Logo sind Produkte von Michael Thallmayer
(MT-Automation). Die Lizenz gibt kein Recht, Name oder Logo zu verwenden. Geänderte Versionen
müssen einen anderen Namen tragen und dürfen nicht den Eindruck erwecken, von ihm zu stammen.

Versionen bis einschließlich 0.1.30 bleiben unter den damals beiliegenden Bedingungen.

Bibliotheken anderer Urheber: [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md). Daten anderer
Anbieter (basemap.at, GeoSphere Austria, MET Norway, Copernicus, AMA, BAES): siehe [NOTICE](NOTICE).

## Mitmachen

Fehlerberichte und Wünsche sind willkommen – bitte als [Issue](https://github.com/SkaFUU/AgrarOpen/issues).
Pull Requests nehmen wir vorerst nicht an, siehe [CONTRIBUTING.md](CONTRIBUTING.md).
Sicherheitslücken bitte nicht öffentlich melden, siehe [SECURITY.md](SECURITY.md).

## Selbst bauen

Node.js 24, für das PC-Programm zusätzlich Rust (Tauri 2), für die Android-App Java 21 und das
Android SDK.

```sh
cd app && npm ci && npm test && npm run check && npm run build
node tools/build-linux.mjs      # Hof-Server für Linux
node tools/build-desktop.mjs    # PC-Programm für Windows
node tools/build-android.mjs    # Android-App (signiert mit eigenem Schlüssel)
```

Selbst gebaute Fassungen bekommen keine Updates von hier: Die Update-Prüfung nimmt nur Pakete an,
die mit dem Schlüssel des Rechteinhabers signiert sind.

---

## English

AgrarOpen is a field record and work diary app for farms in Austria (phone, Windows, Linux and an
own farm server). **Open Source (AGPL-3.0)**, © 2026 Michael Thallmayer (MT-Automation), with
additional terms under section 7 (attribution in the info area, different name for modified
versions, no rights to name and logo) – see [LICENSE](LICENSE) and [NOTICE](NOTICE). Bug reports
via Issues; pull requests are not accepted for now.
