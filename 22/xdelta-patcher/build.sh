#!/usr/bin/env bash
# =====================================================================================================================
#  XDelta Folder Patcher - budowanie programu na LINUKSIE i macOS  (odpowiednik build.bat dla Windows; od 1.18.0)
#
#  Uzycie:   bash build.sh              - menu
#            bash build.sh full         - pelna wersja (xdelta3 + HDiffPatch)
#            bash build.sh hfull        - "HDiff Folder Patcher" (tylko HDiffPatch)   (= bash build-hdiff.sh)
#            bash build.sh all          - obie powyzsze
#            bash build.sh ui           - tylko interfejs (dist/index.html) - szybki test
#            bash build.sh dir          - pelna wersja jako rozpakowany folder (release/linux-unpacked, bez AppImage)
#            bash build.sh deb          - pelna wersja jako pakiet .deb (Linux) - dodatkowo do AppImage i tar.gz
#
#  Wynik trafia do folderu release/:
#    Linux : XDelta-Folder-Patcher-<wersja>-linux-<arch>.AppImage  oraz  ...-linux-<arch>.tar.gz   (+ .deb)
#    macOS : XDelta-Folder-Patcher-<wersja>-mac-<arch>.dmg         oraz  ...-mac-<arch>.zip
#
#  Zmienne srodowiskowe:
#    XDP_ARCH=x64|arm64     architektura docelowa (domyslnie ta sama co komputer; macOS buduje tylko na macOS)
#    XDP_TARGETS="AppImage tar.gz deb"   wlasna lista formatow Linuksa      XDP_MAC_ADHOC=1   podpis "ad hoc" na macOS
#
#  Wersje LITE / MINI (WinForms, csc.exe) sa wylacznie dla Windows - na Linuksie i macOS uzywaj pelnej wersji (Electron)
#  albo trybu konsolowego:  ./xdp --help
#  Android: Electron nie dziala na Androidzie - uzyj trybu konsolowego w Termux (scripts/termux-setup.sh).
#
#  Plik ma konczyc linie znakiem LF i zawierac tylko znaki ASCII. Nie wolajemy niczego bez sprawdzenia, ze istnieje.
# =====================================================================================================================
set -u
set -o pipefail
cd "$(dirname "$0")" || exit 1
ROOT="$(pwd)"

say()  { printf '%s\n' "$*"; }
fail() { printf '\n[BLAD] %s\n' "$*" >&2; [ -t 0 ] && [ -z "${XDP_NO_PAUSE:-}" ] && { printf 'Nacisnij Enter, aby zamknac... '; read -r _; }; exit 1; }

# --- system -----------------------------------------------------------------------------------------------------
OS="$(uname -s)"
KERNEL_OS="$(uname -o 2>/dev/null || true)"
if [ "$KERNEL_OS" = "Android" ] || [ -n "${TERMUX_VERSION:-}" ]; then
  say "[INFO] Android / Termux: pelna wersja z oknem (Electron) nie dziala na Androidzie."
  say "       Uzyj trybu konsolowego:  bash scripts/termux-setup.sh   a potem   ./xdp --help"
  exit 0
fi
case "$OS" in
  Linux)  PLATFORM=linux ;;
  Darwin) PLATFORM=mac ;;
  *) fail "Nieobslugiwany system: $OS (ten skrypt jest dla Linuksa i macOS; w Windows uzyj build.bat)" ;;
esac

if [ -n "${XDP_ARCH:-}" ]; then ARCH="$XDP_ARCH"; else
  case "$(uname -m)" in
    x86_64|amd64) ARCH=x64 ;;
    aarch64|arm64) ARCH=arm64 ;;
    *) fail "Nieobslugiwana architektura: $(uname -m) (obslugiwane: x86_64, arm64; ustaw XDP_ARCH=x64|arm64)" ;;
  esac
fi
case "$ARCH" in x64|arm64) ;; *) fail "XDP_ARCH musi byc x64 albo arm64 (jest: $ARCH)" ;; esac
export XDP_ARCH="$ARCH"

if [ "$PLATFORM" = "mac" ] && [ "$ARCH" != "x64" ] && [ "$ARCH" != "arm64" ]; then fail "macOS: x64 albo arm64"; fi

# --- wersja (plik VERSION; package.json bywa nadpisany szablonem 0.0.0) -------------------------------------------
XDP_VER="1.0.0"
[ -f VERSION ] && XDP_VER="$(tr -d ' \r\n' < VERSION)"

# --- wybor wersji ---------------------------------------------------------------------------------------------------
MODE="${1:-}"
if [ -z "$MODE" ]; then
  if [ -t 0 ]; then
    say ""
    say "  XDelta Folder Patcher ${XDP_VER} - budowanie (${OS} ${ARCH})"
    say "  ------------------------------------------------------------"
    say "   [1] PELNA        xdelta3 + HDiffPatch (Electron)"
    say "   [2] HDIFF PELNA  tylko HDiffPatch (Electron)"
    say "   [3] OBIE         pelna + hdiff"
    say "   [4] TYLKO UI     sam interfejs (dist/index.html), bez pakowania"
    say "   [0] Wyjscie"
    printf '  Wybierz [1-4]: '
    read -r CH
    case "$CH" in 1) MODE=full ;; 2) MODE=hfull ;; 3) MODE=all ;; 4) MODE=ui ;; *) exit 0 ;; esac
  else
    MODE=full
  fi
