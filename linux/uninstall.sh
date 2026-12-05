#!/bin/sh
# AgrarOpen Hof-Server entfernen:  sudo sh /opt/agraropen/uninstall.sh
# Die Daten in /var/lib/agraropen bleiben – zum endgültigen Löschen danach:  sudo rm -r /var/lib/agraropen
set -e
[ "$(id -u)" = 0 ] || { echo "Bitte mit sudo starten."; exit 1; }
systemctl disable --now agraropen agraropen-update.path 2>/dev/null || true
rm -f /etc/systemd/system/agraropen.service /etc/systemd/system/agraropen-update.service /etc/systemd/system/agraropen-update.path /usr/local/bin/agraropen
systemctl daemon-reload
rm -rf /opt/agraropen
echo "AgrarOpen entfernt. Daten liegen noch in /var/lib/agraropen, Einstellungen in /etc/agraropen.conf."
