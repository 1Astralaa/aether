; Added to the setup that Tauri makes. Save this file as UTF-8 without BOM.

; Something can use the old program just as a quiet setup replaces it: Aether itself, which is still closing, or an
; antivirus looking at it. Left alone, Tauri's setup forces whatever that is to close, stops if it isn't allowed to,
; or skips the file, so that the old Aether opens again. This waits for up to 15 seconds until the old program is free,
; then moves it out of the way. Nothing can be using the new one, because it isn't there yet.
; If it never gets free, such as when Aether has stopped responding, Tauri's setup does what it always does.

; 1 once the old program is out of the way.
Var AetherMoved

!macro NSIS_HOOK_PREINSTALL
  ${If} ${Silent}
  ${AndIf} ${FileExists} "$INSTDIR\${MAINBINARYNAME}.exe"
    Push $0
    Push $1
    ${For} $1 1 150
      ; Windows lets a program that is still open be moved, so this first opens it for writing, which needs it to have closed.
      ClearErrors
      FileOpen $0 "$INSTDIR\${MAINBINARYNAME}.exe" a
      ${IfNot} ${Errors}
        FileClose $0
        Delete "$INSTDIR\${MAINBINARYNAME}-before.exe"
        ClearErrors
        Rename "$INSTDIR\${MAINBINARYNAME}.exe" "$INSTDIR\${MAINBINARYNAME}-before.exe"
        ${IfNot} ${Errors}
          StrCpy $AetherMoved 1
          ${ExitFor}
        ${EndIf}
      ${EndIf}
      Sleep 100
    ${Next}
    ClearErrors
    Pop $1
    Pop $0
  ${EndIf}
!macroend

!macro NSIS_HOOK_POSTINSTALL
  ${If} ${Silent}
    ; Tauri's setup skips a file it can't write, so this tries again. The program is in the setup once, however often it is named.
    ${If} $AetherMoved != 1
    ${OrIfNot} ${FileExists} "$INSTDIR\${MAINBINARYNAME}.exe"
      Push $1
      SetOverwrite try
      ${For} $1 1 150
        ClearErrors
        File "${MAINBINARYSRCPATH}"
        ${IfNot} ${Errors}
          ${ExitFor}
        ${EndIf}
        Sleep 100
      ${Next}
      SetOverwrite on
      Pop $1
    ${EndIf}
    ; An old Aether is better than none.
    ${If} ${FileExists} "$INSTDIR\${MAINBINARYNAME}.exe"
      Delete "$INSTDIR\${MAINBINARYNAME}-before.exe"
    ${ElseIf} $AetherMoved = 1
      Rename "$INSTDIR\${MAINBINARYNAME}-before.exe" "$INSTDIR\${MAINBINARYNAME}.exe"
    ${EndIf}
    ClearErrors
  ${EndIf}
  ; Windows goes on showing Aether's old logo on the taskbar until it's told to look again, which Aether does itself in logo.rs.
  ; Doing it from here didn't work. Stopped after 15 seconds, so that nothing it waits for can hold up an update.
  Push $0
  nsExec::Exec /TIMEOUT=15000 '"$INSTDIR\${MAINBINARYNAME}.exe" --refresh-logo'
  Pop $0
  Pop $0
  ClearErrors
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  Delete "$INSTDIR\${MAINBINARYNAME}-before.exe"
!macroend
