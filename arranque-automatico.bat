@echo off
rem ================================================================
rem  Activa o quita el arranque automatico del sistema.
rem  Pone un acceso directo a iniciar-sistema.bat en la carpeta
rem  "Inicio" de Windows: el sistema se abre solo cada vez que se
rem  inicia sesion en este equipo con este usuario.
rem  Correrlo otra vez lo quita.
rem ================================================================
title Arranque automatico - Sistema de Prestamos
cd /d "%~dp0"
set "INICIO=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup"
set "ACCESO=%INICIO%\Sistema de Prestamos.lnk"

if exist "%ACCESO%" (
  echo.
  echo  El arranque automatico esta ACTIVADO.
  choice /c SN /m " Quieres quitarlo"
  if errorlevel 2 exit /b 0
  del "%ACCESO%"
  echo.
  echo  Listo: el sistema ya no se abrira solo. Usa iniciar-sistema.bat.
  echo.
  pause
  exit /b 0
)

powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$s = (New-Object -ComObject WScript.Shell).CreateShortcut($env:ACCESO);" ^
  "$s.TargetPath = '%~dp0iniciar-sistema.bat';" ^
  "$s.WorkingDirectory = '%~dp0';" ^
  "$s.Description = 'Sistema de Prestamos - Laboratorio de Redes';" ^
  "$s.Save()"

if exist "%ACCESO%" (
  echo.
  echo  Listo: el sistema se abrira solo cada vez que se inicie sesion
  echo  en este equipo con el usuario %USERNAME%.
  echo.
  echo  Para que arranque sin que nadie escriba la contrasena de Windows,
  echo  activa el inicio de sesion automatico del servidor (netplwiz).
  echo  Para quitarlo, vuelve a abrir este archivo.
) else (
  echo.
  echo  No se pudo crear el acceso directo. Copia iniciar-sistema.bat a:
  echo  %INICIO%
)
echo.
pause
