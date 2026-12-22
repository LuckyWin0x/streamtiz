; La fenêtre du setup : une image de fond, des boutons dessinés, sans la barre Windows.
; Tout ce qui installe vraiment reste celui d'electron-builder. Images : voir images.cjs.
ManifestDPIAware true
AutoCloseWindow true

!include LogicLib.nsh
!include WinMessages.nsh
!include nsDialogs.nsh
!include FileFunc.nsh

!ifdef BUILD_UNINSTALLER
  !define UN "un."
  !define MUI_CUSTOMFUNCTION_UNGUIINIT un.habille
!else
  !define UN ""
  !define MUI_CUSTOMFUNCTION_GUIINIT habille
!endif
!define IMAGES "${PROJECT_DIR}\installeur\images"
!define LARGE 800
!define HAUT 500

Var dpi
Var page
Var fond      ; l'image de fond, déjà à la taille de l'écran
Var survol    ; bouton sous la souris
Var ctl
Var nom
Var px
Var py
Var pw
Var ph
Var hbm
!ifndef BUILD_UNINSTALLER
  Var dossier
  Var choisi
  Var raccourci
  Var maj
  Var champ
  Var coche
!endif

!macro PX sortie valeur
  IntOp ${sortie} ${valeur} * $dpi
  IntOp ${sortie} ${sortie} + 48
  IntOp ${sortie} ${sortie} / 96
!macroend

; Place dans $px $py $pw $ph la zone donnée, en points de l'écran
!macro ZONE x y w h
  !insertmacro PX $px ${x}
  !insertmacro PX $py ${y}
  IntOp $pw ${x} + ${w}
  !insertmacro PX $pw $pw
  IntOp $pw $pw - $px
  IntOp $ph ${y} + ${h}
  !insertmacro PX $ph $ph
  IntOp $ph $ph - $py
!macroend

!macro CACHE id
  GetDlgItem $0 $HWNDPARENT ${id}
  System::Call 'user32::SetWindowPos(p r0, p 0, i -4000, i 0, i 10, i 10, i 4)'
!macroend

Function "${UN}habille"
  System::Call 'user32::GetDC(p 0) p.r0'
  System::Call 'gdi32::GetDeviceCaps(p r0, i 88) i.r1'
  System::Call 'user32::ReleaseDC(p 0, p r0)'
  StrCpy $dpi $1
  ReadEnvStr $0 STREAMTIZ_DPI ; pour essayer une autre taille d’écran
  ${If} $0 != ""
    StrCpy $dpi $0
  ${EndIf}

  ; Fenêtre sans barre, au milieu de l'écran
  !insertmacro ZONE 0 0 ${LARGE} ${HAUT}
  System::Call 'user32::SetWindowLong(p $HWNDPARENT, i -16, i 0x820A0000)'
  System::Call 'user32::SetWindowLong(p $HWNDPARENT, i -20, i 0x00040000)'
  System::Call '*(i, i, i, i) p.r0'
  System::Call 'user32::SystemParametersInfo(i 48, i 0, p r0, i 0)'
  System::Call '*$0(i.r1, i.r2, i.r3, i.r4)'
  System::Free $0
  IntOp $1 $1 + $3
  IntOp $1 $1 - $pw
  IntOp $1 $1 / 2
  IntOp $2 $2 + $4
  IntOp $2 $2 - $ph
  IntOp $2 $2 / 2
  System::Call 'user32::SetWindowPos(p $HWNDPARENT, p 0, i r1, i r2, i $pw, i $ph, i 0x24)'
  ; Coins arrondis et ombre de Windows 11, sinon une ombre simple
  System::Call 'dwmapi::DwmSetWindowAttribute(p $HWNDPARENT, i 33, *i 2, i 4) i.r0'
  ${If} $0 != 0
    System::Call 'user32::GetClassLong(p $HWNDPARENT, i -26) i.r0'
    IntOp $0 $0 | 0x20000
    System::Call 'user32::SetClassLong(p $HWNDPARENT, i -26, i r0)'
  ${EndIf}
  SetCtlColors $HWNDPARENT 0xF3F2FA 0x131126

  ; Les éléments d'origine sortent de la vue. Entrée et Échap continuent d'agir sur leurs boutons.
  GetDlgItem $0 $HWNDPARENT 1018
  System::Call 'user32::SetWindowPos(p r0, p 0, i 0, i 0, i $pw, i $ph, i 4)'
  !insertmacro CACHE 1
  !insertmacro CACHE 2
  !insertmacro CACHE 3
  !insertmacro CACHE 1028
  !insertmacro CACHE 1256
  !insertmacro CACHE 1034
  !insertmacro CACHE 1035
  !insertmacro CACHE 1036
  !insertmacro CACHE 1037
  !insertmacro CACHE 1038
  !insertmacro CACHE 1039
  !insertmacro CACHE 1045

  InitPluginsDir
  SetOutPath "$PLUGINSDIR\images"
  File "${IMAGES}\fond.jpg"
  File "${IMAGES}\marque.png"
  File "${IMAGES}\fermer*.png"
  File "${IMAGES}\reduire*.png"
  !ifdef BUILD_UNINSTALLER
    File "${IMAGES}\texte-ret*.png"
    File "${IMAGES}\retirer*.png"
    File "${IMAGES}\garder*.png"
    File "${IMAGES}\fini*.png"
  !else
    File "${IMAGES}\texte-installer.png"
    File "${IMAGES}\texte-maj.png"
    File "${IMAGES}\texte-cours.png"
    File "${IMAGES}\installer*.png"
    File "${IMAGES}\maj*.png"
    File "${IMAGES}\coche*.png"
    File "${IMAGES}\changer*.png"
    File "${IMAGES}\dossier.png"
  !endif
  SetOutPath $TEMP

  System::Call '*(i 1, p 0, i 0, i 0) p.r0'
  System::Call 'gdiplus::GdiplusStartup(*p.r1, p r0, p 0)'
  System::Free $0
  ; Le fond est réduit une seule fois, avec soin
  System::Call 'gdiplus::GdipCreateBitmapFromFile(w "$PLUGINSDIR\images\fond.jpg", *p.r1)'
  System::Call 'gdiplus::GdipCreateBitmapFromScan0(i $pw, i $ph, i 0, i 0x22009, p 0, *p.r2)'
  System::Call 'gdiplus::GdipGetImageGraphicsContext(p r2, *p.r3)'
  System::Call 'gdiplus::GdipSetInterpolationMode(p r3, i 7)'
  IntOp $4 $pw + 2
  IntOp $5 $ph + 2
  System::Call 'gdiplus::GdipDrawImageRectI(p r3, p r1, i -1, i -1, i r4, i r5)'
  System::Call 'gdiplus::GdipDeleteGraphics(p r3)'
  System::Call 'gdiplus::GdipDisposeImage(p r1)'
  StrCpy $fond $2
