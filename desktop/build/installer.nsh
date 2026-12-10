; EON's uninstaller: remove the install folder, and log what happened.
;
; electron-builder's uninstaller deletes every file and leaves the directory behind - measured on EON
; 1.12.14 itself (run 48522722928, oneClick default) and on FORGE 1.0.20 - because the uninstaller
; cannot remove the directory it is running out of. The removal therefore happens from a detached
; command after it has exited.
;
; The macro is the shared one in aethon-desktop, tools/release/nsis/uninstall-cleanup.nsh, fetched at a
; pinned commit by .github/workflows/desktop-release.yml before packaging: one copy of it, not a second
; one grown here. The app's own data folder is left alone, because what a person saved is theirs.

!define DATUM_UNINST_LOG "eon-uninst.log"
!include "uninstall-cleanup.nsh"

!macro customUnInstall
  !insertmacro datumUninstallCleanup "${DATUM_UNINST_LOG}"
!macroend
