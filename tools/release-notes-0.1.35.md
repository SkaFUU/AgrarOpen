Neu in 0.1.35 – Hof-Server verrät Fremden weniger, Abgleich robuster, ersetzte Geräte verlieren nichts

**Wichtig beim Update**
- Keine neue Datenbank-Stufe. Am besten zuerst den Hof-Server aktualisieren, dann die Geräte.
- Apps bis 0.1.34 zeigen bei einem aktualisierten Hof-Server vor dem Verbinden „1 Schläge · 1 Arbeiten“ und merken sich beim Verbinden als Namen „Hof-Server“ statt dem Hofnamen. Es gehen keine Daten verloren. Ein Update der App behebt das.
- Im Browser übernimmt „Adresse ändern“ eine neue Adresse nur, wenn dort ein Hof-Server ab 0.1.35 läuft. Bei einem älteren meldet die App, dass zuerst der Hof-Server aktualisiert werden muss.

**Hof-Server**
- Geräte, die noch nicht verbunden sind, erfahren weder den Hofnamen noch die Zahl der Schläge und Arbeiten. Sie sehen nur, ob schon ein Betrieb da ist. Auch die Suche im Heimnetz nennt den Hofnamen nicht mehr.
- Ist die Datenbank gerade kurz belegt, wartet der Abgleich bis zu 5 Sekunden, statt mit einem Fehler abzubrechen.
- „Adresse ändern“ im Browser: Bevor das Gerät seinen Schlüssel an die neue Adresse schickt, muss sich der Hof-Server dort ausweisen. Ein anderer Server im Heimnetz bekommt den Schlüssel so nicht. Der Hof-Server weist sich nur unter seinen eigenen Adressen aus: seine IPv4-Adressen im Heimnetz, der Rechnername (auch mit .local, .lan, .home) und die Namen in AGRAROPEN_NAMES. Wer ihn über einen anderen Namen (z. B. name.fritz.box) oder eine IPv6-Adresse aufruft, trägt diese in AGRAROPEN_NAMES ein. In Docker gelten die Namen aus AGRAROPEN_NAMES und localhost, mit network_mode: host auch die Adressen des Rechners.

**Geräte**
- Wird ein Gerät durch ein neues ersetzt oder entfernt, verliert es beim Neu-Verbinden mit demselben Hof nichts mehr: Einträge, die es noch nicht abgeglichen hat, bleiben erhalten und werden zum Abgleich vorgemerkt. Der Hof-Server prüft die Rechte wie immer.
- Beim Zulassen einer Anfrage mit „ersetzt Gerät …“ sagt die App das jetzt auch so.
