; Talby installer customisations (electron-builder nsis.include; installer target only).
; PKG-006: uninstalling keeps the person's data, so tell them where it is and how to remove it.
; Silent uninstalls and the uninstall step of an automatic update stay quiet.
!macro customUnInstall
  ${ifNot} ${isUpdated}
    ; "Start with Windows" (CAT-A400) must not outlive the app.
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "Talby"
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run" "Talby"
    IfSilent talby_uninstall_note_done
    MessageBox MB_OK|MB_ICONINFORMATION "Talby has been removed.$\r$\n$\r$\nYour conversations, memory and settings were kept, so reinstalling Talby picks up where you left off. They are in:$\r$\n$APPDATA\${APP_FILENAME}$\r$\n(or in the folder you chose in Talby's About window).$\r$\n$\r$\nTo remove them too, delete that folder."
    talby_uninstall_note_done:
  ${endIf}
!macroend

; CAT-A424: open the file, press Install, and Talby opens by itself. One question (where), no finish page.
; Talby is always installed for the person running setup, so "for everyone or just me?" is never asked.
!macro customInstallMode
  StrCpy $isForceCurrentInstall "1"
!macroend

!ifndef BUILD_UNINSTALLER
  !define MUI_DIRECTORYPAGE_TEXT_TOP "Press Install and Talby opens by itself when it is ready. No administrator password is needed.$\r$\n$\r$\nTo keep Talby on another drive, choose Browse first."
  ; There is one page, so there is nothing to go back to.
  !define MUI_CUSTOMFUNCTION_GUIINIT talbyNoBack
  Function talbyNoBack
    GetDlgItem $0 $HWNDPARENT 3
    System::Call 'user32::DestroyWindow(p r0)'
  FunctionEnd
!endif

; Runs only after a successful install: a failed one stops on its own page and says what went wrong.
!macro customFinishPage
  AutoCloseWindow true
  Function talbyOpenAndLeave
    HideWindow
    ${if} ${isUpdated}
      StrCpy $1 "--updated"
    ${else}
      StrCpy $1 ""
    ${endif}
    ${StdUtils.ExecShellAsUser} $0 "$launchLink" "open" "$1" ; StartApp's own steps; that macro may only be used once
    !insertmacro quitSuccess
  FunctionEnd
  Page custom talbyOpenAndLeave
!macroend
