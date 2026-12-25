'use strict';
/**
 * Weryfikacja oryginału (od 1.10.0) – 3. rodzaj patcha: „ORYGINAŁ INNY + ZMODYFIKOWANE PLIKI” (tylko plik .xdp, bez .exe).
 *
 * Przy budowie patcha wskazano oryginał: DOWOLNY plik, wiele plików albo folder ze strukturą podfolderów (skróty, inne gry itp. –
 * nie musi mieć nic wspólnego ze zmodyfikowanymi plikami). Jego opis trafia do manifestu patcha (`manifest.lock`, format v5);
 * dla zgodności wstecznej ten sam opis może leżeć też w pliku .exe (stopka `XDPEXE03`, patrz exe.cjs):
 *
 *   {
 *     "kind": "xdp-original", "version": 1,
 *     "method": "sha256" | "size",          // jak porównywać: suma kontrolna SHA-256 albo (szybko) sam rozmiar
 *     "rootType": "folder" | "file" | "multi",  // czym był wskazany oryginał (multi = kilka plików / folderów, od 1.15.0)
 *     "require": "all" | "any" | "min",     // (1.15.0) warunek uruchomienia: wszystkie pliki / wystarczy którykolwiek / co najmniej `minMatch`
 *     "minMatch": 2,                        // tylko przy require = "min"
 *                                           // brak pola `require` = opis sprzed 1.15.0 („legacy”: folder – wszystkie wpisy, pojedynczy plik – którykolwiek wpis)
 *     "rootName": "NazwaFolderu",
 *     "createdAt": "ISO", "createdWith": "…",
 *     "files": [ { "path": "data/maps/level1.bin", "size": 123, "sha256": "…" } ]
 *   }
 *
 * Przy uruchomieniu użytkownik wskazuje „Oryginał” (folder albo plik) – normalne pole programu.
 * `verify` porównuje go z opisem. Zgodność = zezwolenie na zastosowanie patcha; niezgodność = patch nie rusza żadnego pliku.
 *
 * Zasady dopasowania (muszą być identyczne w lite/XdpLite.cs → Engine.VerifyOriginal):
 *  - oryginał = FOLDER: dla każdego wpisu szukamy plików o tej samej nazwie (bez wielkości liter), z najdłuższym wspólnym
 *    „ogonem” ścieżki; wpis jest zgodny, gdy KTÓRYKOLWIEK kandydat o najlepszym ogonie ma ten sam rozmiar (i sumę przy `sha256`).
 *    Wszystkie wpisy muszą być zgodne.
 *  - oryginał = POJEDYNCZY PLIK: zgodność z KTÓRYMKOLWIEK wpisem (ta sama nazwa albo – gdy nazwa inna – ten sam rozmiar i suma).
 *    Tak samo jak przy stosowaniu patcha na jednym pliku (1.9.0) pozostałe wpisy nie są sprawdzane.
 */
const path = require('path');
const U = require('./util.cjs');
const C = require('./checksum.cjs');

const fs = require('fs');
const KIND = 'xdp-original';
const METHODS = ['sha256', 'size'];
const METHOD_LABEL = { sha256: 'suma kontrolna SHA-256', size: 'rozmiar plików (szybko)' };
const REQUIRES = ['all', 'any', 'min'];

/** (1.15.0) Ile plików z opisu musi się zgadzać: all/legacy = wszystkie, any = 1, min = minMatch (1…liczba plików). */
function requiredCount(lock) {
  const n = Math.max(1, (lock.files || []).length);
  if (lock.require === 'any') return 1;
  if (lock.require === 'min') return Math.max(1, Math.min(n, Number(lock.minMatch) || 1));
  return n;
}

/** (1.15.0) Warunek uruchomienia patcha po polsku (jak Engine.RequireText w Lite). */
function requireText(lock) {
  const n = (lock.files || []).length;
  if (n <= 1) return '1 plik';
  if (lock.require === 'any') return `wystarczy którykolwiek z ${n} plików`;
  if (lock.require === 'min') return `co najmniej ${requiredCount(lock)} z ${n} plików`;
  return `wszystkie pliki (${n})`;
}

