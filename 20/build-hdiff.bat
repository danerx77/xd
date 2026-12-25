@echo off
setlocal EnableExtensions
cd /d "%~dp0"
title HDiff Folder Patcher - budowanie EXE
rem Osobny program "HDiff Folder Patcher" - WYLACZNIE silnik HDiffPatch (hdiffz / hpatchz). Wymaga Node.js.
rem To samo, co: build.bat hfull   (wynik: release\HDiff-Folder-Patcher-wersja-portable.exe)
rem Wersje Lite tylko z HDiffPatch: build-lite.bat hdiff
call "%~dp0build.bat" hfull
exit /b %errorlevel%
