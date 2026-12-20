@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"
title XDelta Folder Patcher - budowanie EXE

echo ============================================================
echo   XDelta Folder Patcher - budowanie pliku EXE
echo ============================================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo [BLAD] Nie znaleziono Node.js. Zainstaluj wersje LTS z https://nodejs.org/ i uruchom ponownie.
  goto :fail
)

echo [1/4] Instalacja zaleznosci (npm install)...
call npm install --no-audit --no-fund
if errorlevel 1 goto :fail

echo.
echo [2/4] Pobieranie xdelta3.exe (jesli brak w bin\)...
call node scripts\get-xdelta.cjs
if errorlevel 1 goto :fail

echo.
echo [3/4] Budowanie interfejsu (Vite)...
call npm run build
if errorlevel 1 goto :fail

echo.
echo [4/4] Pakowanie aplikacji do EXE (electron-builder)...
set CSC_IDENTITY_AUTO_DISCOVERY=false
call npx electron-builder --win --x64 --config electron-builder.yml
if errorlevel 1 (
  echo.
  echo Wskazowka: jesli blad dotyczy "symbolic link", wlacz Tryb dewelopera w Windows
  echo albo uruchom ten plik jako Administrator.
  goto :fail
)

echo.
echo ============================================================
echo   GOTOWE!  Plik EXE znajduje sie w folderze:  release\
echo ============================================================
if exist release explorer release
endlocal
pause
exit /b 0

:fail
echo.
echo ============================================================
echo   BUDOWANIE NIE POWIODLO SIE (patrz komunikaty powyzej)
echo ============================================================
endlocal
pause
exit /b 1
