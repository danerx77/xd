'use strict';
/**
 * Wrapper na HDiffPatch (https://github.com/sisong/hdiffpatch) – drugi silnik delt obok xdelta3 (od 1.12.0).
 *  - tworzenie delty: `hdiffz [opcje] -f <stary> <nowy> <delta>`   (hdiffz.exe – tylko przy BUDOWIE patcha),
 *  - stosowanie:      `hpatchz -f [opcje] <stary> <delta> <wynik>`  (hpatchz.exe – przy stosowaniu; rozpoznaje HDIFF13 / HDIFFSF20 / HDIFFW26 sam).
 * W przeciwieństwie do xdelta3 oba programy pracują na PLIKACH (nie na stdin/stdout), więc delta jest zapisywana do pliku w
 * folderze roboczym, a przy stosowaniu wypakowywana z patcha `.xdp` do pliku tymczasowego.
 * Binarki są szukane: HDIFFZ_PATH / HPATCHZ_PATH → resources/bin → <projekt>/bin → cwd/bin → <dane użytkownika>/bin → PATH
 * (pobiera je scripts/get-hdiffpatch.cjs; od 1.13.0 program pobiera je też SAM – `install()` – do folderu danych użytkownika, gdy ich brak:
 *  dzięki temu spakowany .exe i uruchomienie bez `node scripts/get-hdiffpatch.cjs` nie kończą się błędem „brak HDiffPatch”).
 *
 * Uwaga o plikach: HDiffPatch NIE zna formatu .xdp. Jego własne pliki to delty `.hdiff` (nagłówki HDIFF13 / HDIFFSF20 / HDIFFW26) dla
 * PARY plików (stary + delta → nowy). Folder i opis patcha trzyma kontener .xdp (ZIP + manifest.json), a delty leżą w nim jako d/<id>.hdiff.
 * Opcja `rawHdiff` (budowa) zapisuje dodatkowo te delty jako zwykłe pliki .hdiff, a `applyRaw()` stosuje pojedynczy .hdiff bez .xdp.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const https = require('https');
const { spawn } = require('child_process');
const { CancelError } = require('./util.cjs');
const C = require('./checksum.cjs');

const WIN = process.platform === 'win32';
const EXE = { diff: WIN ? 'hdiffz.exe' : 'hdiffz', patch: WIN ? 'hpatchz.exe' : 'hpatchz' };
const ENV = { diff: 'HDIFFZ_PATH', patch: 'HPATCHZ_PATH' };
const cached = { diff: null, patch: null };
const VERSION = '5.1.3'; // wersja pobierana przez install() i scripts/get-hdiffpatch.cjs
let userDir = null; // folder danych użytkownika (ustawia Electron: userData/bin) – tu trafiają pobrane narzędzia
let installing = null; // trwające pobieranie (jedno naraz)
let installError = '';

/** Ustawia folder, do którego install() zapisuje pobrane hdiffz/hpatchz (np. %APPDATA%\…\bin). */
function setUserDir(dir) {
  userDir = dir || null;
  cached.diff = cached.patch = null;
}

/** Rodzaje kompresji hdiffz (-c-…): zakres poziomów, poziom domyślny i dodatkowy argument (rozmiar słownika). */
const COMPRESSORS = {
  no: { label: 'Bez kompresji', min: 0, max: 0, def: 0, extra: '' },
  zstd: { label: 'zstd (szybko, dobry stopień)', min: 0, max: 22, def: 21, extra: '-24' },
  lzma2: { label: 'lzma2 (najmniejszy patch)', min: 0, max: 9, def: 9, extra: '-16m' },
  lzma: { label: 'lzma', min: 0, max: 9, def: 9, extra: '-16m' },
  zlib: { label: 'zlib (deflate)', min: 1, max: 9, def: 9, extra: '' },
  ldef: { label: 'ldef (libdeflate)', min: 1, max: 12, def: 12, extra: '' },
  bzip2: { label: 'bzip2', min: 1, max: 9, def: 9, extra: '' },
};
const FORMATS = {
  sd: { label: 'HDIFFSF20 (-SD) – pojedyncza skompresowana delta (zalecane)', flag: '-SD' },
  wd: { label: 'HDIFFW26 (-WD) – delta okienkowa (mało pamięci przy stosowaniu)', flag: '-WD' },
  std: { label: 'HDIFF13 – klasyczna delta (zgodna ze starszymi hpatchz)', flag: '' },
};

