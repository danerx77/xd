#!/usr/bin/env bash
# Uruchamia wydanie "HDiff Folder Patcher" (tylko HDiffPatch) ze zrodel - Linux / macOS (odpowiednik run-hdiff.bat).
cd "$(dirname "$0")" || exit 1
export XDP_FLAVOR=hdiff
exec bash ./run.sh "$@"
