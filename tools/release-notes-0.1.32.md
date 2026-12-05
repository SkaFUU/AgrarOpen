Neu in 0.1.32 – Feinschliff beim Verbinden, Docker mit .env

**Wichtig beim Update**
- Keine neue Datenbank-Stufe. Die Reihenfolge ist egal: Hof-Server zuerst schadet nicht, Geräte zuerst auch nicht.

**Verbinden**
- Adress- und Code-Felder korrigieren nicht mehr automatisch und schreiben nicht mehr groß. Eine Adresse mit „Https://“ wird trotzdem angenommen.
- Auf der Seite „Mit Hof-Server verbinden“ gibt es nur noch einen roten Hauptknopf: ohne Code „Zugang anfragen“, sobald ein Code da ist (gescannt oder eingetippt) „Mit Code verbinden“. Nach einem Scan wird nicht mehr „Zugang anfragen“ angeboten.
- Ist eine Einladung abgelaufen, sagt die Meldung jetzt auch, was zu tun ist: am Betriebsführer-Gerät eine neue Einladung erstellen lassen.
- „Abbrechen“ bei „Zugang anfragen“ zieht die Anfrage jetzt auch am Hof-Server zurück – sie verschwindet beim Betriebsführer. Dafür muss der Hof-Server 0.1.32 haben; bei älteren bleibt sie wie bisher bis zum Ablauf (10 Minuten) stehen.

**Update-Fenster**
- „Was ist neu?“ zeigt die Neuerungen jetzt lesbar formatiert statt mit Sternchen und Rauten.

**Hof-Server mit Docker**
- Port und Adresse stehen jetzt in einer eigenen Datei .env neben der docker-compose.yml. So muss die docker-compose.yml nicht mehr bearbeitet werden und kann bei einem Update einfach ersetzt werden.
- Wer die bisherige docker-compose.yml geändert hat (z. B. AGRAROPEN_NAMES oder den Port): die Werte in die Datei .env übernehmen, dann die neue docker-compose.yml aus dem Release in denselben Ordner legen. Ohne .env läuft alles wie bisher mit Port 8443. Die Anleitung beschreibt das im Abschnitt „Mit Docker“.

**Windows**
- Programm und Installationsprogramm zeigen unter Eigenschaften → Details jetzt Version, Produktname und Copyright.
- Hinweise zu Windows-Pfaden und zum Hof-Code sind kürzer und genauer.