/** Normalizacja opcji `hdiff` z żądania UI (bezpieczne wartości domyślne). */
function normOptions(h = {}) {
  h = h || {};
  const compress = COMPRESSORS[h.compress] ? h.compress : 'zstd';
  const c = COMPRESSORS[compress];
  let level = Number.isInteger(h.level) ? h.level : c.def;
  level = Math.min(c.max, Math.max(c.min, level));
  const num = (v, d, lo, hi) => (Number.isFinite(Number(v)) && Number(v) >= lo ? Math.min(hi, Math.floor(Number(v))) : d);
  return {
    mode: h.mode === 'm' || h.mode === 's' ? h.mode : 'auto', // auto: -m do 1 GiB (najmniejszy patch), powyżej -s (strumień, mało pamięci)
    matchScore: num(h.matchScore, 6, 0, 64), // -m-<score>: binarne 0–4, tekst 4–9
    matchBlock: num(h.matchBlock, 64, 4, 1 << 20), // -s-<blok> (bajty)
    format: FORMATS[h.format] ? h.format : 'sd',
    compress,
    level,
    threads: num(h.threads, 4, 1, 64),
    verify: h.verify !== false, // hdiffz sam sprawdza patch(stary, delta) == nowy (bez -d)
  };
}

/** Argumenty hdiffz dla pary plików (oldSize+newSize decyduje o trybie `auto`). */
function buildDiffArgs(oldFile, newFile, outFile, o, sizes = {}) {
  const h = normOptions(o);
  const a = ['-f'];
  const total = (sizes.oldSize || 0) + (sizes.newSize || 0);
  const mode = h.mode === 'auto' ? (total > 1024 * 1024 * 1024 ? 's' : 'm') : h.mode;
  a.push(mode === 's' ? `-s-${h.matchBlock}` : `-m-${h.matchScore}`);
  if (FORMATS[h.format].flag) a.push(FORMATS[h.format].flag);
  const c = COMPRESSORS[h.compress];
  a.push(h.compress === 'no' ? '-c-no' : `-c-${h.compress}${c.max ? `-${h.level}` : ''}${c.extra}`);
  a.push(`-p-${h.threads}`);
  if (!h.verify) a.push('-d');
  a.push(oldFile, newFile, outFile);
  return a;
}

function candidatePaths(kind) {
  const list = [];
  if (process.env[ENV[kind]]) list.push(process.env[ENV[kind]]);
  if (process.env.HDIFFPATCH_DIR) list.push(path.join(process.env.HDIFFPATCH_DIR, EXE[kind]));
  if (process.resourcesPath) list.push(path.join(process.resourcesPath, 'bin', EXE[kind]));
  list.push(path.join(__dirname, '..', '..', 'bin', EXE[kind]));
  list.push(path.join(process.cwd(), 'bin', EXE[kind]));
  if (userDir) list.push(path.join(userDir, EXE[kind]));
  return list;
}

function execVersion(bin) {
  return new Promise((resolve) => {
    let out = '';
    let child;
    try {
      child = spawn(bin, ['-v'], { windowsHide: true });
    } catch {
      return resolve(null);
    }
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (out += d));
    child.on('error', () => resolve(null));
    child.on('close', () => {
      const v = /v(\d+\.\d+(?:\.\d+)?)/.exec(out);
      resolve(v ? v[1] : /hdiffz|hpatchz/i.test(out) ? 'nieznana' : null);
    });
  });
}

/** Zwraca { path, version } dla `kind` = 'diff' (hdiffz) albo 'patch' (hpatchz); rzuca błąd z instrukcją. */
async function findTool(kind) {
  for (const p of candidatePaths(kind)) {
    if (!fs.existsSync(p)) continue;
    const v = await execVersion(p);
    if (v) return (cached[kind] = { path: p, version: v });
  }
  const v = await execVersion(EXE[kind]);
  if (v) return (cached[kind] = { path: EXE[kind], version: v });
  return null;
}

/**
 * Zwraca { path, version } dla `kind` = 'diff' (hdiffz) albo 'patch' (hpatchz).
 * Gdy narzędzia nie ma, a znany jest folder danych użytkownika, próbuje je pobrać (raz na uruchomienie programu).
 * `auto` = false wyłącza pobieranie (używane przez sprawdzanie stanu w pasku statusu – pobieranie robi wtedy install()).
 */
