Unicode true
SetCompressor zlib
!include "MUI2.nsh"
!include "LogicLib.nsh"
!include "x64.nsh"
!include "FileFunc.nsh"
Var UpdateMode
Var WebViewFailed
Function .onInit
 StrCpy $WebViewFailed "no"
 ${IfNot} ${RunningX64}
  MessageBox MB_OK|MB_ICONSTOP "This Horizon installer requires 64-bit Windows." /SD IDOK
  Abort
 ${EndIf}
 ${GetParameters} $0
 ClearErrors
 ${GetOptions} $0 "/UPDATE" $UpdateMode
 ${IfNot} ${Errors}
  StrCpy $UpdateMode "yes"
 ${EndIf}
FunctionEnd
!ifndef STAGE
!error "STAGE must point to the prepared portable folder"
!endif
!ifndef VERSION
!define VERSION "0.2.0"
!endif
!ifndef SETUP_ICON
!error "SETUP_ICON must point to Horizon's Windows icon"
!endif
!ifndef BACKEND_ARCHIVE
!error "BACKEND_ARCHIVE must point to the prepared Windows backend archive"
!endif
!ifndef ARCHIVE_EXTRACTOR
!error "ARCHIVE_EXTRACTOR must point to the pinned 7-Zip standalone extractor"
!endif
Name "Horizon"
OutFile "${OUTFILE}"
InstallDir "$LOCALAPPDATA\Programs\Horizon"
RequestExecutionLevel user
!ifdef SIGN_SCRIPT
!uninstfinalize 'powershell.exe -NoLogo -NoProfile -NonInteractive -File "${SIGN_SCRIPT}" -Path "%1"' = 0
!endif
BrandingText "Horizon · Independent open-source AI workspace"
VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "Horizon"
VIAddVersionKey "FileDescription" "Horizon Windows Installer"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "LegalCopyright" "Horizon contributors"
!define MUI_ABORTWARNING
!define MUI_ICON "${SETUP_ICON}"
!define MUI_UNICON "${SETUP_ICON}"
!define MUI_WELCOMEPAGE_TITLE "Welcome to Horizon Setup"
!define MUI_WELCOMEPAGE_TEXT "Install Horizon for your Windows account.$\r$\n$\r$\nYou can prepare the browser, document, search, and local model runtimes during setup. Your saved profiles and files stay in your Horizon data folder."
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_LICENSE "${STAGE}\LICENSE"
!insertmacro MUI_PAGE_COMPONENTS
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_RUN
!define MUI_FINISHPAGE_RUN_FUNCTION LaunchHorizon
!define MUI_FINISHPAGE_RUN_TEXT "Launch Horizon"
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"
Function LaunchHorizon
 ${If} $WebViewFailed != "yes"
 ${AndIf} $UpdateMode != "yes"
  Exec '"$INSTDIR\Horizon.exe"'
 ${EndIf}
FunctionEnd
Section "Horizon desktop and bundled runtimes (required)" Core
 SectionIn RO
 SetOutPath "$INSTDIR"
 File "${STAGE}\Horizon.exe"
 File "${STAGE}\WebView2Loader.dll"
 File "${STAGE}\README.md"
 File "${STAGE}\LICENSE"
 File "${STAGE}\THIRD_PARTY_NOTICES.md"
 File "${STAGE}\Setup-Dependencies.ps1"
 File "${STAGE}\Setup-Dependencies.cmd"
 InitPluginsDir
 SetOutPath "$PLUGINSDIR"
 SetCompress off
 File /oname=horizon-backend.7z "${BACKEND_ARCHIVE}"
 SetCompress auto
 File /oname=horizon-extract.exe "${ARCHIVE_EXTRACTOR}"
 SetOutPath "$INSTDIR"
 DetailPrint "Extracting Horizon's bundled backend and runtimes..."
 nsExec::ExecToLog '"$PLUGINSDIR\horizon-extract.exe" x -y "-o$INSTDIR" "$PLUGINSDIR\horizon-backend.7z"'
 Pop $0
 Delete "$PLUGINSDIR\horizon-extract.exe"
 Delete "$PLUGINSDIR\horizon-backend.7z"
 ${If} $0 != 0
  SetErrorLevel 1
  MessageBox MB_OK|MB_ICONSTOP "Horizon could not extract its bundled runtimes. See the installation details and rerun setup." /SD IDOK
  Abort
 ${EndIf}
 ${If} $UpdateMode != "yes"
 DetailPrint "Preparing Microsoft Edge WebView2..."
 nsExec::ExecToLog 'powershell.exe -NoLogo -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "$INSTDIR\Setup-Dependencies.ps1" -Installer -BrowserRuntime'
 Pop $0
 ${If} $0 != 0
  StrCpy $WebViewFailed "yes"
  SetErrorLevel 1
  MessageBox MB_OK|MB_ICONEXCLAMATION "Horizon was installed. Repair WebView2 with the Horizon dependency setup shortcut before launching." /SD IDOK
 ${EndIf}
 ${EndIf}
 WriteUninstaller "$INSTDIR\Uninstall.exe"
 CreateDirectory "$SMPROGRAMS\Horizon"
 CreateShortcut "$SMPROGRAMS\Horizon\Horizon.lnk" "$INSTDIR\Horizon.exe"
 CreateShortcut "$DESKTOP\Horizon.lnk" "$INSTDIR\Horizon.exe"
 Delete "$SMPROGRAMS\Horizon\Optional dependency setup.lnk"
 CreateShortcut "$SMPROGRAMS\Horizon\Horizon dependency setup.lnk" "$INSTDIR\Setup-Dependencies.cmd" "" "$INSTDIR\Horizon.exe" 0
 WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Horizon" "DisplayName" "Horizon"
 WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Horizon" "DisplayVersion" "${VERSION}"
 WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Horizon" "DisplayIcon" "$INSTDIR\Horizon.exe,0"
 WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Horizon" "UninstallString" '"$INSTDIR\Uninstall.exe"'
