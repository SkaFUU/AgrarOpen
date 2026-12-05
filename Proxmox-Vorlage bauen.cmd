@echo off
rem Baut build\debian-13-agraropen_<version>-1_amd64.tar.zst (braucht WSL mit Ubuntu: apt install debootstrap zstd debian-archive-keyring)
cd /d "%~dp0"
node tools\build-proxmox.mjs
pause
