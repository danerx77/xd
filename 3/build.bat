@echo off
setlocal EnableExtensions
chcp 65001 >nul
cd /d "%~dp0"
title XDelta Folder Patcher - budowanie EXE

rem ============================================================
rem  build.bat [full|lite|all]
rem    full - PELNA wersja (Electron): budowanie i stosowanie patchy, portable EXE
rem    lite - MINIMALISTYCZNA wersja: tylko stosowanie patchy, maly EXE (WinForms, ok. 0.5 MB)
rem    all  - obie wersje
rem  Bez argumentu pokazuje menu wyboru.
rem
rem  UWAGA (dla edytujacych): w tym pliku NIE uzywamy blokow if ( ... ) z tekstem
rem  zawierajacym nawiasy - zamykajacy nawias w komunikacie konczy blok, cmd zglasza
rem  blad skladni i okno zamyka sie bez komunikatu. Zamiast blokow sa goto + etykiety.
rem ============================================================

rem --- po dwukliku (bez konsoli) uruchom ponownie w oknie, ktore sie samo nie zamknie ---
if defined XDP_KEEP goto :start
set "XDP_KEEP=1"
echo %cmdcmdline% | find /i "%~nx0" >nul
if errorlevel 1 goto :start
cmd /k call "%~f0" %*
exit /b 0

:start
set "MODE=%~1"
if /i "%MODE%"=="full" goto :mode_ok
if /i "%MODE%"=="lite" goto :mode_ok
if /i "%MODE%"=="all" goto :mode_ok

echo ============================================================
echo   XDelta Folder Patcher - wybierz wersje do zbudowania
echo ============================================================
echo.
echo   [1] PELNA            - budowanie + stosowanie patchy - Electron, duzy portable EXE
echo   [2] MINIMALISTYCZNA  - tylko stosowanie patchy - Lite, maly EXE, bez instalacji
echo   [3] OBIE wersje
echo.
choice /c 123 /n /m "Wybierz 1, 2 lub 3: "
if errorlevel 3 goto :pick_all
if errorlevel 2 goto :pick_lite
set "MODE=full"
goto :mode_ok
:pick_lite
set "MODE=lite"
goto :mode_ok
:pick_all
set "MODE=all"

:mode_ok
echo.
echo ============================================================
echo   Tryb: %MODE%
echo ============================================================
echo.

where node >nul 2>nul
if errorlevel 1 goto :no_node
where npm >nul 2>nul
if errorlevel 1 goto :no_node
goto :step_npm

:no_node
echo [BLAD] Nie znaleziono Node.js lub npm.
echo        Zainstaluj wersje LTS z https://nodejs.org/ i uruchom ten plik ponownie.
goto :fail

:step_npm
echo [1/4] Instalacja zaleznosci - npm install ...
if /i "%MODE%"=="lite" goto :npm_lite
call npm install --no-audit --no-fund
if errorlevel 1 goto :fail
goto :step_xdelta

:npm_lite
rem Lite nie potrzebuje Electrona - pomijamy jego binarki i pakiety deweloperskie
set "ELECTRON_SKIP_BINARY_DOWNLOAD=1"
call npm install --omit=dev --no-audit --no-fund
if errorlevel 1 goto :fail

:step_xdelta
echo.
echo [2/4] Pobieranie xdelta3.exe 3.3.0 - jesli brak w folderze bin ...
call node scripts\get-xdelta.cjs
if errorlevel 1 goto :fail
if not exist "bin\xdelta3.exe" goto :no_xdelta
goto :get_version

:no_xdelta
echo [BLAD] Brak pliku bin\xdelta3.exe - pobierz go recznie z https://github.com/jmacd/xdelta/releases
echo        i zapisz jako bin\xdelta3.exe
goto :fail

:get_version
set "VER="
for /f "usebackq delims=" %%v in (`node -p "require('./package.json').version"`) do set "VER=%%v"
if not defined VER set "VER=1.0.0"
echo        Wersja programu: %VER%

if /i "%MODE%"=="lite" goto :do_lite

:do_full
echo.
echo [3/4] Budowanie interfejsu - Vite ...
call npm run build
if errorlevel 1 goto :fail
if not exist "dist\index.html" goto :no_dist

