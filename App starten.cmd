@echo off
rem Startet AgrarOpen zum Testen. Beim ersten Mal werden die Bausteine geladen (dauert kurz).
cd /d "%~dp0app"
if not exist node_modules (
  echo Bausteine werden installiert ...
  call npm install
)
echo.
echo AgrarOpen startet. Am PC: https://localhost:5173
echo Am Handy im selben WLAN die "Network"-Adresse unten eingeben.
echo Beim ersten Aufruf warnt der Browser vor dem Zertifikat: "Erweitert" - "Trotzdem fortfahren".
echo Beenden: dieses Fenster schliessen.
echo.
call npm run dev
pause
