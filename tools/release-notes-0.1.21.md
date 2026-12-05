Neu in 0.1.21

**Bitte zuerst den Hof-Server aktualisieren, danach die Handys und PCs.** Diese Version bringt keine neue Datenbank-Stufe: Ältere Apps funktionieren mit dem neuen Hof-Server weiter.

**Geräte verbinden ohne Hof-Code: „Zugang anfragen“**
- Ein neues Handy oder ein neuer PC braucht den Hof-Code nicht mehr. Am neuen Gerät den Namen eintragen und **„Zugang anfragen“** tippen. Es erscheint eine **Prüfzahl**.
- Ein Betriebsführer bestätigt an seinem eigenen Handy oder PC (*Einrichten → Geräte & Hof-Server → Anfragen*). Dort steht dieselbe Zahl, und er wählt die Rolle (Mitarbeiter, Ansehen, Betriebsführer). Auf **„Heute“** erscheint ein Hinweis, wenn eine Anfrage wartet.
- **Neues Handy statt altem:** Beim Bestätigen „ersetzt ein bestehendes Gerät“ wählen. Das neue Gerät übernimmt Einträge und Rechte des alten, das alte gleicht danach nicht mehr ab.
- Der Hof-Code bleibt für das erste Gerät am Hof und für den Notfall.

**Geräte aufräumen**
- Gesperrte Geräte lassen sich jetzt **entfernen**. Ihre Arbeiten bleiben, mit dem Namen bei „eingetragen von“.
- Geräte, die seit über 30 Tagen nicht abgeglichen haben, sind in der Liste markiert.

**Proxmox**
- Der Befehl, mit dem man den Hof-Code später wieder anzeigt, ist korrigiert: `pct exec <Nummer> -- /usr/local/bin/agraropen`.
