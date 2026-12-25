@echo off
rem Tryb konsolowy (Windows): xdp.cmd doctor ^| info ^| build ^| apply ^| check ^| hash ^| raw   (xdp.cmd --help)
rem Ten sam rdzen co okno programu - wymaga Node.js oraz bin\xdelta3.exe / hdiffz.exe / hpatchz.exe (node scripts\get-xdelta.cjs).
where node >nul 2>nul
if errorlevel 1 goto :no_node
node "%~dp0scripts\xdp-cli.cjs" %*
exit /b %errorlevel%

:no_node
echo [BLAD] Nie znaleziono Node.js. Zainstaluj wersje LTS z https://nodejs.org/
exit /b 1
