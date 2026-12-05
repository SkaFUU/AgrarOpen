#!/bin/sh
# Baut eine fertige Proxmox-Container-Vorlage: Debian 13 (schlank) mit AgrarOpen schon installiert und eingeschaltet.
#   sudo sh linux/build-lxc.sh <agraropen-…-linux-x64.tar.gz> <Zielordner>
# Läuft unter Debian/Ubuntu (auch WSL), braucht: debootstrap zstd debian-archive-keyring
# Wird von tools/build-proxmox.mjs aufgerufen.
set -eu
PKG=$(readlink -f "$1"); OUT=$(readlink -f "$2")
VER=$(tar xzf "$PKG" -O agraropen/VERSION)
SUITE=trixie
WORK=/var/tmp/agraropen-lxc
ROOT=$WORK/rootfs
NAME=debian-13-agraropen_${VER}-1_amd64.tar.zst

[ "$(id -u)" = 0 ] || { echo "Bitte als root starten."; exit 1; }
# Nur proc und /dev einhängen (nicht rekursiv) und nie löschen, solange etwas eingehängt ist
unmount() { umount -l "$ROOT/dev" 2>/dev/null || true; umount -l "$ROOT/proc" 2>/dev/null || true; }
clean() { unmount; if grep -q " $WORK/" /proc/mounts; then echo "Noch etwas eingehängt unter $WORK – nicht gelöscht."; exit 1; fi; rm -rf "$WORK"; }
clean; mkdir -p "$ROOT"

echo "» Debian $SUITE zusammenbauen"
debootstrap --variant=minbase --include=systemd,systemd-sysv,ifupdown,isc-dhcp-client,iproute2,iputils-ping,ca-certificates,tzdata,procps,less,nano,curl \
  "$SUITE" "$ROOT" http://deb.debian.org/debian >/dev/null

cat > "$ROOT/etc/apt/sources.list" <<EOF
deb http://deb.debian.org/debian $SUITE main
deb http://deb.debian.org/debian $SUITE-updates main
deb http://security.debian.org/debian-security $SUITE-security main
EOF
echo agraropen > "$ROOT/etc/hostname"
ln -sf /usr/share/zoneinfo/Europe/Vienna "$ROOT/etc/localtime"; echo Europe/Vienna > "$ROOT/etc/timezone"

echo "» AgrarOpen $VER hineinlegen"
mkdir -p "$ROOT/tmp/ao"; tar xzf "$PKG" -C "$ROOT/tmp/ao"
mount -t proc proc "$ROOT/proc"; mount --bind /dev "$ROOT/dev"
trap unmount EXIT
chroot "$ROOT" env AGRAROPEN_CT=1 sh /tmp/ao/agraropen/install.sh >/dev/null 2>&1 || true
chroot "$ROOT" systemctl enable agraropen >/dev/null 2>&1
chroot "$ROOT" systemctl enable agraropen-issue >/dev/null 2>&1 || true
[ -f "$ROOT/opt/agraropen/server.mjs" ] && [ -L "$ROOT/etc/systemd/system/multi-user.target.wants/agraropen.service" ] || { echo "Installation im Container fehlgeschlagen"; exit 1; }

# Adresse und Hof-Code in der Konsole: installiert install.sh (agraropen-issue)
[ -L "$ROOT/etc/systemd/system/multi-user.target.wants/agraropen-issue.service" ] || { echo "Konsolen-Anzeige fehlt"; exit 1; }

echo "» Aufräumen"
unmount
grep -q " $WORK/" /proc/mounts && { echo "Aushängen fehlgeschlagen – abgebrochen."; exit 1; }
rm -rf "$ROOT/tmp/ao" "$ROOT/var/cache/apt/archives/"*.deb "$ROOT/var/lib/apt/lists/"* "$ROOT/var/log/"*.log
: > "$ROOT/etc/machine-id"          # jeder Container bekommt seine eigene
rm -f "$ROOT/var/lib/dbus/machine-id"
rm -rf "$ROOT/var/lib/agraropen/"*  # Hof-Code und Zertifikat entstehen erst im echten Container

echo "» Packen"
mkdir -p "$OUT"
tar --numeric-owner -C "$ROOT" -cf - . | zstd -q -19 -T0 -o "$OUT/$NAME" -f
clean
echo "→ $NAME ($(du -h "$OUT/$NAME" | cut -f1))"