FunctionEnd


; $nom + la zone $px $py $pw $ph → $hbm : le morceau de fond, avec l'élément dessiné dessus
Function "${UN}image"
  System::Call 'gdiplus::GdipCreateBitmapFromScan0(i $pw, i $ph, i 0, i 0x22009, p 0, *p.r2)'
  System::Call 'gdiplus::GdipGetImageGraphicsContext(p r2, *p.r3)'
  !insertmacro PX $4 ${LARGE}
  !insertmacro PX $5 ${HAUT}
  IntOp $6 0 - $px
  IntOp $7 0 - $py
  System::Call 'gdiplus::GdipSetInterpolationMode(p r3, i 5)'
  System::Call 'gdiplus::GdipDrawImageRectI(p r3, p $fond, i r6, i r7, i r4, i r5)'
  ${If} $nom != "fond"
    System::Call 'gdiplus::GdipSetInterpolationMode(p r3, i 7)'
    System::Call 'gdiplus::GdipSetPixelOffsetMode(p r3, i 2)'
    System::Call 'gdiplus::GdipCreateBitmapFromFile(w "$PLUGINSDIR\images\$nom.png", *p.r1)'
    System::Call 'gdiplus::GdipDrawImageRectI(p r3, p r1, i 0, i 0, i $pw, i $ph)'
    System::Call 'gdiplus::GdipDisposeImage(p r1)'
  ${EndIf}
  System::Call 'gdiplus::GdipCreateHBITMAPFromBitmap(p r2, *p.r0, i 0xFF131126)'
  StrCpy $hbm $0
  System::Call 'gdiplus::GdipDeleteGraphics(p r3)'
  System::Call 'gdiplus::GdipDisposeImage(p r2)'
FunctionEnd

; Pose un élément. Le premier posé est au-dessus des suivants.
!macro POSE element x y w h clic
  !insertmacro ZONE ${x} ${y} ${w} ${h}
  nsDialogs::CreateControl STATIC 0x5400010E 0 $px $py $pw $ph ""
  Pop $ctl
  StrCpy $nom "${element}"
  Call ${UN}image
  SendMessage $ctl 0x172 0 $hbm
  System::Call 'user32::SetProp(p $ctl, t "calme", p $hbm)'
  ${NSD_OnClick} $ctl ${UN}${clic}
!macroend
!macro BOUTON element x y w h clic
  !insertmacro POSE ${element} ${x} ${y} ${w} ${h} ${clic}
  StrCpy $nom "${element}-vif"
  Call ${UN}image
  System::Call 'user32::SetProp(p $ctl, t "vif", p $hbm)'
