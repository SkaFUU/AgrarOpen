; AgrarOpen – Installationsprogramm für Windows (Inno Setup 6)
; Wird von tools/build-windows.mjs übersetzt; die Programmdateien liegen dann in build\win\AgrarOpen.
; Daten liegen NICHT im Programmordner, sondern unter %LOCALAPPDATA%\AgrarOpen\Server – sie bleiben beim Deinstallieren erhalten.

#ifndef AppVer
  #define AppVer "0.1.0"
#endif
#ifndef AppVerNum
  #define AppVerNum "0.1.0.0"
#endif
#define Src "..\build\win\AgrarOpen"
#define Rule "AgrarOpen Hof-Server"

[Setup]
AppId={{6F3A2C1E-7B84-4D5A-9E0F-2A1C8B7D4E61}
AppName=AgrarOpen
AppVersion={#AppVer}
AppVerName=AgrarOpen {#AppVer}
AppPublisher=AgrarOpen
AppSupportURL=https://github.com/SkaFUU/AgrarOpen
; Datei-Eigenschaften des Installationsprogramms (Details)
AppCopyright=© 2026 Michael Thallmayer (MT-Automation)
VersionInfoVersion={#AppVerNum}
VersionInfoProductVersion={#AppVerNum}
VersionInfoProductTextVersion={#AppVer}
VersionInfoTextVersion={#AppVer}
VersionInfoProductName=AgrarOpen
VersionInfoDescription=AgrarOpen Setup
VersionInfoCopyright=© 2026 Michael Thallmayer (MT-Automation)
DefaultDirName={autopf}\AgrarOpen
DisableProgramGroupPage=yes
DisableDirPage=auto
PrivilegesRequired=admin
UsedUserAreasWarning=no
OutputDir=..\build
OutputBaseFilename=AgrarOpen-Setup-{#AppVer}
SetupIconFile={#Src}\agraropen.ico
UninstallDisplayIcon={app}\AgrarOpen.exe
UninstallDisplayName=AgrarOpen
Compression=lzma2/max
SolidCompression=yes
WizardStyle=modern
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
CloseApplications=no

[Languages]
Name: "de"; MessagesFile: "compiler:Languages\German.isl"

[Messages]
de.FinishedLabel=AgrarOpen ist eingerichtet. Der Hof-Server läuft ab jetzt im Hintergrund – sein Symbol ist rechts unten neben der Uhr. Rechtsklick darauf → „Andere Geräte verbinden“ zeigt Adresse und Hof-Code für das Handy.

[Tasks]
Name: "autostart"; Description: "Hof-Server mit Windows starten (empfohlen – dann können Handys jederzeit abgleichen, wenn der PC an ist)"
Name: "desktopicon"; Description: "Symbol auf dem Desktop"

[Files]
Source: "{#Src}\*"; DestDir: "{app}"; Flags: recursesubdirs createallsubdirs ignoreversion

[InstallDelete]
; alte App-Dateien weg, sonst sammeln sich die Versionen im Ordner "web"
Type: filesandordirs; Name: "{app}\web"

[Icons]
Name: "{autoprograms}\AgrarOpen"; Filename: "{app}\AgrarOpen.exe"; Comment: "Hof-Server starten und App öffnen"
Name: "{autoprograms}\AgrarOpen – Handy verbinden"; Filename: "{app}\AgrarOpen.exe"; Parameters: "--verbinden"; Comment: "Adresse und Hof-Code für Handy und andere PCs"
Name: "{autodesktop}\AgrarOpen"; Filename: "{app}\AgrarOpen.exe"; Tasks: desktopicon

[Registry]
Root: HKCU; Subkey: "Software\Microsoft\Windows\CurrentVersion\Run"; ValueType: string; ValueName: "AgrarOpen"; ValueData: """{app}\AgrarOpen.exe"" --autostart"; Flags: uninsdeletevalue; Tasks: autostart
Root: HKCU; Subkey: "Software\AgrarOpen"; Flags: uninsdeletekeyifempty

[Run]
; Firewall: Handys und andere PCs im Heimnetz dürfen den Hof-Server erreichen – nur aus privaten Netzen, nur dieses Programm.
; Neben dem eigenen Subnetz auch die übrigen privaten Bereiche: Geräte über VPN (WireGuard/OpenVPN am Router, Tailscale = 100.64/10)
; kommen meist aus einem anderen Bereich. Aus dem Internet (öffentliche Adressen) bleibt es zu.
; (ohne festen Port, damit "Port ändern" im Menü ohne neue Regel funktioniert)
Filename: "{sys}\netsh.exe"; Parameters: "advfirewall firewall delete rule name=""{#Rule}"""; Flags: runhidden; StatusMsg: "Firewall wird eingerichtet …"
Filename: "{sys}\netsh.exe"; Parameters: "advfirewall firewall add rule name=""{#Rule}"" dir=in action=allow program=""{app}\node.exe"" protocol=TCP remoteip=localsubnet,10.0.0.0/8,172.16.0.0/12,192.168.0.0/16,100.64.0.0/10 profile=any"; Flags: runhidden
; UDP: die Handy-App sucht den Hof-Server im Heimnetz (Rundruf an Port 8443) – gleiche Regel, gleicher Name
Filename: "{sys}\netsh.exe"; Parameters: "advfirewall firewall add rule name=""{#Rule}"" dir=in action=allow program=""{app}\node.exe"" protocol=UDP localport=8443 remoteip=localsubnet,10.0.0.0/8,172.16.0.0/12,192.168.0.0/16,100.64.0.0/10 profile=any"; Flags: runhidden
Filename: "{app}\AgrarOpen.exe"; Description: "AgrarOpen jetzt starten"; Flags: postinstall nowait skipifsilent runasoriginaluser
; Update aus der App (still): danach gleich wieder im Hintergrund starten
Filename: "{app}\AgrarOpen.exe"; Parameters: "--autostart"; Flags: nowait runasoriginaluser; Check: WizardSilent

[UninstallRun]
Filename: "{sys}\taskkill.exe"; Parameters: "/F /IM AgrarOpen.exe"; Flags: runhidden; RunOnceId: "stop"
Filename: "{sys}\netsh.exe"; Parameters: "advfirewall firewall delete rule name=""{#Rule}"""; Flags: runhidden; RunOnceId: "firewall"

[Code]
// Beim Aktualisieren läuft das Programm meist noch – vorher beenden (der Server stirbt mit)
function PrepareToInstall(var NeedsRestart: Boolean): String;
var R: Integer;
begin
  Exec(ExpandConstant('{sys}\taskkill.exe'), '/F /IM AgrarOpen.exe', '', SW_HIDE, ewWaitUntilTerminated, R);
  Sleep(800);
  Result := '';
end;
