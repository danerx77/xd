@echo off
setlocal EnableExtensions
cd /d "%~dp0"
title XDelta Patcher Lite - budowanie EXE

rem ============================================================
rem  build-lite.bat - buduje MINIMALISTYCZNA wersje (tylko stosowanie patchy .xdp)
rem  NIE wymaga Node.js ani npm - tylko Windows 10/11 (csc.exe z .NET Framework 4.x)
rem  i internetu przy pierwszym uruchomieniu (pobranie xdelta3.exe).
rem  Cala praca jest w scripts\build-lite.ps1 - tu jest tylko uruchomienie i pause.
rem  (bez blokow if z nawiasami i bez polecenia find - patrz AGENTS.md)
rem ============================================================

echo ============================================================
echo   XDelta Patcher Lite - budowanie (bez Node.js)
echo ============================================================
echo.

powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\build-lite.ps1"
if errorlevel 1 goto :fail

echo.
echo ============================================================
echo   GOTOWE!  Plik EXE znajduje sie w folderze:  release\
echo ============================================================
if exist release start "" explorer release
echo.
pause
exit /b 0

:fail
echo.
echo ============================================================
echo   BUDOWANIE NIE POWIODLO SIE - patrz komunikaty powyzej
echo ============================================================
echo.
pause
exit /b 1