!macroend

; La souris passe sur un bouton : il s'éclaire
Function "${UN}survole"
  System::Call '*(i, i) p.r0'
  System::Call 'user32::GetCursorPos(p r0)'
  System::Call '*$0(i.r1, i.r2)'
  System::Free $0
  System::Call 'user32::WindowFromPoint(i r1, i r2) p.r3'
  ${If} $3 != $survol
    System::Call 'user32::GetProp(p $survol, t "vif") p.r4'
    ${If} $4 P<> 0
      System::Call 'user32::GetProp(p $survol, t "calme") p.r4'
      SendMessage $survol 0x172 0 $4
    ${EndIf}
    System::Call 'user32::GetProp(p r3, t "vif") p.r4'
    ${If} $4 P<> 0
      SendMessage $3 0x172 0 $4
    ${EndIf}
    StrCpy $survol $3
  ${EndIf}
FunctionEnd

Function "${UN}bouge"
  Pop $0
  System::Call 'user32::ReleaseCapture()'
  SendMessage $HWNDPARENT 0xA1 2 0
FunctionEnd
Function "${UN}ferme"
  Pop $0
  SendMessage $HWNDPARENT ${WM_CLOSE} 0 0
FunctionEnd
Function "${UN}reduit"
  Pop $0
  ShowWindow $HWNDPARENT 6
FunctionEnd
Function "${UN}suite"
  Pop $0
  SendMessage $HWNDPARENT 0x408 1 0
FunctionEnd

!macro DEBUT_PAGE
  nsDialogs::Create 1018
  Pop $page
  SetCtlColors $page 0xF3F2FA 0x131126
!macroend
!macro FIN_PAGE texte
  !insertmacro BOUTON fermer 752 16 32 32 ferme
  !insertmacro BOUTON reduire 712 16 32 32 reduit
  !insertmacro POSE marque 44 30 160 32 bouge
  !insertmacro POSE ${texte} 44 112 380 196 bouge
  !insertmacro POSE fond 0 0 ${LARGE} ${HAUT} bouge
  ${NSD_CreateTimer} ${UN}survole 40
  nsDialogs::Show
  ${NSD_KillTimer} ${UN}survole
!macroend

; Pendant l'installation : même décor, et une barre fine
!macro DECOR element x y w h
  !insertmacro ZONE ${x} ${y} ${w} ${h}
  StrCpy $nom "${element}"
  Call ${UN}image
  System::Call 'user32::CreateWindowEx(i 0, t "STATIC", t "", i 0x5400000E, i $px, i $py, i $pw, i $ph, p $page, p 0, p 0, p 0) p.r0'
  SendMessage $0 0x172 0 $hbm
  System::Call 'user32::SetWindowPos(p r0, p 1, i 0, i 0, i 0, i 0, i 0x13)'
!macroend
Function "${UN}cours"
  FindWindow $page "#32770" "" $HWNDPARENT
  !insertmacro ZONE 0 0 ${LARGE} ${HAUT}
  System::Call 'user32::SetWindowPos(p $page, p 0, i 0, i 0, i $pw, i $ph, i 4)'
  GetDlgItem $0 $page 1006
  ShowWindow $0 0
  GetDlgItem $0 $page 1016
  ShowWindow $0 0
  GetDlgItem $0 $page 1027
  ShowWindow $0 0
  GetDlgItem $ctl $page 1004
  System::Call 'uxtheme::SetWindowTheme(p $ctl, w " ", w " ")'
  System::Call 'user32::SetWindowLong(p $ctl, i -20, i 0)'
  System::Call 'user32::SetWindowLong(p $ctl, i -16, i 0x54000001)'
  SendMessage $ctl 0x2001 0 0x4A3034
  SendMessage $ctl 0x409 0 0xFAF2F3
  !insertmacro ZONE 44 346 320 6
  System::Call 'user32::SetWindowPos(p $ctl, p 0, i $px, i $py, i $pw, i $ph, i 0x24)'
  !insertmacro DECOR marque 44 30 160 32
  !ifdef BUILD_UNINSTALLER
    !insertmacro DECOR texte-retrait 44 112 380 196
  !else
    !insertmacro DECOR texte-cours 44 112 380 196
  !endif
  !insertmacro DECOR fond 0 0 ${LARGE} ${HAUT}
FunctionEnd