/** Tworzy opis oryginału z listy `{ path, size, sha256 }`. */
function build({ files, method, rootType, rootName, createdWith, require: req, minMatch }) {
  const m = METHODS.includes(method) ? method : 'sha256';
  const list = (files || [])
    .map((f) => ({ path: String(f.path).replace(/\\/g, '/'), size: Number(f.size) || 0, ...(f.sha256 ? { sha256: String(f.sha256).toLowerCase() } : {}) }))
    .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  if (!list.length) throw new Error('Brak plików oryginału do zapisania w pliku wykonawczym.');
  if (m === 'sha256' && list.some((f) => !f.sha256)) throw new Error('Brak sumy SHA-256 dla części plików oryginału.');
  return {
    kind: KIND,
    version: 1,
    method: m,
    rootType: rootType === 'file' ? 'file' : rootType === 'multi' ? 'multi' : 'folder',
    rootName: rootName || '',
    ...(REQUIRES.includes(req) ? { require: req } : {}),
    ...(req === 'min' ? { minMatch: Math.max(1, Number(minMatch) || 1) } : {}),
    createdAt: new Date().toISOString(),
    createdWith: createdWith || 'XDelta Folder Patcher',
    files: list,
  };
}

/** Sprawdza i normalizuje opis wczytany z pliku .exe. */
function normalize(lock) {
  if (!lock || lock.kind !== KIND) throw new Error('Opis oryginału w pliku .exe jest nieprawidłowy (brak znacznika „xdp-original”).');
  if (!Array.isArray(lock.files) || !lock.files.length) throw new Error('Opis oryginału w pliku .exe jest pusty.');
  return {
    ...lock,
    method: METHODS.includes(lock.method) ? lock.method : 'sha256',
    rootType: lock.rootType === 'file' ? 'file' : lock.rootType === 'multi' ? 'multi' : 'folder',
    require: REQUIRES.includes(lock.require) ? lock.require : 'legacy',
    minMatch: Math.max(1, Number(lock.minMatch) || 1),
    files: lock.files.map((f) => ({ path: String(f.path || '').replace(/\\/g, '/'), size: Number(f.size) || 0, sha256: f.sha256 ? String(f.sha256).toLowerCase() : '' })),
  };
}

/** Krótki opis do interfejsu (bez listy plików). */
function describe(lock) {
  if (!lock) return null;
  let total = 0;
  for (const f of lock.files) total += f.size;
  return {
    method: lock.method,
    methodLabel: METHOD_LABEL[lock.method],
    rootType: lock.rootType,
    rootName: lock.rootName || '',
    require: REQUIRES.includes(lock.require) ? lock.require : 'legacy',
    requireText: requireText({ ...lock, require: REQUIRES.includes(lock.require) ? lock.require : 'all' }),
    fileCount: lock.files.length,
    totalSize: total,
  };
}

/**
 * (1.10.0) Buduje opis z DOWOLNEGO oryginału (folder ze strukturą albo pojedynczy plik): skanuje pliki, zapisuje rozmiary
 * i – przy `method:'sha256'` – sumy SHA-256. `exclude` = ścieżki bezwzględne do pominięcia (np. tworzony właśnie patch).
 */
