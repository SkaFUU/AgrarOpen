Neu in 0.1.33 – Vorbereitung für Google Play, sicherere Verbindung zum Hof-Server

**Wichtig beim Update**
- Keine neue Datenbank-Stufe. Die Reihenfolge ist egal: Hof-Server zuerst schadet nicht, Geräte zuerst auch nicht.

**Android**
- Die Handy-App kommt bald auch über Google Play. Es ist dieselbe App mit derselben Signatur wie die APK hier. Wer sie aus Google Play hat, bekommt Updates dann über Google Play, die App zeigt dort keinen eigenen Update-Hinweis.
- Die APK gibt es weiter hier bei den Releases, mit Update-Hinweis in der App wie bisher.
- Die Verbindung zum Hof-Server prüft das Zertifikat jetzt in der App selbst, gegen den gespeicherten Fingerabdruck. Nur der eigene Hof-Server wird angenommen, eine fremde Gegenstelle wird abgewiesen. Mehrere Anfragen laufen über eine Verbindung, der Abgleich wird dadurch schneller.
- Meldet sich der Hof-Server mit einem anderen Zertifikat, sagt die App das jetzt klar und fragt, ob neu gekoppelt werden soll. Sie sucht dann auch selbst nach dem Hof-Server unter einer neuen Adresse.
- Die Android-Sicherung über das Google-Konto und der Umzug auf ein neues Handy nehmen die Daten von AgrarOpen nicht mehr mit. Deine Betriebsdaten landen so nicht in einer Cloud. Sichern wie bisher über den Hof-Server oder „Sicherung herunterladen“.

**Anleitung**
- „Installieren“ und „Sicherung und Update“ beschreiben schon den Weg über Google Play (sobald verfügbar) und die APK.
