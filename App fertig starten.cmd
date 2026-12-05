@echo off
rem Baut die fertige App (mit Offline-Speicher) und startet sie. Am PC unter https://localhost:4173
rem kann man sie dann im Browser ueber das Symbol in der Adresszeile installieren.
cd /d "%~dp0app"
if not exist node_modules (
  echo Bausteine werden installiert ...
  call npm install
)
call npm run build
echo.
echo AgrarOpen (fertige App) startet. Am PC: https://localhost:4173
echo Installieren: im Browser rechts in der Adresszeile auf "App installieren".
echo Am Handy geht Installieren und Offline erst mit dem eigenen Server (gueltiges Zertifikat).
echo Beenden: dieses Fenster schliessen.
echo.
call npx vite preview
pause