!ifndef BUILD_UNINSTALLER
  Function coursAvant
    ${If} $dossier != ""
      StrCpy $INSTDIR $dossier
    ${EndIf}
  FunctionEnd

  Function change
    Pop $0
    nsDialogs::SelectFolderDialog "Où installer Streamtiz ?" "$dossier"
    Pop $0
    ${If} $0 == error
    ${OrIf} $0 == ""
      Return
    ${EndIf}
    StrCpy $1 $0 1 -1
    ${If} $1 == "\"
      StrCpy $0 $0 -1
    ${EndIf}
    ; Toujours un dossier à elle : la désinstallation l'efface en entier
    StrCpy $1 $0 "" -10
    ${If} $1 != "\Streamtiz"
      StrCpy $0 "$0\Streamtiz"
    ${EndIf}
    StrCpy $dossier $0
    StrCpy $choisi 1
    SendMessage $champ ${WM_SETTEXT} 0 "STR:$dossier"
  FunctionEnd

  Function bascule
    Pop $0
    ${If} $raccourci == 1
      StrCpy $raccourci 0
      StrCpy $nom "coche-non"
    ${Else}
      StrCpy $raccourci 1
      StrCpy $nom "coche-oui"
    ${EndIf}
    !insertmacro ZONE 222 335 240 36
    Call image
    SendMessage $coche 0x172 0 $hbm
  FunctionEnd

  Function accueil
    ${If} $dossier == ""
      StrCpy $dossier $INSTDIR
      StrCpy $raccourci 1
      StrCpy $maj 0
      ${If} ${FileExists} "$INSTDIR\${PRODUCT_FILENAME}.exe"
        StrCpy $maj 1
      ${EndIf}
    ${EndIf}
    !insertmacro DEBUT_PAGE
    ${If} $maj == 1
      !insertmacro BOUTON maj 44 328 178 50 suite
      !insertmacro FIN_PAGE texte-maj
    ${Else}
      !insertmacro BOUTON installer 44 328 154 50 suite
      !insertmacro POSE coche-oui 222 335 240 36 bascule
      StrCpy $coche $ctl
      !insertmacro BOUTON changer 645 429 101 34 change
      !insertmacro ZONE 66 430 570 32
      nsDialogs::CreateControl STATIC 0x54008200 0 $px $py $pw $ph "$dossier"
      Pop $champ
      SetCtlColors $champ 0xBAB7CD 0x131126
      CreateFont $0 "Segoe UI" 10
      SendMessage $champ ${WM_SETFONT} $0 1
      !insertmacro POSE dossier 44 424 712 44 bouge
      !insertmacro FIN_PAGE texte-installer
    ${EndIf}
  FunctionEnd

  Function accueilQuitte
    ${If} $choisi != 1
      Return
    ${EndIf}
    ; Un dossier déjà rempli par autre chose serait effacé à la désinstallation
    ${DirState} "$dossier" $0
    ${If} $0 == 1
    ${AndIfNot} ${FileExists} "$dossier\${PRODUCT_FILENAME}.exe"
      MessageBox MB_OK|MB_ICONEXCLAMATION "Le dossier « $dossier » contient déjà d’autres fichiers. Choisis-en un autre."
      Abort
    ${EndIf}
    ClearErrors
    CreateDirectory "$dossier"
    GetTempFileName $1 "$dossier"
    ${If} ${Errors}
      MessageBox MB_OK|MB_ICONEXCLAMATION "Windows protège ce dossier. Choisis-en un autre, par exemple dans tes documents ou sur un autre disque."
      Abort
    ${EndIf}
    Delete $1
  FunctionEnd

  !macro customWelcomePage
    Page custom accueil accueilQuitte
    !include "${PROJECT_DIR}\installeur\pages.nsh"
  !macroend
  !macro customFinishPage
    ; Fini : l'appli s'ouvre, le setup s'efface
    Function lance
      HideWindow
      ${StdUtils.ExecShellAsUser} $0 "$launchLink" "open" ""
      SetErrorLevel 0
      Quit
    FunctionEnd
    Page custom lance
  !macroend
  !macro customInstall
    ${If} $raccourci == 0
      WinShell::UninstShortcut "$newDesktopLink"
      Delete "$newDesktopLink"
    ${EndIf}
  !macroend
!else
  Function un.question
    !insertmacro DEBUT_PAGE
    !insertmacro BOUTON retirer 44 328 170 50 suite
    !insertmacro BOUTON garder 226 328 118 50 ferme
    !insertmacro FIN_PAGE texte-retirer
  FunctionEnd
  Function un.fini
    !insertmacro DEBUT_PAGE
    !insertmacro BOUTON fini 44 328 130 50 suite
    !insertmacro FIN_PAGE texte-retire
  FunctionEnd
  Function un.finiQuitte
    SetErrorLevel 0
    Quit
  FunctionEnd
  !macro customUnWelcomePage
    UninstPage custom un.question
    !include "${PROJECT_DIR}\installeur\pages.nsh"
  !macroend
  !macro customUninstallPage
    UninstPage custom un.fini un.finiQuitte
  !macroend
!endif