async function locate(kind = 'patch', force = false, auto = true) {
  if (cached[kind] && !force) return cached[kind];
  let found = await findTool(kind);
  if (found) return found;
  if (auto && userDir && !installError) {
    try {
      await install();
    } catch {
      /* komunikat zostaje w installError – poniżej trafi do błędu */
    }
    found = await findTool(kind);
    if (found) return found;
  }
  throw new Error(
    `Nie znaleziono HDiffPatch (${EXE[kind]}).` +
      (installError ? ` Automatyczne pobranie nie powiodło się: ${installError}.` : '') +
      ` Uruchom "node scripts/get-hdiffpatch.cjs" (pobierze hdiffz.exe i hpatchz.exe do folderu bin/), kliknij „Pobierz HDiffPatch” w programie ` +
      `albo ustaw zmienną ${ENV[kind]} (lub HDIFFPATCH_DIR).`
  );
}

function platformName() {
  if (process.platform === 'win32') return process.arch === 'arm64' ? 'windows_arm64' : process.arch === 'ia32' ? 'windows32' : 'windows64';
  if (process.platform === 'darwin') return 'macos';
  return process.arch === 'arm64' ? 'linux_arm64' : process.arch === 'ia32' ? 'linux32' : 'linux64';
}

function download(url, redirects = 0) {
  return new Promise((resolve, reject) => {
    if (redirects > 8) return reject(new Error('zbyt wiele przekierowań'));
    const req = https.get(url, { headers: { 'User-Agent': 'xdelta-folder-patcher' }, timeout: 60000 }, (res) => {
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
    });
    req.on('timeout', () => req.destroy(new Error('przekroczono czas oczekiwania')));
    req.on('error', reject);
  });
}

function unzipFiles(buffer, names) {
  const yauzl = require('yauzl');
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
        if (missing.length) reject(new Error('w archiwum brakuje: ' + missing.join(', ')));
        else resolve(found);
      });
      zf.readEntry();
    });
  });
}

/**
 * Pobiera oficjalne HDiffPatch (github.com/sisong/HDiffPatch, wydanie VERSION) do `dir` (domyślnie: folder danych użytkownika /bin).
 * Zwraca stan jak info(). Wywołania równoległe współdzielą jedno pobieranie.
 */
function install(dir) {
  const target = dir || userDir || path.join(__dirname, '..', '..', 'bin');
  if (installing) return installing;
  installing = (async () => {
    try {
      const plat = platformName();
      const url = `https://github.com/sisong/HDiffPatch/releases/download/v${VERSION}/hdiffpatch_v${VERSION}_bin_${plat}.zip`;
      const zip = await download(url);
      const names = [EXE.diff, EXE.patch];
      const files = await unzipFiles(zip, names);
      fs.mkdirSync(target, { recursive: true });
      for (const n of names) {
        if (files[n].length < 100000) throw new Error(`pobrany plik ${n} jest zbyt mały`);
        const out = path.join(target, n);
        fs.writeFileSync(out + '.part', files[n], { mode: 0o755 });
        fs.renameSync(out + '.part', out);
      }
      installError = '';
      cached.diff = cached.patch = null;
      return await info(true, false);
    } catch (e) {
      installError = e && e.message ? e.message : String(e);
      throw new Error(`Nie udało się pobrać HDiffPatch: ${installError}`);
    } finally {
      installing = null;
    }
  })();
  return installing;
}

/** Ponowna próba po błędzie (czyści zapamiętany błąd pobierania). */
function resetInstallError() {
  installError = '';
}

/** Stan obu narzędzi (do paska statusu UI). */
async function info(force = false, auto = false) {
  const res = { ok: false, diff: null, patch: null, errors: [], installing: !!installing, installError };
  for (const k of ['diff', 'patch']) {
    try {
      const x = await locate(k, force, auto);
      res[k] = { path: x.path, version: x.version };
    } catch (e) {
      res.errors.push(e.message);
    }
  }
  res.ok = !!(res.diff && res.patch);
  res.version = (res.diff && res.diff.version) || (res.patch && res.patch.version) || '';
  return res;
}

