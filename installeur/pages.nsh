; Inclus au bon moment par installer.nsh : l'appli s'installe toujours pour la personne, la question « pour qui ? » est retirée,
; et la page qui installe prend notre habillage.
!macroundef PAGE_INSTALL_MODE
!macro PAGE_INSTALL_MODE
  !ifndef BUILD_UNINSTALLER
    !define MUI_PAGE_CUSTOMFUNCTION_PRE coursAvant
  !endif
  !define MUI_PAGE_CUSTOMFUNCTION_SHOW "${UN}cours"
!macroend
