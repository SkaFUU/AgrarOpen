@echo off
rem Baut build\AgrarOpen-<version>.apk (braucht Java 21 und das Android SDK, legt beim ersten Mal den App-Schluessel an)
cd /d "%~dp0"
node tools\build-android.mjs
pause
