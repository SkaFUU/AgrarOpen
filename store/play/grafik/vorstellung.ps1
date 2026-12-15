# Vorstellungsgrafik 1024x500 fuer Google Play aus vorstellung.html erzeugen (Edge headless, eigenes Profil im TEMP)
$ErrorActionPreference = 'Stop'
$edge = "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe"
if (-not (Test-Path $edge)) { $edge = "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe" }
$here = $PSScriptRoot
$profil = Join-Path $env:TEMP ('ao-grafik-' + [guid]::NewGuid())
foreach ($l in 'de', 'en') {
  $out = Join-Path $here "vorstellung-1024x500-$l.png"
  $url = ([uri](Join-Path $here 'vorstellung.html')).AbsoluteUri + "?lang=$l"
  & $edge --headless=new --disable-gpu --hide-scrollbars --user-data-dir="$profil" --window-size=1024,500 --virtual-time-budget=3000 --screenshot="$out" $url | Out-Null
  Start-Sleep -Milliseconds 500
  Write-Output "$l -> $out"
}
Remove-Item -Recurse -Force $profil -ErrorAction SilentlyContinue