echo.
echo [4/4] Pakowanie PELNEJ aplikacji do EXE - electron-builder ...
set "CSC_IDENTITY_AUTO_DISCOVERY=false"
call npx electron-builder --win --x64 --config electron-builder.yml
if errorlevel 1 goto :eb_fail

if /i "%MODE%"=="full" goto :done

:do_lite
echo.
echo [Lite] Kompilacja wersji MINIMALISTYCZNEJ - csc.exe z .NET Framework ...
call :build_lite
if errorlevel 1 goto :fail
goto :done

:no_dist
echo [BLAD] Po budowaniu interfejsu brak pliku dist\index.html
goto :fail

:eb_fail
echo.
echo Wskazowka: jesli blad dotyczy symbolic link, wlacz Tryb dewelopera w Windows
echo            albo uruchom ten plik jako Administrator.
goto :fail

:done
echo.
echo ============================================================
echo   GOTOWE!  Pliki EXE znajduja sie w folderze:  release\
echo ============================================================
if exist release start "" explorer release
echo.
pause
exit /b 0

rem ------------------------------------------------------------
rem  :build_lite - kompilacja lite\XdpLite.cs (zawsze konczy sie exit /b)
rem ------------------------------------------------------------
:build_lite
set "CSC=%WINDIR%\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
if exist "%CSC%" goto :lite_have_csc
set "CSC=%WINDIR%\Microsoft.NET\Framework\v4.0.30319\csc.exe"
if exist "%CSC%" goto :lite_have_csc
echo [BLAD] Nie znaleziono csc.exe - kompilatora z .NET Framework 4.x.
echo        Powinien byc w %WINDIR%\Microsoft.NET\Framework64\v4.0.30319\
exit /b 1

:lite_have_csc
if exist "lite\XdpLite.cs" goto :lite_have_src
echo [BLAD] Brak pliku lite\XdpLite.cs
exit /b 1

:lite_have_src
if not exist release mkdir release
if not exist lite\obj mkdir lite\obj
set "ASM=lite\obj\AssemblyInfo.g.cs"
> "%ASM%" echo using System.Reflection;
>> "%ASM%" echo [assembly: AssemblyTitle("XDelta Patcher Lite")]
>> "%ASM%" echo [assembly: AssemblyVersion("%VER%.0")]
>> "%ASM%" echo [assembly: AssemblyFileVersion("%VER%.0")]
set "LITE_OUT=release\XDelta-Patcher-Lite-%VER%.exe"
set "LITE_LOG=lite\obj\csc.log"
set "ICON="
if exist lite\icon.ico set "ICON=/win32icon:lite\icon.ico"
if exist "%LITE_OUT%" del /q "%LITE_OUT%" >nul 2>nul

"%CSC%" /nologo /target:winexe /optimize+ /platform:anycpu /codepage:65001 /out:"%LITE_OUT%" %ICON% /resource:"bin\xdelta3.exe,xdelta3.exe" /r:System.dll /r:System.Core.dll /r:System.Drawing.dll /r:System.Windows.Forms.dll /r:System.Web.Extensions.dll /r:System.IO.Compression.dll /r:System.IO.Compression.FileSystem.dll "lite\XdpLite.cs" "%ASM%" > "%LITE_LOG%" 2>&1
if errorlevel 1 goto :lite_csc_fail
if not exist "%LITE_OUT%" goto :lite_csc_fail
for %%F in ("%LITE_OUT%") do echo [Lite] OK: %LITE_OUT%  -  %%~zF bajtow
exit /b 0

:lite_csc_fail
echo.
echo [BLAD] Kompilacja wersji Lite nie powiodla sie. Komunikaty kompilatora:
echo ------------------------------------------------------------
type "%LITE_LOG%"
echo ------------------------------------------------------------
echo Pelny log zapisano w: %LITE_LOG%
exit /b 1

:fail
echo.
echo ============================================================
echo   BUDOWANIE NIE POWIODLO SIE - patrz komunikaty powyzej
echo ============================================================
echo.
pause
exit /b 1
