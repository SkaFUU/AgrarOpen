# Häufige Fragen und Probleme
<!-- kurz: Einladung abgelaufen, Gerät findet den Hof-Server nicht, Zertifikatswarnung, Standort, Abgleich und mehr. -->

## Verbinden

### Die Einladung ist abgelaufen

Eine Einladung gilt einmal und 15 Minuten. Ist sie abgelaufen, meldet das neue Gerät „Der Code stimmt nicht oder die Einladung ist abgelaufen. Am Betriebsführer-Gerät eine neue Einladung erstellen lassen.“ Beim Betriebsführer steht „Diese Einladung ist abgelaufen und gilt nicht mehr.“ Tippe „Neu erstellen“ – gleicher Name, gleiche Rolle – und scanne den neuen QR-Code.

### Das Gerät findet den Hof-Server nicht

Prüfe der Reihe nach:

1. **Gleiches Netz?** Das Gerät muss im selben Heimnetz sein wie der Hof-Server. Ein Gäste-WLAN trennt die Geräte oft voneinander. Mobile Daten gehen nicht.
2. **Adresse richtig?** Mit `https://` und Port, z. B. `https://192.168.1.20:8443`. Die Adresse steht bei der Einladung.
3. **Läuft der Hof-Server?** Öffne die Adresse am PC im Browser. Kommt keine Seite, läuft der Hof-Server nicht oder der Rechner ist aus. Unter Linux zeigt `sudo agraropen` den Stand, `sudo agraropen log` das Protokoll.
4. **Mehrere Netzwerke?** Hat der Hof-Server mehrere Adressen, zeigt die Einladung sie zur Auswahl. Klappt es nicht, die andere Adresse versuchen.

### Der Browser warnt vor dem Zertifikat

Das ist beim eigenen Hof-Server normal. Er hat ein eigenes Zertifikat, keines aus dem Internet. Wähle *Erweitert* und *Weiter zu …*. Die Handy-App fragt nicht, wenn du mit dem QR-Code verbindest.

### „Zugang anfragen“: das Gerät verbindet sich nach dem Zulassen nicht

Öffne AgrarOpen am neuen Gerät. Es fragt beim Öffnen von selbst nach und verbindet sich, sobald der Betriebsführer „Zulassen“ getippt hat. Das geht auf jeder Seite, auch wenn schon der Musterhof am Gerät ist. Solange die Anfrage offen ist, steht auf *Heute* „Warte auf Bestätigung am Betriebsführer-Gerät“ mit der Prüfzahl. Steht „Die Anfrage ist abgelaufen“ oder „abgelehnt“, frag neu an. Die Anfrage gilt 10 Minuten.

### Die Adresse des Hof-Servers hat sich geändert

Das passiert, wenn der Router dem Hof-Server eine neue Adresse gibt oder du seinen Port änderst.

- **Handy-App und PC-Programm** suchen ihn dann von selbst im WLAN. Finden sie denselben Hof-Server unter einer neuen Adresse, übernehmen sie sie und sagen „Hof-Server unter neuer Adresse gefunden.“ Ein anderer Hof-Server wird nie übernommen.
- **Von Hand** (auch im Browser): *Einrichten → Geräte & Hof-Server* → „Adresse ändern“, neue Adresse eintragen, „Übernehmen“. Die App prüft, ob dort derselbe Hof-Server läuft. Sonst steht „Das ist ein anderer Hof-Server.“ Daten und Verbindung bleiben. Das macht jedes Gerät für sich. Im Browser muss der Hof-Server mindestens Version 0.1.35 haben und die Adresse als seine eigene kennen. Rufst du ihn über einen anderen Namen oder eine IPv6-Adresse auf, trag diese beim Hof-Server in `AGRAROPEN_NAMES` ein.

Damit es gar nicht erst passiert: Richte im Router eine feste Zuweisung (DHCP-Reservierung) für den Hof-Server ein.

### Kein Betriebsführer-Gerät mehr da

Nimm den Hof-Code (Notweg). Siehe [Hof-Code: der Notweg](04-geraete-verbinden.md#hof-code-der-notweg).

### Ein Handy ist verloren gegangen

*Einrichten → Geräte & Hof-Server → Geräte und Personen*: beim Handy „Sperren“. Es gleicht dann nicht mehr ab. Danach kannst du es „Entfernen“. Seine Arbeiten bleiben.

## Abgleich

### Wie sehe ich, ob alles beim Hof-Server ist?

Unter *Einrichten → Geräte & Hof-Server* steht „Zuletzt abgeglichen“ und „Noch nicht am Server“. Steht dort „nichts – alles abgeglichen“, ist alles drüben. „Jetzt abgleichen“ gleicht sofort ab.

### Am Feld ist kein Netz

Arbeite einfach weiter. Alles bleibt am Handy vorgemerkt und geht an den Hof-Server, sobald du wieder im WLAN daheim bist.

### „Hof-Server ist älter als diese App“

Du hast ein Gerät vor dem Hof-Server aktualisiert. Aktualisiere den Hof-Server. Siehe [Sicherung und Update](11-sicherung-und-update.md#hinweis-hof-server-ist-aelter-als-diese-app).

## App und Karte

### „Standort nicht verfügbar – in den Einstellungen des Geräts erlauben“

Du hast die Frage nach dem Standort abgelehnt. Erlaube ihn in den Einstellungen des Handys für AgrarOpen (im Browser: für die Seite) und tippe „Mein Standort“ noch einmal.

### „Dieser Browser speichert hier nicht dauerhaft“

Der Browser speichert nur dauerhaft, wenn die Seite über `https` kommt. Öffne AgrarOpen über die `https://`-Adresse des Hof-Servers oder nimm die App bzw. das Programm.

### Das Lager ist negativ

Du hast mehr eingetragen, als laut Lager da war. Trag den fehlenden Zukauf nach: auf *Heute* „Zukauf eintragen“ oder beim Mittel unter *Einrichten → Betriebsmittel*.

### Vom Musterhof zum eigenen Betrieb

*Einrichten → Sicherung → Erweitert*, dann bei „Neu beginnen“ „Leer beginnen“. Achtung: Das löscht alle Daten auf diesem Gerät. Mit Hof-Server: Verbinde das Gerät stattdessen mit dem Hof-Server. Der Musterhof wird dabei durch die Daten des Hofs ersetzt.

### Wo melde ich einen Fehler?

Beschreib, was du gemacht hast und was passiert ist, und schick es an die Adresse im [Impressum](https://www.mt-automation.at/impressum.html).
