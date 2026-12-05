@echo off
rem Startet den AgrarOpen Hof-Server zum Testen. Spaeter kommt dafuer ein Installationsprogramm mit Autostart.
cd /d "%~dp0app"
if not exist node_modules (
  echo Bausteine werden installiert ...
  call npm install
)
echo App wird gebaut ...
call npm run build >nul
cd /d "%~dp0"
echo.
echo Handy/PC: die Adresse unten im Browser oeffnen, Zertifikatswarnung bestaetigen.
echo Neuer Hof-Server: "Hof einrichten" - das erste Geraet wird Betriebsfuehrer.
echo Weitere Geraete: Einladung (Geraet hinzufuegen) oder "Zugang anfragen". Hof-Code = Notweg.
echo Beenden: dieses Fenster schliessen.
node --no-warnings server\main.ts
pause