async function scan({ originalPath, originalPaths, method, ignore, exclude, ctx, createdWith, require: req, minMatch }) {
  // (1.15.0) oryginałem może być kilka plików i/lub folderów (`originalPaths`); `originalPath` = jedna ścieżka (jak dotąd)
  const paths = (Array.isArray(originalPaths) && originalPaths.length ? originalPaths : [originalPath]).filter(Boolean);
  if (!paths.length) throw new Error('Wskaż oryginał (dowolny plik, kilka plików albo folder).');
  const m = METHODS.includes(method) ? method : 'sha256';
  const skip = new Set((exclude || []).map((x) => path.resolve(x).toLowerCase()));
  const files = [];
  const seen = new Set();
  const kinds = [];
  for (const originalPathX of paths) {
    const st = await fs.promises.stat(originalPathX).catch(() => null);
    if (!st) throw new Error(`Nie istnieje: oryginał (${originalPathX})`);
    let part;
    if (st.isFile()) {
      kinds.push('file');
      part = [{ rel: path.basename(originalPathX), abs: originalPathX, size: st.size }];
    } else if (st.isDirectory()) {
      kinds.push('folder');
      if (ctx) ctx.progress({ stage: 'scan', label: 'Skanowanie oryginału…', overall: 0 }, true);
      part = (await U.walk(originalPathX, { ignore: ignore || (() => false), ctx })).filter((f) => !skip.has(path.resolve(f.abs).toLowerCase()));
    } else throw new Error(`Nieobsługiwany typ ścieżki: oryginał (${originalPathX})`);
    for (const f of part) {
      const key = path.resolve(f.abs).toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      files.push(f);
    }
  }
  if (!files.length) throw new Error('Wskazany oryginał nie zawiera żadnych plików – nie ma czego porównywać.');
  const rootType = paths.length > 1 ? 'multi' : kinds[0];
  let total = 0;
  for (const f of files) total += f.size;
  let done = 0;
  const list = [];
  for (let i = 0; i < files.length; i++) {
    if (ctx) ctx.check();
    const f = files[i];
    const entry = { path: f.rel, size: f.size };
    if (m === 'sha256') {
      entry.sha256 = (
        await C.hashFile(f.abs, ['sha256'], {
          ctx,
          onBytes: (n) => {
            done += n;
            if (ctx) ctx.progress({ stage: 'hash', label: 'Sumy kontrolne oryginału', file: f.rel, fileIndex: i, fileCount: files.length, overall: total ? Math.min(1, done / total) : 1 });
          },
        })
      ).sha256;
    }
    list.push(entry);
  }
  const rootName = paths.length > 1 ? `${paths.length} elementów` : kinds[0] === 'file' ? path.basename(paths[0]) : path.basename(path.resolve(paths[0]));
  return build({ files: list, method: m, rootType, rootName, createdWith, require: REQUIRES.includes(req) ? req : 'all', minMatch });
}

const lowerParts = (rel) => rel.split('/').map((s) => s.toLowerCase());

function tail(a, b) {
  let n = 0;
  while (n < a.length && n < b.length && a[a.length - 1 - n] === b[b.length - 1 - n]) n++;
  return n;
}

/**
 * Porównuje oryginał z opisem.
 * @param lock  opis z pliku .exe
 * @param root  { dir, file } – wynik `apply.resolveRoot` (file = null dla folderu)
 * @returns { ok, method, total, checked, verified, problems[], rootIsFile, message }
 */
