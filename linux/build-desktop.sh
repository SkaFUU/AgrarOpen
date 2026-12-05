#!/bin/bash
# Baut das Desktop-Programm für Linux als .deb – läuft in WSL (Ubuntu 24.04), gestartet von tools/build-desktop-linux.mjs.
#   build-desktop.sh <Projektordner unter /mnt/c/…> <Version> <Node-Version>
# Gebaut wird in einem Ordner in WSL: dort stören weder die Windows-Bausteine in node_modules noch das langsame /mnt/c.
set -e
ROOT=$1 VER=$2 NODE=$3
B=$HOME/agraropen-desktop-build
export PATH="$HOME/.cargo/bin:$B/node/bin:$PATH"
mkdir -p "$B/build/desktop" "$B/app"

if [ ! -x "$B/node/bin/node" ] || [ "$("$B/node/bin/node" -v)" != "$NODE" ]; then
  rm -rf "$B/node"; mkdir -p "$B/node"
  tar xzf "$ROOT/build/cache/node-$NODE-linux-x64.tar.gz" -C "$B/node" --strip-components=1
fi

# Quellen holen, den übersetzten Stand (target, node_modules) in WSL behalten
mkdir -p "$B/desktop"
rm -rf "$B/desktop/src-tauri/src" "$B/desktop/src-tauri/icons" "$B/desktop/src-tauri/capabilities"
tar -C "$ROOT/desktop" --exclude=node_modules --exclude=target -cf - . | tar -C "$B/desktop" -xf -
rm -rf "$B/app/dist"; cp -r "$ROOT/app/dist" "$B/app/dist"

# Server-Teil: genau das Linux-Paket, das auch auf Proxmox läuft
rm -rf "$B/build/desktop/server" "$B/build/desktop/agraropen"
tar xzf "$ROOT/build/agraropen-$VER-linux-x64.tar.gz" -C "$B/build/desktop"
mv "$B/build/desktop/agraropen" "$B/build/desktop/server"

cd "$B/desktop"
# Keine Pfade des Bau-Rechners im Programm (A19): Quellpfade der Crates und des Projekts umleiten
export RUSTFLAGS="--remap-path-prefix=$HOME=~ --remap-path-prefix=$B=agraropen"
npm install --no-audit --no-fund --loglevel=error
npx tauri build --bundles deb --config "{\"version\":\"$VER\",\"build\":{\"beforeBuildCommand\":\"\"}}"
cp "src-tauri/target/release/bundle/deb/AgrarOpen_${VER}_amd64.deb" "$ROOT/build/AgrarOpen-$VER-amd64.deb"
ls -la "$ROOT/build/AgrarOpen-$VER-amd64.deb"
