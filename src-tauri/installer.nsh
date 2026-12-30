; Added to the setup that Tauri makes. Save this file as UTF-8 without BOM.

; Whether a quiet setup has put the new program in place.
Var AetherReplaced

; Something can use the old program just as a quiet setup replaces it: Aether itself, which is still closing, or an
; antivirus looking at it. Tauri's setup tries once and then skips the file, so the old Aether would open again.
; This replaces it and keeps trying for up to 15 seconds. Only the replacing itself shows that it can be done: the
; program can be free one moment and in use the next. Each file is in the setup once, however often it is named here.
!macro REPLACE_AETHER
  ${If} ${Silent}
  ${AndIf} $AetherReplaced != 1
    Push $1
    SetOverwrite try
    ${For} $1 1 150
      ClearErrors
      File "${MAINBINARYSRCPATH}"
      ${IfNot} ${Errors}
        StrCpy $AetherReplaced 1
        ${ExitFor}
      ${EndIf}
      Sleep 100
    ${Next}
    SetOverwrite on
    ClearErrors
    Pop $1
  ${EndIf}
!macroend

!macro NSIS_HOOK_PREINSTALL
  !insertmacro REPLACE_AETHER
!macroend

; Tauri's setup closes an Aether that is still open after that wait, so this tries again.
!macro NSIS_HOOK_POSTINSTALL
  !insertmacro REPLACE_AETHER
!macroend