async function verify(lock, root, { ctx, ignore } = {}) {
  const method = lock.method;
  const useHash = method === 'sha256';
  const rootIsFile = !!root.file;
  const log = (lvl, msg) => ctx && ctx.log(lvl, msg);
  let files;
  if (rootIsFile) {
    const st = await require('fs').promises.stat(root.file);
    files = [{ rel: path.basename(root.file), abs: root.file, size: st.size }];
  } else {
    if (ctx) ctx.progress({ stage: 'scan', label: 'Sprawdzanie oryginału – skanowanie…', overall: 0 }, true);
    files = await U.walk(root.dir, { ignore: ignore || (() => false), ctx });
  }
  for (const f of files) f.lparts = lowerParts(f.rel);
  const byName = new Map();
  for (const f of files) {
    const k = f.lparts[f.lparts.length - 1];
    if (!byName.has(k)) byName.set(k, []);
    byName.get(k).push(f);
  }
  const cache = new Map();
  const total = lock.files.length;
  let seen = 0;
  const sha = async (f) => {
    if (cache.has(f.abs)) return cache.get(f.abs);
    const h = (await C.hashFile(f.abs, ['sha256'], { ctx })).sha256;
    cache.set(f.abs, h);
    return h;
  };
  const same = async (f, e) => {
    if (f.size !== e.size) return false;
    if (!useHash) return true;
    return (await sha(f)) === e.sha256;
  };
  const report = (label, rel) =>
    ctx && ctx.progress({ stage: 'verify', label, file: rel, fileIndex: seen, fileCount: total, overall: total ? seen / total : 1 });
  const problems = [];
  let verified = 0;
  let checked = 0;

  if (rootIsFile) {
    const f = files[0];
    const fl = f.lparts[f.lparts.length - 1];
    let hit = null;
    // 1) wpis o tej samej nazwie; 2) przemianowany plik – po rozmiarze i sumie
    const named = lock.files.filter((e) => lowerParts(e.path).pop() === fl);
    for (const e of named) if (!hit && (await same(f, e))) hit = e;
    if (!hit && !named.length) for (const e of lock.files) if (!hit && e.size === f.size && (await same(f, e))) hit = e;
    checked = 1;
    if (hit) verified = 1;
    else {
      const e0 = named[0] || null;
      problems.push({
        path: f.rel,
        reason: e0 ? (e0.size !== f.size ? 'size' : 'hash') : 'unknown',
        expectedSize: e0 ? e0.size : undefined,
        foundSize: f.size,
        detail: e0 ? 'ten plik nie jest tym, który wskazano przy budowie patcha' : 'plik nie występuje na liście oryginału tego patcha',
      });
    }
  } else {
    for (const e of lock.files) {
      if (ctx) ctx.check();
      seen++;
      report(useHash ? 'Sprawdzanie sum kontrolnych oryginału' : 'Sprawdzanie rozmiarów oryginału', e.path);
      checked++;
      const el = lowerParts(e.path);
      const cands = byName.get(el[el.length - 1]) || [];
      if (!cands.length) {
        problems.push({ path: e.path, reason: 'missing', expectedSize: e.size, detail: 'brak pliku w wskazanym oryginale' });
        continue;
      }
      let best = 0;
      for (const c of cands) best = Math.max(best, tail(el, c.lparts));
      const tier = cands.filter((c) => tail(el, c.lparts) === best);
      let ok = false;
      for (const c of tier) {
        if (await same(c, e)) {
          ok = true;
          break;
        }
      }
      if (ok) verified++;
      else {
        const c0 = tier[0];
        const sizeBad = !tier.some((c) => c.size === e.size);
        problems.push({
          path: e.path,
          reason: sizeBad ? 'size' : 'hash',
          expectedSize: e.size,
          foundSize: c0.size,
          detail: sizeBad ? `inny rozmiar (jest ${c0.size} B, powinno być ${e.size} B)` : 'inna zawartość (suma SHA-256 się nie zgadza)',
        });
      }
    }
  }
  // (1.15.0) opis z polem `require` (all / any / min) ma własny warunek; opis sprzed 1.15.0 („legacy”) zachowuje dawne zasady
  const legacy = !REQUIRES.includes(lock.require);
  const needed = requiredCount(lock);
  const ok = legacy ? problems.length === 0 : verified >= needed;
  let message;
  if (ok) {
    message = legacy
      ? rootIsFile
        ? `Oryginał zgodny – wskazany plik jest jednym z plików, do których zbudowano patch (${METHOD_LABEL[method]}).`
        : `Oryginał zgodny – sprawdzono ${verified} z ${total} plików (${METHOD_LABEL[method]}).`
      : `Oryginał zgodny – dopasowano ${verified} z ${total} plików (warunek: ${requireText(lock)}; ${METHOD_LABEL[method]}).`;
  } else {
    const first = problems
      .slice(0, 5)
      .map((p) => `• ${p.path} – ${p.detail}`)
      .join('\n');
    const head = legacy
      ? `Wskazany oryginał nie jest zgodny z tym, do którego zbudowano patch (${METHOD_LABEL[method]}): ${problems.length} z ${checked} sprawdzanych ${rootIsFile ? 'plików' : 'wpisów'} nie pasuje.`
      : `Wskazany oryginał nie spełnia warunku patcha (${requireText(lock)}, ${METHOD_LABEL[method]}): dopasowano ${verified} z ${total} plików.` +
        (rootIsFile && needed > 1 ? ' Wskazano pojedynczy plik – wskaż folder, w którym leży więcej plików oryginału.' : '');
    message = `${head}\n${first}` + (problems.length > 5 ? `\n… i ${problems.length - 5} kolejnych.` : '');
  }
  log(ok ? 'success' : 'error', message.split('\n')[0]);
  return { ok, method, methodLabel: METHOD_LABEL[method], total, checked, verified, problems: problems.slice(0, 200), problemCount: problems.length, rootIsFile, message };
}

module.exports = { KIND, METHODS, METHOD_LABEL, REQUIRES, build, scan, normalize, describe, verify, requiredCount, requireText };
