#!/usr/bin/env bash
# Osobny program "HDiff Folder Patcher" - WYLACZNIE silnik HDiffPatch (hdiffz / hpatchz). Linux i macOS. Wymaga Node.js.
# To samo, co: bash build.sh hfull   (wynik: release/HDiff-Folder-Patcher-<wersja>-linux-<arch>.AppImage albo ...-mac-<arch>.dmg)
cd "$(dirname "$0")" || exit 1
exec bash ./build.sh hfull "$@"
