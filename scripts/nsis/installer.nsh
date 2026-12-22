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
