# XDelta Folder Patcher 1.18.0

Patche **xdelta3** i **HDiffPatch** dla całych folderów (gry, tłumaczenia, mody) – ze strukturą folderów, sumami SHA-256, kopią zapasową
i samodzielnymi patcherami `.exe` (Windows). Pełna dokumentacja (architektura, format `.xdp`, dziennik zmian, audyty): **[AGENTS.md](AGENTS.md)**.

| System | Co zbudujesz | Polecenie | Wynik w `release/` |
|---|---|---|---|
| **Windows 10/11 x64** | pełna (Electron), Lite, Mini, HDiff | `build.bat` (menu), `build-lite.bat`, `build-hdiff.bat` | `*-portable.exe`, `XDelta-Patcher-Lite/Mini-*.exe` |
| **Linux x64 / arm64** | pełna (Electron), HDiff | `bash build.sh` (menu), `bash build-hdiff.sh` | `.AppImage`, `.tar.gz` (+ `.deb`: `bash build.sh deb`) |
| **macOS Intel / Apple Silicon** | pełna (Electron), HDiff | `bash build.sh` (tylko na macOS), `XDP_ARCH=x64 bash build.sh` | `.dmg`, `.zip` |
| **Android (Termux)** | tryb konsolowy (bez okna) | `bash scripts/termux-setup.sh` → `xdp --help` | – (skrypty, bez APK) |

Uruchomienie ze źródeł (bez pakowania): `run.bat` (Windows) · `bash run.sh` (Linux / macOS) · `run-hdiff.bat` / `bash run-hdiff.sh` (wydanie tylko z HDiffPatch).

## Linux

```bash
sudo apt install nodejs npm          # Node.js >= 18 (albo nvm / nodejs.org)
bash build.sh                        # menu: 1 pełna, 2 HDiff, 3 obie, 4 sam interfejs
chmod +x release/*.AppImage && ./release/XDelta-Folder-Patcher-*-linux-*.AppImage
```
`xdelta3`, `hdiffz` i `hpatchz` pobiera i pakuje skrypt (oficjalne binarki). Gdy AppImage nie startuje: `sudo apt install libfuse2` albo `--appimage-extract-and-run`.

## macOS

```bash
brew install node
bash build.sh                        # pakiet .dmg dla architektury komputera; Intel na M1: XDP_ARCH=x64 bash build.sh
```
Program jest niepodpisany: pierwsze uruchomienie – prawy przycisk → **Otwórz**, albo `xattr -cr "/Applications/XDelta Folder Patcher.app"`.
Podpis „ad hoc” (Apple Silicon): `XDP_MAC_ADHOC=1 bash build.sh`.

## Android

Okno (Electron) ani Lite (WinForms) na Androidzie nie działają. **Tryb konsolowy działa** – ten sam rdzeń, te same formaty patchy:

```bash
# Termux z F-Droid, potem:
termux-setup-storage
bash scripts/termux-setup.sh
xdp apply /sdcard/Download/poprawka.xdp /sdcard/Gra -o /sdcard/Gra_po_patchu
xdp build /sdcard/Gra_zmodyfikowana /sdcard/Gra -o /sdcard/Download/poprawka.xdp --engine hdiffpatch
xdp check poprawka.xdp /sdcard/Gra
```

## Tryb konsolowy (`xdp`, wszystkie systemy z Node.js ≥ 18)

`./xdp doctor | info | build | apply | check | hash | raw` (Windows: `xdp.cmd`), szczegóły: `./xdp --help`.

## Testy

```bash
node scripts/get-xdelta.cjs && node scripts/get-hdiffpatch.cjs   # binarki dla tego systemu do bin/
node scripts/selftest.cjs            # rdzeń + skrypty + CLI
node scripts/hdiff-raw-test.cjs      # surowe .hdiff
npx tsc --noEmit && npm run build    # interfejs
```
