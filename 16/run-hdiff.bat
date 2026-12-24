@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"
title HDiff Folder Patcher

rem Uzycie:  run-hdiff.bat           - uruchamia wydanie "HDiff Folder Patcher" (tylko HDiffPatch) ze zrodel
rem          run-hdiff.bat rebuild   - wymusza ponowne zbudowanie interfejsu
rem Wydanie wybiera zmienna XDP_FLAVOR=hdiff (po spakowaniu: pole xdpFlavor w package.json, patrz electron-builder-hdiff.yml).
set "XDP_FLAVOR=hdiff"

where node >nul 2>nul
if errorlevel 1 goto :no_node

if not exist node_modules\electron goto :install
goto :engines

:install
echo Pierwsze uruchomienie - instalacja zaleznosci...
call npm install --no-audit --no-fund
if errorlevel 1 goto :fail

:engines
rem HDiffPatch (hdiffz.exe + hpatchz.exe) - pomija pobieranie, gdy sa w folderze bin
call node scripts\get-hdiffpatch.cjs
if errorlevel 1 goto :fail

if /i "%~1"=="rebuild" goto :build
if not exist dist\index.html goto :build
goto :start

:build
echo Budowanie interfejsu...
call npm run build
if errorlevel 1 goto :fail

:start
echo Uruchamianie...
call node_modules\.bin\electron.cmd electron\main.cjs
endlocal
exit /b 0

:no_node
echo [BLAD] Nie znaleziono Node.js. Zainstaluj wersje LTS z https://nodejs.org/
pause
exit /b 1

:fail
echo.
echo [BLAD] Nie udalo sie przygotowac programu (patrz komunikaty powyzej).
pause
endlocal
exit /b 1
