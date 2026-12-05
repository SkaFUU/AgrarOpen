Neu in 0.1.31 – Quellcode offen, Hof-Server mit Docker

**Wichtig beim Update**
- Keine neue Datenbank-Stufe. Die Reihenfolge ist egal: Hof-Server zuerst schadet nicht, Geräte zuerst auch nicht.

**Quellcode**
- AgrarOpen ist jetzt Open Source (AGPL-3.0). Unter „Über AgrarOpen“ führt ein Link zum Quellcode – in der App und auf der Seite des Hof-Servers.

**Hof-Server mit Docker**
- Den Hof-Server gibt es jetzt auch als Docker-Image (ghcr.io/skafuu/agraropen) für PC, NAS und Raspberry Pi (amd64 und arm64).
- Zum Einrichten reicht die Datei docker-compose.yml aus dem Release und „docker compose up -d“. Die Anleitung hat dazu einen eigenen Abschnitt „Mit Docker“.
- Update im Docker: „docker compose pull && docker compose up -d“. Der Befehl steht beim Update auch in der App, mit Knopf zum Kopieren. Die Daten bleiben im Volume erhalten.
- Wer den Hof-Server bisher selbst mit „docker compose up -d --build“ gebaut hat: die neue docker-compose.yml aus dem Release in **denselben Ordner** legen (der Ordnername gehört zum Namen des Daten-Volumes), dann „docker compose pull && docker compose up -d“. Die Daten bleiben erhalten.

**Rechtstexte**
- Nutzungsbedingungen und Datenschutz liegen jetzt direkt auf www.mt-automation.at. Die Nutzungsbedingungen nennen die AGPL-Lizenz, der Datenschutz die Downloads und das Docker-Image.
