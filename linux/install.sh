#!/bin/sh
# AgrarOpen Hof-Server installieren oder aktualisieren – Debian, Ubuntu, Raspberry Pi OS, Proxmox-Container (LXC).
#   tar xzf agraropen-*-linux-*.tar.gz && cd agraropen && sudo sh install.sh
# Programm: /opt/agraropen   Daten: /var/lib/agraropen (bleiben beim Aktualisieren und Entfernen erhalten)
# Einstellungen (Port): /etc/agraropen.conf
set -e
[ "$(id -u)" = 0 ] || { echo "Bitte mit sudo starten:  sudo sh install.sh"; exit 1; }
command -v systemctl >/dev/null 2>&1 || { echo "systemd fehlt – auf diesem System bitte Docker verwenden (siehe README)."; exit 1; }
SRC=$(cd "$(dirname "$0")" && pwd)

if ! id agraropen >/dev/null 2>&1; then
  useradd --system --home-dir /var/lib/agraropen --shell /usr/sbin/nologin agraropen
fi
mkdir -p /var/lib/agraropen/update
chown agraropen:agraropen /var/lib/agraropen /var/lib/agraropen/update
chmod 700 /var/lib/agraropen

systemctl stop agraropen 2>/dev/null || true
rm -rf /opt/agraropen.neu
mkdir -p /opt/agraropen.neu
cp -r "$SRC/node" "$SRC/server.mjs" "$SRC/web" "$SRC/uninstall.sh" "$SRC/VERSION" /opt/agraropen.neu/
[ -f "$SRC/node-LICENSE" ] && cp "$SRC/node-LICENSE" /opt/agraropen.neu/
for f in LICENSE THIRD-PARTY-NOTICES.md; do [ -f "$SRC/$f" ] && cp "$SRC/$f" /opt/agraropen.neu/; done
chmod 755 /opt/agraropen.neu/node
rm -rf /opt/agraropen
mv /opt/agraropen.neu /opt/agraropen

if [ ! -f /etc/agraropen.conf ]; then
  cat > /etc/agraropen.conf <<'EOF'
# AgrarOpen Hof-Server – nach Änderungen:  sudo systemctl restart agraropen
# Port für Handys und andere PCs (https)
AGRAROPEN_PORT=8443
# Weitere Namen fürs Zertifikat, mit Komma getrennt (optional)
#AGRAROPEN_NAMES=hof.local
EOF
fi
cp "$SRC/agraropen.service" "$SRC/agraropen-update.service" "$SRC/agraropen-update.path" /etc/systemd/system/
cp "$SRC/agraropen" /usr/local/bin/agraropen
chmod 755 /usr/local/bin/agraropen

# Im Container (Proxmox): Adresse und Hof-Code in der Konsole vor der Anmeldung
CT=0
if [ -f "$SRC/agraropen-issue" ] && { systemd-detect-virt -c -q 2>/dev/null || [ -n "${AGRAROPEN_CT:-}" ]; }; then
  CT=1; cp "$SRC/agraropen-issue" /usr/local/sbin/agraropen-issue; chmod 755 /usr/local/sbin/agraropen-issue
  cp "$SRC/agraropen-issue.service" /etc/systemd/system/
fi

systemctl daemon-reload
systemctl enable --now agraropen >/dev/null 2>&1
systemctl enable --now agraropen-update.path >/dev/null 2>&1   # Update-Knopf in der App
[ $CT = 1 ] && systemctl enable agraropen-issue >/dev/null 2>&1 && { systemctl start --no-block agraropen-issue >/dev/null 2>&1 || true; }

# Firewall: nur wenn ufw eingeschaltet ist (sonst ist meist keine aktiv)
. /etc/agraropen.conf
if command -v ufw >/dev/null 2>&1 && ufw status 2>/dev/null | grep -q "Status: active"; then
  ufw allow "${AGRAROPEN_PORT:-8443}/tcp" >/dev/null && echo "Firewall (ufw): Port ${AGRAROPEN_PORT:-8443} freigegeben."
  ufw allow 8443/udp >/dev/null   # Handy-App sucht den Hof-Server im Heimnetz
fi

echo
echo "AgrarOpen $(cat /opt/agraropen/VERSION) ist installiert und startet ab jetzt mit dem Rechner."
sleep 3
/usr/local/bin/agraropen
