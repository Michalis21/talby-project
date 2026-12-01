; Talby portable handoff (r5.8).
; A second launch of the portable exe used to unpack ~600 MB before Electron's
; single-instance lock could hand off to the running copy. Talby's main process
; writes %APPDATA%\talby-desktop\portable-instance.txt (UTF-16LE: pid, exe path).
; If that pid is alive and is that exe, start the already-unpacked exe with the
; same arguments (it hands off to the running window at once) and skip unpacking.
; Any doubt (no file, dead pid, other image, unreadable) falls through to the
; normal unpack, so this can never stop Talby from starting.

Function TalbyTrimLine
  Exch $0
  Push $1
  talby_trim_loop:
    StrCpy $1 $0 1 -1
    StrCmp $1 "$\r" talby_trim_cut
    StrCmp $1 "$\n" talby_trim_cut
    StrCmp $1 " " talby_trim_cut
    Goto talby_trim_done
  talby_trim_cut:
    StrCpy $0 $0 -1
    Goto talby_trim_loop
  talby_trim_done:
  Pop $1
  Exch $0
FunctionEnd

Function TalbyPortableHandoff
  ClearErrors
  FileOpen $0 "$APPDATA\talby-desktop\portable-instance.txt" r
  IfErrors talby_handoff_done
  FileReadUTF16LE $0 $1
  FileReadUTF16LE $0 $2
  FileClose $0
  Push $1
  Call TalbyTrimLine
  Pop $1
  Push $2
  Call TalbyTrimLine
  Pop $2
  StrCmp $1 "" talby_handoff_done
  StrCmp $2 "" talby_handoff_done
  IfFileExists "$2" 0 talby_handoff_done
  IntOp $3 $1 + 0
  IntCmp $3 0 talby_handoff_done talby_handoff_done 0
  ; PROCESS_QUERY_LIMITED_INFORMATION = 0x1000
  System::Call 'kernel32::OpenProcess(i 0x1000, i 0, i r3) p .r4'
  IntPtrCmp $4 0 talby_handoff_done
  StrCpy $5 0
  System::Call 'kernel32::GetExitCodeProcess(p r4, *i .r5) i .r6'
  StrCpy $7 ""
  StrCpy $8 1024
  System::Call 'kernel32::QueryFullProcessImageNameW(p r4, i 0, w .r7, *i r8r8) i .r9'
  System::Call 'kernel32::CloseHandle(p r4)'
  IntCmp $6 0 talby_handoff_done
  ; STILL_ACTIVE = 259
  IntCmp $5 259 0 talby_handoff_done talby_handoff_done
  IntCmp $9 0 talby_handoff_done
  ; StrCmp is case-insensitive, as Windows paths are.
  StrCmp $7 $2 0 talby_handoff_done
  ${StdUtils.GetAllParameters} $R0 0
  Exec '"$2" $R0'
  Quit
  talby_handoff_done:
FunctionEnd
