'use strict';
/**
 * Pobiera oficjalny xdelta3 (jmacd/xdelta, v3.3.0) do folderu bin/ – dla Windows, Linuksa i macOS.
 *   node scripts/get-xdelta.cjs                      – pobiera binarkę DLA TEGO SYSTEMU, jeśli jej brak
 *   node scripts/get-xdelta.cjs --force              – pobiera ponownie
 *   node scripts/get-xdelta.cjs --platform <p>       – p: windows-x86_64 | windows-x86 | windows-arm64 |
 *                                                         linux-x86_64 | linux-arm64 | macos-x86_64 | macos-arm64
 *   XDP_ARCH=x64|arm64                               – wymusza architekturę (np. budowa Maca Intel na Macu M1)
 *   node scripts/get-xdelta.cjs --system             – nie pobiera: kopiuje xdelta3 z PATH (apt/brew/pkg install xdelta3)
 * Windows (bez zmian względem 1.17.0): bin/xdelta3.exe + bin/xdelta3.version ("3.3.0").
 * Linux / macOS (1.18.0): bin/xdelta3 (chmod 755) + bin/xdelta3.unix.version ("3.3.0-<platforma>").
 * Gdy pobranie się nie uda, a w PATH jest xdelta3 (np. Termux, Alpine) – skrypt używa go zamiast kończyć błędem.
 */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { download, unzipFiles, untarGzFiles } = require('./dl-util.cjs');

const VERSION = '3.3.0';
const argv = process.argv.slice(2);
const flag = (n) => argv.includes(n);
const pi = argv.indexOf('--platform');

function hostPlatform() {
  const arch = process.env.XDP_ARCH || process.arch;
  const a64 = arch === 'arm64' ? 'arm64' : 'x86_64';
  if (process.platform === 'win32') return arch === 'arm64' ? 'windows-arm64' : arch === 'ia32' ? 'windows-x86' : 'windows-x86_64';
  if (process.platform === 'darwin') return 'macos-' + a64;
  if (process.platform === 'linux' && (arch === 'arm64' || arch === 'x64' || arch === 'x86_64')) return 'linux-' + a64;
  return null; // arm32 / ia32 / inne (np. Termux na 32-bit) – brak oficjalnej binarki
}

const PLATFORM = pi >= 0 && argv[pi + 1] ? argv[pi + 1] : hostPlatform();
const WIN = !!PLATFORM && PLATFORM.startsWith('windows');
const NAME = WIN ? 'xdelta3.exe' : 'xdelta3';
const EXT = WIN ? 'zip' : 'tar.gz';
const URL_PKG = PLATFORM ? `https://github.com/jmacd/xdelta/releases/download/v${VERSION}/xdelta3-${VERSION}-${PLATFORM}.${EXT}` : '';
const binDir = path.join(__dirname, '..', 'bin');
const target = path.join(binDir, NAME);
const marker = path.join(binDir, WIN ? 'xdelta3.version' : 'xdelta3.unix.version');
const markerValue = WIN && PLATFORM === 'windows-x86_64' ? VERSION : `${VERSION}-${PLATFORM}`;

/** Czy plik da się uruchomić (tylko gdy platforma docelowa = ta, na której jesteśmy). */
function runs(file) {
  const r = spawnSync(file, ['-V'], { encoding: 'utf8', timeout: 15000 });
  return !r.error && /xdelta/i.test((r.stdout || '') + (r.stderr || ''));
}

function fromSystem() {
  const which = process.platform === 'win32' ? 'where' : 'which';
  const r = spawnSync(which, ['xdelta3'], { encoding: 'utf8' });
  const p = r.status === 0 ? (r.stdout || '').split(/\r?\n/)[0].trim() : '';
  if (!p || !fs.existsSync(p)) return false;
  fs.mkdirSync(binDir, { recursive: true });
  fs.copyFileSync(p, target);
  fs.chmodSync(target, 0o755);
  fs.writeFileSync(marker, `system-${path.basename(p)}`);
  console.log(`[xdelta] Użyto xdelta3 z systemu: ${p} → bin/${NAME}`);
  return true;
}

(async () => {
  if (flag('--system')) {
    if (fromSystem()) return;
    throw new Error('Nie znaleziono xdelta3 w PATH (zainstaluj: apt install xdelta3 / brew install xdelta / pkg install xdelta3).');
  }
  if (!PLATFORM) {
    if (fromSystem()) return;
    throw new Error(`Brak oficjalnej binarki xdelta3 dla ${process.platform}/${process.arch}. Zainstaluj pakiet xdelta3 systemu (apt/pkg/brew) i uruchom: node scripts/get-xdelta.cjs --system`);
  }
  const have = fs.existsSync(marker) ? fs.readFileSync(marker, 'utf8').trim() : '';
  if (fs.existsSync(target) && fs.statSync(target).size > 100000 && have === markerValue && !flag('--force')) {
    console.log(`[xdelta] bin/${NAME} (${VERSION}, ${PLATFORM}) już istnieje – pomijam pobieranie.`);
    return;
  }
  console.log(`[xdelta] Pobieranie xdelta3 ${VERSION} (${PLATFORM})…`);
  let bin;
  try {
    const pkg = await download(URL_PKG);
    const files = WIN ? await unzipFiles(pkg, [NAME]) : untarGzFiles(pkg, [NAME]);
    bin = files[NAME];
    if (!bin) throw new Error(`W archiwum nie znaleziono pliku ${NAME}`);
    if (bin.length < 100000) throw new Error('Pobrany plik jest zbyt mały – coś poszło nie tak.');
  } catch (e) {
    // Termux / egzotyczne systemy / brak internetu: jeśli xdelta3 jest w systemie – użyj go
    console.warn(`[xdelta] Pobranie nie powiodło się (${e.message}) – szukam xdelta3 w systemie…`);
    if (!WIN && fromSystem()) return;
    throw e;
  }
  fs.mkdirSync(binDir, { recursive: true });
  fs.writeFileSync(target, bin, { mode: 0o755 });
  if (!WIN) fs.chmodSync(target, 0o755);
  fs.writeFileSync(marker, markerValue);
  console.log(`[xdelta] Zapisano ${target} (${(bin.length / 1024).toFixed(0)} KB)`);
  if (PLATFORM === hostPlatform() && !runs(target)) console.warn('[xdelta] UWAGA: pobrana binarka nie uruchamia się na tym systemie – spróbuj: node scripts/get-xdelta.cjs --system');
})().catch((e) => {
  console.error('[xdelta] BŁĄD: ' + e.message);
  if (URL_PKG) console.error('Pobierz ręcznie: ' + URL_PKG + `\nRozpakuj ${NAME} i zapisz w folderze bin${WIN ? '\\' : '/'} (Linux/macOS: chmod +x bin/xdelta3).`);
  process.exit(1);
});
