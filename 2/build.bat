@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"
title XDelta Folder Patcher - budowanie EXE

rem ============================================================
rem  build.bat [full|lite|all]
rem    full - PELNA wersja (Electron): budowanie i stosowanie patchy, portable EXE
rem    lite - MINIMALISTYCZNA wersja: tylko stosowanie patchy, maly EXE (WinForms, < 1 MB)
rem    all  - obie wersje
rem  Bez argumentu pokazuje menu wyboru.
rem ============================================================

set "MODE=%~1"
if /i "%MODE%"=="full" goto :mode_ok
if /i "%MODE%"=="lite" goto :mode_ok
if /i "%MODE%"=="all" goto :mode_ok

echo ============================================================
echo   XDelta Folder Patcher - wybierz wersje do zbudowania
echo ============================================================
echo.
echo   [1] PELNA            - budowanie + stosowanie patchy (Electron, duzy portable EXE)
echo   [2] MINIMALISTYCZNA  - tylko stosowanie patchy (Lite, maly EXE, nie wymaga instalacji)
echo   [3] OBIE wersje
echo.
choice /c 123 /n /m "Wybierz [1-3]: "
if errorlevel 3 (set "MODE=all") else if errorlevel 2 (set "MODE=lite") else (set "MODE=full")
:mode_ok

echo.
echo ============================================================
echo   Tryb: %MODE%
echo ============================================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo [BLAD] Nie znaleziono Node.js. Zainstaluj wersje LTS z https://nodejs.org/ i uruchom ponownie.
  goto :fail
)

echo [1/4] Instalacja zaleznosci (npm install)...
if /i "%MODE%"=="lite" (
  rem Lite nie potrzebuje Electrona - pomijamy pobieranie jego binarek (potrzebny tylko skrypt pobierajacy xdelta)
  set "ELECTRON_SKIP_BINARY_DOWNLOAD=1"
  call npm install --omit=dev --no-audit --no-fund
) else (
  call npm install --no-audit --no-fund
)
if errorlevel 1 goto :fail

echo.
echo [2/4] Pobieranie xdelta3.exe 3.3.0 (jesli brak w bin\)...
call node scripts\get-xdelta.cjs
if errorlevel 1 goto :fail

for /f "usebackq delims=" %%v in (`node -p "require('./package.json').version"`) do set "VER=%%v"

if /i "%MODE%"=="lite" goto :do_lite

echo.
echo [3/4] Budowanie interfejsu (Vite)...
call npm run build
if errorlevel 1 goto :fail

echo.
echo [4/4] Pakowanie PELNEJ aplikacji do EXE (electron-builder)...
set CSC_IDENTITY_AUTO_DISCOVERY=false
call npx electron-builder --win --x64 --config electron-builder.yml
if errorlevel 1 (
  echo.
  echo Wskazowka: jesli blad dotyczy "symbolic link", wlacz Tryb dewelopera w Windows
  echo albo uruchom ten plik jako Administrator.
  goto :fail
)

if /i "%MODE%"=="full" goto :done

:do_lite
echo.
echo [Lite] Kompilacja wersji MINIMALISTYCZNEJ (csc.exe z .NET Framework)...
call :build_lite
if errorlevel 1 goto :fail

:done
echo.
echo ============================================================
echo   GOTOWE!  Pliki EXE znajduja sie w folderze:  release\
echo ============================================================
if exist release explorer release
endlocal
pause
exit /b 0

:build_lite
set "CSC=%WINDIR%\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
if not exist "%CSC%" set "CSC=%WINDIR%\Microsoft.NET\Framework\v4.0.30319\csc.exe"
if not exist "%CSC%" (
  echo [BLAD] Nie znaleziono csc.exe (.NET Framework 4.x - jest w kazdym Windows 10/11).
  exit /b 1
)
if not exist release mkdir release
if not exist lite\obj mkdir lite\obj
set "ASM=lite\obj\AssemblyInfo.g.cs"
> "%ASM%" echo using System.Reflection;
>> "%ASM%" echo [assembly: AssemblyTitle("XDelta Patcher Lite")]
>> "%ASM%" echo [assembly: AssemblyVersion("%VER%.0")]
>> "%ASM%" echo [assembly: AssemblyFileVersion("%VER%.0")]
set "LITE_OUT=release\XDelta-Patcher-Lite-%VER%.exe"
set "ICON="
if exist lite\icon.ico set "ICON=/win32icon:lite\icon.ico"
"%CSC%" /nologo /target:winexe /optimize+ /platform:anycpu /codepage:65001 /out:"%LITE_OUT%" %ICON% /resource:"bin\xdelta3.exe,xdelta3.exe" /r:System.dll /r:System.Core.dll /r:System.Drawing.dll /r:System.Windows.Forms.dll /r:System.Web.Extensions.dll /r:System.IO.Compression.dll /r:System.IO.Compression.FileSystem.dll lite\XdpLite.cs "%ASM%"
if errorlevel 1 exit /b 1
for %%F in ("%LITE_OUT%") do echo [Lite] OK: %LITE_OUT%  ^(%%~zF bajtow^)
exit /b 0

:fail
echo.
echo ============================================================
echo   BUDOWANIE NIE POWIODLO SIE (patrz komunikaty powyzej)
echo ============================================================
endlocal
pause
exit /b 1
