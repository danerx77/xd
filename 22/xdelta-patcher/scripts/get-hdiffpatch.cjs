'use strict';
/**
 * Pobiera oficjalne HDiffPatch (https://github.com/sisong/HDiffPatch, v5.1.3, Windows x64) do folderu bin/:
 *   bin/hdiffz.exe  – tworzenie delt (potrzebny przy BUDOWIE patcha)
 *   bin/hpatchz.exe – stosowanie delt (potrzebny przy STOSOWANIU patcha; w wersji Lite jest osadzany w .exe)
 *   node scripts/get-hdiffpatch.cjs                  – pobiera, jeśli plików brak
 *   node scripts/get-hdiffpatch.cjs --force          – pobiera ponownie
 *   node scripts/get-hdiffpatch.cjs --platform linux64   – (testy/CI) binarki linux64 / linux_arm64 / linux_arm32 / macos / windows32 / windows_arm64
 * (1.18.0) bez `--platform` skrypt wybiera binarki dla systemu, na którym działa (Windows / Linux / macOS; XDP_ARCH wymusza architekturę).
 */
const fs = require('fs');
const path = require('path');
const https = require('https');
const yauzl = require('yauzl');

const VERSION = '5.1.3';
const argv = process.argv.slice(2);
const pi = argv.indexOf('--platform');
/** (1.18.0) Domyślna platforma = ta, na której działa skrypt (Windows → windows64 jak dotąd; Linux / macOS / Termux też). */
function hostPlatform() {
  const arch = process.env.XDP_ARCH || process.arch;
  if (process.platform === 'win32') return arch === 'arm64' ? 'windows_arm64' : arch === 'ia32' ? 'windows32' : 'windows64';
  if (process.platform === 'darwin') return 'macos';
  if (arch === 'arm64') return 'linux_arm64';
  if (arch === 'arm') return 'linux_arm32';
  if (arch === 'ia32') return 'linux32';
  return 'linux64';
}
const PLATFORM = pi >= 0 && argv[pi + 1] ? argv[pi + 1] : hostPlatform();
const WIN = PLATFORM.startsWith('windows');
const URL_ZIP = `https://github.com/sisong/HDiffPatch/releases/download/v${VERSION}/hdiffpatch_v${VERSION}_bin_${PLATFORM}.zip`;
const binDir = path.join(__dirname, '..', 'bin');
const NAMES = WIN ? ['hdiffz.exe', 'hpatchz.exe'] : ['hdiffz', 'hpatchz'];
const marker = path.join(binDir, 'hdiffpatch.version');

function download(url, redirects = 0) {
  return new Promise((resolve, reject) => {
    if (redirects > 8) return reject(new Error('Zbyt wiele przekierowań'));
    https
      .get(url, { headers: { 'User-Agent': 'xdelta-folder-patcher' } }, (res) => {
        if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location) {
          res.resume();
          return resolve(download(new URL(res.headers.location, url).toString(), redirects + 1));
        }
        if (res.statusCode !== 200) {
          res.resume();
          return reject(new Error(`HTTP ${res.statusCode}`));
        }
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => resolve(Buffer.concat(chunks)));
        res.on('error', reject);
      })
      .on('error', reject);
  });
}

/** Wyciąga z archiwum wskazane pliki (po samej nazwie, niezależnie od podfolderu) → { nazwa: Buffer }. */
function unzipFiles(buffer, names) {
  return new Promise((resolve, reject) => {
    const found = {};
    yauzl.fromBuffer(buffer, { lazyEntries: true }, (err, zf) => {
      if (err) return reject(err);
      zf.on('entry', (e) => {
        const base = e.fileName.split('/').pop();
        if (names.includes(base) && !found[base]) {
          zf.openReadStream(e, (er, rs) => {
            if (er) return reject(er);
            const chunks = [];
            rs.on('data', (c) => chunks.push(c));
            rs.on('error', reject);
            rs.on('end', () => {
              found[base] = Buffer.concat(chunks);
              zf.readEntry();
            });
          });
        } else zf.readEntry();
      });
      zf.on('end', () => {
        const missing = names.filter((n) => !found[n]);
        if (missing.length) reject(new Error('W archiwum brakuje: ' + missing.join(', ')));
        else resolve(found);
      });
      zf.readEntry();
    });
  });
}

(async () => {
  const have = fs.existsSync(marker) ? fs.readFileSync(marker, 'utf8').trim() : '';
  const present = NAMES.every((n) => fs.existsSync(path.join(binDir, n)) && fs.statSync(path.join(binDir, n)).size > 100000);
  if (present && have === `${VERSION}-${PLATFORM}` && !argv.includes('--force')) {
    console.log(`[hdiffpatch] bin/${NAMES.join(' + bin/')} (${VERSION}) już istnieją – pomijam pobieranie.`);
    return;
  }
  console.log(`[hdiffpatch] Pobieranie HDiffPatch ${VERSION} (${PLATFORM})…`);
  const zip = await download(URL_ZIP);
  const files = await unzipFiles(zip, NAMES);
  fs.mkdirSync(binDir, { recursive: true });
  for (const n of NAMES) {
    if (files[n].length < 100000) throw new Error(`Pobrany plik ${n} jest zbyt mały – coś poszło nie tak.`);
    fs.writeFileSync(path.join(binDir, n), files[n], { mode: 0o755 });
    console.log(`[hdiffpatch] Zapisano bin/${n} (${(files[n].length / 1024).toFixed(0)} KB)`);
  }
  fs.writeFileSync(marker, `${VERSION}-${PLATFORM}`);
})().catch((e) => {
  console.error('[hdiffpatch] BŁĄD: ' + e.message);
  console.error('Pobierz ręcznie: ' + URL_ZIP + `\nRozpakuj ${NAMES.join(' i ')} do folderu bin${WIN ? '\\' : '/'} (Linux/macOS: chmod +x bin/hdiffz bin/hpatchz).`);
  process.exit(1);
});
