; AgrarOpen – Ergänzungen zum Installationsprogramm (Tauri NSIS-Hooks)
; Hof-Server-Teil: Windows-Dienst „AgrarOpen“ (desktop/src-tauri/src/dienst.rs)

!macro NSIS_HOOK_PREINSTALL
  ; Update: laufenden Dienst anhalten, sonst sind node.exe und agraropen.exe gesperrt
  nsExec::Exec 'sc.exe stop AgrarOpen'
  Pop $0
  Sleep 2500
  ; altes AgrarOpen (bis 0.1.12, Inno Setup, gleicher Ordner) entfernen.
  ; Seine Daten (%LOCALAPPDATA%\AgrarOpen\Server) bleiben – der Dienst übernimmt sie unten mit gleichem Hof-Code.
  StrCpy $R9 ""
  ReadRegStr $0 HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\{6F3A2C1E-7B84-4D5A-9E0F-2A1C8B7D4E61}_is1" "UninstallString"
  StrCmp $0 "" ao_kein_altes
    DetailPrint "Bisheriges AgrarOpen wird ersetzt …"
    ExecWait '$0 /VERYSILENT /SUPPRESSMSGBOXES /NORESTART'
    StrCpy $R9 "alt"
  ao_kein_altes:
!macroend

!macro NSIS_HOOK_POSTINSTALL
  ; gab es den Dienst schon (Update) → wieder starten
  nsExec::Exec 'sc.exe query AgrarOpen'
  Pop $0
  StrCmp $0 "0" 0 ao_kein_dienst
    nsExec::Exec 'sc.exe start AgrarOpen'
    Pop $0
    Goto ao_fertig
  ao_kein_dienst:
  ; das alte Programm war ein Hof-Server → gleich als Dienst einrichten und seine Daten übernehmen
  StrCmp $R9 "alt" 0 ao_fertig
    DetailPrint "Hof-Server wird als Windows-Dienst eingerichtet …"
    nsExec::Exec '"$INSTDIR\agraropen.exe" --dienst-einrichten'
    Pop $0
  ao_fertig:
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  ; Dienst und Firewall-Regel entfernen – die Daten (%ProgramData%\AgrarOpen\Server) bleiben
  nsExec::Exec '"$INSTDIR\agraropen.exe" --dienst-entfernen'
  Pop $0
!macroend
