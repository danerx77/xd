@echo off
setlocal EnableExtensions
cd /d "%~dp0"
title XDelta Patcher Lite - budowanie EXE

rem ============================================================
rem  build-lite.bat [lite|mini|both|hlite|hmini|hdiff|all]
rem    lite  - LITE: STOSOWANIE + BUDOWANIE patchy .xdp, WYBOR SILNIKA w oknie (xdelta3 / HDiffPatch) -> release\XDelta-Patcher-Lite-wersja.exe
rem    mini  - LITE MINI: tylko STOSOWANIE patchy .xdp (oba silniki)                                   -> release\XDelta-Patcher-Mini-wersja.exe
rem    both  - lite + mini
rem    hlite - HDiff Patcher Lite: osobny program, WYLACZNIE HDiffPatch                                 -> release\HDiff-Patcher-Lite-wersja.exe
rem    hmini - HDiff Patcher Mini: tylko stosowanie, wylacznie HDiffPatch                               -> release\HDiff-Patcher-Mini-wersja.exe
rem    hdiff - hlite + hmini      all - wszystkie cztery
rem  Bez argumentu pokazuje menu. NIE wymaga Node.js ani npm - tylko Windows 10/11 (csc.exe z .NET Framework 4.x)
rem  i internetu przy pierwszym uruchomieniu (pobranie xdelta3.exe i HDiffPatch).
rem  Cala praca jest w scripts\build-lite.ps1 - tu jest tylko wybor wersji, uruchomienie i pause.
rem  (bez blokow if z nawiasami i bez polecenia find - patrz AGENTS.md)
rem ============================================================

set "VAR=%~1"
if /i "%VAR%"=="lite" goto :var_ok
if /i "%VAR%"=="mini" goto :var_ok
if /i "%VAR%"=="both" goto :var_ok
if /i "%VAR%"=="hlite" goto :var_ok
if /i "%VAR%"=="hmini" goto :var_ok
if /i "%VAR%"=="hdiff" goto :var_ok
if /i "%VAR%"=="all" goto :var_ok

echo ============================================================
echo   XDelta / HDiff Patcher Lite - wybierz wersje do zbudowania
echo ============================================================
echo.
echo   [1] LITE        - stosowanie + BUDOWANIE patchy, silnik do wyboru w oknie
echo   [2] LITE MINI   - tylko stosowanie patchy, najmniejszy EXE
echo   [3] LITE + MINI - obie wersje XDelta
echo   [4] HDIFF LITE  - osobny program, tylko HDiffPatch: budowanie + stosowanie
echo   [5] HDIFF MINI  - osobny program, tylko HDiffPatch: tylko stosowanie
echo   [6] WSZYSTKIE CZTERY
echo.
choice /c 123456 /n /m "Wybierz 1, 2, 3, 4, 5 lub 6: "
if errorlevel 6 goto :pick_all
if errorlevel 5 goto :pick_hmini
if errorlevel 4 goto :pick_hlite
if errorlevel 3 goto :pick_both
if errorlevel 2 goto :pick_mini
set "VAR=lite"
goto :var_ok
:pick_mini
set "VAR=mini"
goto :var_ok
:pick_both
set "VAR=both"
goto :var_ok
:pick_hlite
set "VAR=hlite"
goto :var_ok
:pick_hmini
set "VAR=hmini"
goto :var_ok
:pick_all
set "VAR=all"

:var_ok
echo.
echo ============================================================
echo   Budowanie Lite bez Node.js - wariant: %VAR%
echo ============================================================
echo.

powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\build-lite.ps1" -Variant %VAR%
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
