@echo off
rem ================================================================
rem  Arranca el Sistema de Prestamos del Laboratorio de Redes.
rem  Doble clic para abrirlo. Deja esta ventana abierta: si la
rem  cierras, el sistema se apaga. Para detenerlo: Ctrl + C y luego S.
rem  Si el sistema se cae (o la base de datos aun no enciende al
rem  prender el servidor), se vuelve a intentar solo.
rem ================================================================
title Sistema de Prestamos - Laboratorio de Redes
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo  No se encontro Node.js en este equipo.
  echo  Instala la version LTS de https://nodejs.org y vuelve a intentarlo.
  echo.
  pause
  exit /b 1
)

:arrancar
echo.
echo  Iniciando el sistema... (%date% %time%)
call npm start
echo.
echo  El sistema se detuvo. Se vuelve a abrir en 15 segundos.
echo  Si quieres apagarlo, cierra esta ventana.
timeout /t 15
goto arrancar
