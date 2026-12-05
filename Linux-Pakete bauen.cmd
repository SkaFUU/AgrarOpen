@echo off
rem Baut build\agraropen-<version>-linux-x64.tar.gz und -arm64.tar.gz (laedt beim ersten Mal Node fuer Linux)
cd /d "%~dp0"
node tools\build-linux.mjs
pause
