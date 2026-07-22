; Os documentos do ResumoSelect pertencem ao usuário e devem sobreviver tanto
; a atualizações quanto à desinstalação do executável. A remoção definitiva dos
; dados deve ser uma ação explícita dentro do aplicativo, nunca do instalador.
!macro NSIS_HOOK_PREUNINSTALL
  StrCpy $DeleteAppDataCheckboxState 0
!macroend
