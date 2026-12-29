; Added to the setup that Tauri makes. Save this file as UTF-8 without BOM.

; An update starts its setup just before Aether closes. Windows can hold on to the old program for a moment after that,
; and a quiet setup skips any file it can't replace, so the old Aether would open again. This waits for up to 15 seconds.
!macro NSIS_HOOK_PREINSTALL
  ${If} ${Silent}
  ${AndIf} ${FileExists} "$INSTDIR\${MAINBINARYNAME}.exe"
    Push $0
    Push $1
    ${For} $1 1 150
      ; Opens it for writing without changing it, which only works once nothing is using it.
      ClearErrors
      FileOpen $0 "$INSTDIR\${MAINBINARYNAME}.exe" a
      ${IfNot} ${Errors}
        FileClose $0
        ${ExitFor}
      ${EndIf}
      Sleep 100
    ${Next}
    ClearErrors
    Pop $1
    Pop $0
  ${EndIf}
!macroend