fi
case "$MODE" in full|hfull|all|ui|dir|deb) ;; lite|mini|hlite|hmini|hdiff) fail "Wersje Lite / Mini sa tylko dla Windows (build-lite.bat). Tu: full, hfull, all, ui, dir, deb." ;; *) fail "Nieznany tryb: $MODE (full | hfull | all | ui | dir | deb)" ;; esac

# --- Node.js ---------------------------------------------------------------------------------------------------------
command -v node >/dev/null 2>&1 || fail "Nie znaleziono Node.js. Zainstaluj wersje LTS (>= 18): https://nodejs.org/  albo  apt install nodejs npm / brew install node"
command -v npm  >/dev/null 2>&1 || fail "Nie znaleziono npm (instalowany razem z Node.js)."
NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)"
[ "$NODE_MAJOR" -ge 18 ] 2>/dev/null || fail "Node.js jest za stary (jest $(node -v), potrzeba >= 18)."

if [ "$MODE" = "dir" ] || [ "$MODE" = "deb" ]; then FLAV=full; else FLAV="$MODE"; fi

# --- [1/4] zaleznosci --------------------------------------------------------------------------------------------------
say ""
say "[1/4] Instalacja zaleznosci - npm install ..."
if [ ! -x node_modules/.bin/electron-builder ] || [ ! -d node_modules/electron ]; then
  npm install --no-audit --no-fund || fail "npm install nie powiodl sie."
else
  say "      node_modules juz istnieje - pomijam."
fi

# --- [2/4] silniki -------------------------------------------------------------------------------------------------------
say ""
say "[2/4] Silniki delt (bin/) ..."
if [ "$FLAV" != "hfull" ] && [ "$FLAV" != "ui" ]; then
  node scripts/get-xdelta.cjs || fail "Nie pobrano xdelta3. Zainstaluj pakiet xdelta3 (apt/brew) i uruchom: node scripts/get-xdelta.cjs --system"
fi
if [ "$FLAV" != "ui" ]; then
  if ! node scripts/get-hdiffpatch.cjs; then
    if [ "$FLAV" = "hfull" ]; then fail "Nie pobrano HDiffPatch (wymagany w wydaniu hdiff)."; fi
    say "[UWAGA] Nie pobrano HDiffPatch - program sprobuje pobrac go sam; xdelta3 dziala bez niego."
  fi
fi

# --- [3/4] interfejs ---------------------------------------------------------------------------------------------------------
say ""
say "[3/4] Budowanie interfejsu (Vite) ..."
npm run build || fail "Budowanie interfejsu nie powiodlo sie (npm run build)."
[ -f dist/index.html ] || fail "Brak dist/index.html po budowie interfejsu."
if [ "$MODE" = "ui" ]; then say ""; say "GOTOWE: dist/index.html (podglad UI z atrapa backendu)"; exit 0; fi

# --- [4/4] pakowanie -----------------------------------------------------------------------------------------------------------
say ""
say "[4/4] Pakowanie - electron-builder (${PLATFORM}, ${ARCH}) ..."
EB_COMMON=("-c.extraMetadata.version=${XDP_VER}" "--${ARCH}")

pack() { # $1 = plik konfiguracji, reszta = cel
  local cfg="$1"; shift
  if [ "$PLATFORM" = "linux" ]; then
    local targets="${XDP_TARGETS:-AppImage tar.gz}"
    [ "$MODE" = "deb" ] && targets="AppImage tar.gz deb"
    if [ "$MODE" = "dir" ]; then
      npx electron-builder --linux dir "${EB_COMMON[@]}" --config "$cfg"
    else
      # shellcheck disable=SC2086
      npx electron-builder --linux $targets "${EB_COMMON[@]}" --config "$cfg"
    fi
  else
    [ "$(uname -s)" = "Darwin" ] || fail "Pakiety macOS (.dmg) mozna zbudowac tylko na macOS."
    local extra=()
    [ -n "${XDP_MAC_ADHOC:-}" ] && extra=("-c.mac.identity=-")
    if [ "$MODE" = "dir" ]; then
      npx electron-builder --mac dir "${EB_COMMON[@]}" ${extra[@]+"${extra[@]}"} --config "$cfg"
    else
      npx electron-builder --mac dmg zip "${EB_COMMON[@]}" ${extra[@]+"${extra[@]}"} --config "$cfg"
    fi
  fi
}

case "$MODE" in
  full|dir|deb) pack electron-builder-unix.yml || fail "electron-builder (pelna wersja) zglosil blad." ;;
  hfull)        pack electron-builder-unix-hdiff.yml || fail "electron-builder (wydanie hdiff) zglosil blad." ;;
  all)
    pack electron-builder-unix.yml || fail "electron-builder (pelna wersja) zglosil blad."
    pack electron-builder-unix-hdiff.yml || fail "electron-builder (wydanie hdiff) zglosil blad."
    ;;
esac

say ""
say "======================================================================"
say "  GOTOWE!  Wersja ${XDP_VER}  -  pliki znajduja sie w folderze:  release/"
say "======================================================================"
ls -1 release 2>/dev/null | grep -E '\.(AppImage|tar\.gz|deb|dmg|zip)$' | sed 's/^/    /'
if [ "$PLATFORM" = "linux" ]; then
  say ""
  say "  Uruchomienie AppImage:  chmod +x release/*.AppImage && ./release/XDelta-Folder-Patcher-${XDP_VER}-linux-*.AppImage"
  say "  (gdy brakuje FUSE: --appimage-extract-and-run albo apt install libfuse2)"
else
  say ""
  say "  Program jest niepodpisany - przy pierwszym uruchomieniu: prawy przycisk -> Otworz, albo:  xattr -cr \"/Applications/XDelta Folder Patcher.app\""
fi
exit 0
