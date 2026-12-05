@echo off
rem Baut build\AgrarOpen-Setup-<version>.exe (braucht Node.js und Inno Setup 6: winget install JRSoftware.InnoSetup)
cd /d "%~dp0app"
if not exist node_modules (
  echo Bausteine werden installiert ...
  call npm install
)
cd /d "%~dp0"
node tools\build-windows.mjs
pause