SectionEnd
Section "Native OfficeCLI and PDF tools (online dependency setup)" Documents
 ${If} $UpdateMode == "yes"
  Goto documents_done
 ${EndIf}
 DetailPrint "Preparing the native OfficeCLI and PDF runtimes..."
 nsExec::ExecToLog 'powershell.exe -NoLogo -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "$INSTDIR\Setup-Dependencies.ps1" -Installer -Documents'
 Pop $0
 ${If} $0 != 0
  MessageBox MB_OK|MB_ICONEXCLAMATION "Local document setup needs attention. The app is installed; retry document setup in Settings." /SD IDOK
 ${EndIf}
 documents_done:
SectionEnd
Section "Native web search and page rendering (SearXNG and Obscura)" Search
 ${If} $UpdateMode != "yes"
  DetailPrint "Preparing SearXNG and Obscura..."
  nsExec::ExecToLog 'powershell.exe -NoLogo -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "$INSTDIR\Setup-Dependencies.ps1" -Installer -Search'
  Pop $0
  ${If} $0 != 0
   MessageBox MB_OK|MB_ICONEXCLAMATION "Search runtime setup needs attention. Horizon will retry when it starts. You can also rerun Horizon dependency setup." /SD IDOK
  ${EndIf}
 ${EndIf}
SectionEnd
Section /o "Local model engine (online CPU/CUDA dependency setup, optional)" Inference
 ${If} $UpdateMode == "yes"
  Goto inference_done
 ${EndIf}
 DetailPrint "Preparing the local inference runtime..."
 nsExec::ExecToLog 'powershell.exe -NoLogo -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "$INSTDIR\Setup-Dependencies.ps1" -Installer -Inference'
 Pop $0
 ${If} $0 != 0
  MessageBox MB_OK|MB_ICONEXCLAMATION "Inference setup needs attention. The app is installed; retry the runtime installation in Settings." /SD IDOK
 ${EndIf}
 inference_done:
SectionEnd
Section "Uninstall"
 Delete "$DESKTOP\Horizon.lnk"
 Delete "$SMPROGRAMS\Horizon\Horizon.lnk"
 Delete "$SMPROGRAMS\Horizon\Optional dependency setup.lnk"
 Delete "$SMPROGRAMS\Horizon\Horizon dependency setup.lnk"
 RMDir "$SMPROGRAMS\Horizon"
 Delete "$INSTDIR\Horizon.exe"
 Delete "$INSTDIR\WebView2Loader.dll"
 Delete "$INSTDIR\README.md"
 Delete "$INSTDIR\LICENSE"
 Delete "$INSTDIR\THIRD_PARTY_NOTICES.md"
 Delete "$INSTDIR\Setup-Dependencies.ps1"
 Delete "$INSTDIR\Setup-Dependencies.cmd"
 Delete "$INSTDIR\Uninstall.exe"
 RMDir /r "$INSTDIR\backend"
 RMDir "$INSTDIR"
 DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Horizon"
SectionEnd
