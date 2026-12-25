#!/usr/bin/env bash
# =====================================================================================================================
#  XDelta Folder Patcher - uruchomienie pelnego programu ZE ZRODEL na Linuksie / macOS  (odpowiednik run.bat; od 1.18.0)
#
#  Uzycie:  bash run.sh            - uruchamia program (buduje interfejs, jesli trzeba)
#           bash run.sh rebuild    - wymusza ponowne zbudowanie interfejsu
#  Wydanie "HDiff Folder Patcher" (tylko HDiffPatch):  bash run-hdiff.sh
#  Android / Termux: okno nie dziala - uzyj ./xdp (tryb konsolowy), patrz scripts/termux-setup.sh
#
#  Plik ma konczyc linie znakiem LF i zawierac tylko znaki ASCII.
# =====================================================================================================================
set -u
cd "$(dirname "$0")" || exit 1

fail() { printf '\n[BLAD] %s\n' "$*" >&2; exit 1; }

if [ "$(uname -o 2>/dev/null || true)" = "Android" ] || [ -n "${TERMUX_VERSION:-}" ]; then
  echo "[INFO] Android / Termux: okno (Electron) nie dziala na Androidzie. Uzyj trybu konsolowego:  bash scripts/termux-setup.sh  i  ./xdp --help"
  exit 0
fi
command -v node >/dev/null 2>&1 || fail "Nie znaleziono Node.js. Zainstaluj wersje LTS z https://nodejs.org/ (albo apt install nodejs npm / brew install node)."

if [ ! -d node_modules/electron ] || [ ! -x node_modules/.bin/electron ]; then
  echo "Pierwsze uruchomienie - instalacja zaleznosci..."
  npm install --no-audit --no-fund || fail "npm install nie powiodl sie."
fi

# get-xdelta.cjs i get-hdiffpatch.cjs same pomijaja pobieranie, gdy pliki w bin/ maja wlasciwa wersje
node scripts/get-xdelta.cjs || fail "Nie pobrano xdelta3 (apt install xdelta3 / brew install xdelta, potem: node scripts/get-xdelta.cjs --system)."
node scripts/get-hdiffpatch.cjs || echo "[UWAGA] Nie pobrano HDiffPatch - program sprobuje pobrac go sam; xdelta3 dziala bez niego."

if [ "${1:-}" = "rebuild" ] || [ ! -f dist/index.html ]; then
  echo "Budowanie interfejsu..."
  npm run build || fail "Budowanie interfejsu nie powiodlo sie."
fi

# Linux: root / brak user namespaces (kontener, Ubuntu 24.04 + AppArmor) - Chromium wymaga wtedy --no-sandbox
if [ "$(uname -s)" = "Linux" ]; then
  [ "$(id -u)" = "0" ] && export XDP_NO_SANDBOX=1
  if [ -z "${DISPLAY:-}" ] && [ -z "${WAYLAND_DISPLAY:-}" ]; then
    echo "[UWAGA] Nie wykryto srodowiska graficznego (DISPLAY / WAYLAND_DISPLAY). Bez okna uzyj trybu konsolowego:  ./xdp --help"
  fi
fi

echo "Uruchamianie..."
exec node_modules/.bin/electron electron/main.cjs "$@"
