#!/usr/bin/env bash
# =====================================================================================================================
#  ANDROID (Termux): przygotowanie TRYBU KONSOLOWEGO XDelta Folder Patcher  (od 1.18.0)
#
#  Czego NIE da sie zrobic: pelnej wersji z oknem (Electron) ani wersji Lite (WinForms) na Androidzie uruchomic sie nie da -
#  Electron nie ma wersji dla Androida. Dziala natomiast TEN SAM RDZEN (budowa i stosowanie .xdp / .hdiff, sumy kontrolne)
#  w terminalu Termux:   ./xdp build ...   ./xdp apply ...   ./xdp check ...   ./xdp info ...
#
#  Instalacja Termux: F-Droid (https://f-droid.org/packages/com.termux/) - wersja ze Sklepu Play jest przestarzala.
#  Uzycie:  bash scripts/termux-setup.sh
#  Dostep do plikow telefonu:  termux-setup-storage   (potem /sdcard/... jest dostepne z Termux)
# =====================================================================================================================
set -u
cd "$(dirname "$0")/.." || exit 1

say()  { printf '%s\n' "$*"; }
fail() { printf '\n[BLAD] %s\n' "$*" >&2; exit 1; }

if [ -z "${PREFIX:-}" ] || [ ! -d "${PREFIX:-/nonexistent}" ]; then
  say "[UWAGA] To nie wyglada na Termux (brak \$PREFIX). Skrypt przygotuje srodowisko mimo to - na zwyklym Linuksie uzyj raczej ./run.sh albo ./build.sh."
fi

say "[1/4] Pakiety Termux: nodejs, xdelta3 ..."
if command -v pkg >/dev/null 2>&1; then
  pkg update -y || say "[UWAGA] pkg update nie powiodl sie - kontynuuje."
  pkg install -y nodejs xdelta3 || fail "Nie zainstalowano nodejs / xdelta3 (pkg install nodejs xdelta3)."
else
  command -v node >/dev/null 2>&1 || fail "Brak Node.js (>= 18)."
fi

say ""
say "[2/4] Zaleznosci npm (bez Electrona - nie jest potrzebny w trybie konsolowym) ..."
ELECTRON_SKIP_BINARY_DOWNLOAD=1 npm install --omit=dev --ignore-scripts --no-audit --no-fund || fail "npm install nie powiodl sie."

say ""
say "[3/4] Silniki delt ..."
# xdelta3: oficjalne binarki Linuksa sa budowane pod glibc - w Termux (bionic) uzywamy pakietu systemowego
node scripts/get-xdelta.cjs --system || fail "Brak xdelta3 w PATH (pkg install xdelta3)."
# HDiffPatch: oficjalne binarki linux_arm64 sa statyczne, wiec zwykle dzialaja tez na Androidzie; gdy nie - xdelta3 dziala bez nich
if node scripts/get-hdiffpatch.cjs; then
  if ! ./bin/hpatchz -v >/dev/null 2>&1; then
    say "[UWAGA] Pobrany hpatchz nie uruchamia sie na tym urzadzeniu - usuwam go. Patche HDiffPatch (.hdiff) nie beda dostepne;"
    say "        patche xdelta3 (.xdp) dzialaja normalnie. (Alternatywa: proot-distro install debian i praca w Debianie.)"
    rm -f bin/hpatchz bin/hdiffz bin/hdiffpatch.version
  fi
else
  say "[UWAGA] Nie pobrano HDiffPatch - patche xdelta3 dzialaja bez niego."
fi

say ""
say "[4/4] Skrot 'xdp' ..."
chmod +x xdp 2>/dev/null
if [ -n "${PREFIX:-}" ] && [ -d "$PREFIX/bin" ]; then
  ln -sf "$PWD/xdp" "$PREFIX/bin/xdp" && say "      Polecenie 'xdp' jest dostepne globalnie."
fi

say ""
node scripts/xdp-cli.cjs doctor
say ""
say "GOTOWE. Przyklady (pliki telefonu: najpierw termux-setup-storage):"
say "  xdp apply /sdcard/Download/poprawka.xdp /sdcard/Gra -o /sdcard/Gra_po_patchu"
say "  xdp build /sdcard/Gra_zmodyfikowana /sdcard/Gra -o /sdcard/Download/poprawka.xdp --engine hdiffpatch"
say "  xdp check /sdcard/Download/poprawka.xdp /sdcard/Gra"