function runBin(kind, args, ctx, outFile) {
  return new Promise((resolve, reject) => {
    locate(kind).then((x) => {
      if (ctx) ctx.check();
      const child = spawn(x.path, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
      if (ctx) ctx.child = child;
      let out = '';
      let err = '';
      const keep = (s, d) => (s.length < 12000 ? s + d.toString('utf8') : s);
      child.stdout.on('data', (d) => (out = keep(out, d)));
      child.stderr.on('data', (d) => (err = keep(err, d)));
      const cleanup = (e) => fs.unlink(outFile, () => reject(e));
      child.on('error', (e) => cleanup(new Error(`Nie można uruchomić ${EXE[kind]}: ${e.message}`)));
      child.on('close', (code) => {
        if (ctx) ctx.child = null;
        if (ctx && ctx.cancelled) return cleanup(new CancelError());
        if (code !== 0) {
          const lines = (err + '\n' + out).split(/\r?\n/).map((s) => s.trim()).filter((s) => /error|fail|can.?t|not|cannot|!/i.test(s));
          const msg = (lines.length ? lines : (err || out).split(/\r?\n/).filter(Boolean)).slice(-3).join(' | ') || `kod wyjścia ${code}`;
          return cleanup(new Error(`${EXE[kind].replace(/\.exe$/, '')}: ${msg}`));
        }
        resolve({ stdout: out, stderr: err });
      });
    }, reject);
  });
}

/**
 * Tworzy deltę HDiffPatch: stary plik → nowy plik → `output`.
 * @param {{oldFile:string,newFile:string,output:string,options?:object,sizes?:{oldSize:number,newSize:number},ctx?:object}} o
 */
async function encode(o) {
  const args = buildDiffArgs(o.oldFile, o.newFile, o.output, o.options, o.sizes);
  await runBin('diff', args, o.ctx, o.output);
  const st = await fs.promises.stat(o.output);
  return { bytes: st.size, args };
}

/** Stosuje deltę HDiffPatch: stary plik + delta → `output` (hpatchz sprawdza własne sumy delty, SHA-256 wyniku liczymy tu). */
async function decode(o) {
  const args = ['-f'];
  if (o.cacheMB && Number(o.cacheMB) > 0) args.push(`-s-${Math.floor(Number(o.cacheMB))}m`);
  args.push(o.oldFile, o.diffFile, o.output);
  await runBin('patch', args, o.ctx, o.output);
  const h = await C.hashFile(o.output, ['sha256'], { ctx: o.ctx });
  const st = await fs.promises.stat(o.output);
  return { sha256: h.sha256, bytes: st.size };
}

/**
 * (1.13.0) Stosuje SUROWĄ deltę .hdiff (bez patcha .xdp): `hpatchz -f stary delta wynik`. Zwraca { output, bytes, sha256 }.
 * `oldFile` – plik oryginalny (dowolny typ), `diffFile` – plik .hdiff utworzony przez hdiffz (także ten program z opcją „surowe .hdiff”).
 */
async function applyRaw(o) {
  if (!o.oldFile || !o.diffFile || !o.output) throw new Error('Wskaż plik oryginalny, plik .hdiff i miejsce zapisu wyniku.');
  const [a, b] = await Promise.all([fs.promises.stat(o.oldFile).catch(() => null), fs.promises.stat(o.diffFile).catch(() => null)]);
  if (!a || !a.isFile()) throw new Error(`Oryginał nie jest plikiem: ${o.oldFile}`);
  if (!b || !b.isFile()) throw new Error(`Plik .hdiff nie istnieje: ${o.diffFile}`);
  const same = (x, y) => path.resolve(x).toLowerCase() === path.resolve(y).toLowerCase();
  if (same(o.oldFile, o.output)) throw new Error('Wynik nie może nadpisywać oryginału – wskaż inną nazwę lub folder.');
  await fs.promises.mkdir(path.dirname(path.resolve(o.output)), { recursive: true });
  const r = await decode({ oldFile: o.oldFile, diffFile: o.diffFile, output: o.output, ctx: o.ctx, cacheMB: o.cacheMB });
  return { output: o.output, bytes: r.bytes, sha256: r.sha256 };
}

module.exports = { locate, info, install, setUserDir, resetInstallError, applyRaw, encode, decode, normOptions, buildDiffArgs, COMPRESSORS, FORMATS, VERSION };
