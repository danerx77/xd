'use strict';
/**
 * (1.14.0) „Czysty” HDiffPatch – pliki .hdiff BEZ kontenera .xdp.
 *
 * HDiffPatch ma własny format delt (.hdiff). Ten moduł pozwala używać go samodzielnie, w trzech układach (opcja budowy `rawLayout`):
 *   • para plików  →  <nazwa>.hdiff                    (hdiffz stary nowy delta.hdiff)
 *   • foldery, `files` →  <nazwa>-hdiff/<ścieżka>.hdiff   (po jednej delcie na zmieniony / nowy plik; oryginały dopasowywane po strukturze)
 *   • foldery, `dir`   →  <nazwa>.hdiff                    (JEDEN plik HDIFF19 – natywna różnica folderów: hdiffz stary_folder nowy_folder delta.hdiff)
 * oraz stosowanie ich bez .xdp: `applyFolder()` (folder delt + oryginał → wynik), a pojedynczy plik / delta folderów – `hdiffpatch.applyRaw()`.
 *
 * Budowa idzie przez `build.run` (opcja `output`: 'xdp' | 'both' | 'hdiff'); tu jest tylko część „hdiff”. Nic w formacie .xdp się nie zmienia.
 */
const fsp = require('fs').promises;
const path = require('path');
const H = require('./hdiffpatch.cjs');
const L = require('./lock.cjs');
const flavor = require('./flavor.cjs');
const U = require('./util.cjs');
const C = require('./checksum.cjs');
const { matchAll } = require('./match.cjs');

const EXT_RE = /\.hdiff$/i;

/** Ścieżka bazowa wyniku: bez końcówki .xdp / .hdiff. */
const rawBase = (outFile) => String(outFile).replace(/\.(xdp|hdiff)$/i, '');

/** Lista ignorowanych (po jednym wzorcu w linii, jak w programie) → lista dla `hdiffz -g#a#b`. `#` w nazwie zapisuje się `#:`. */
function ignoreToG(text) {
  const out = [];
  for (let line of String(text || '').split(/\r?\n/)) {
    line = line.trim();
    if (!line || line.startsWith('#')) continue;
    line = line.replace(/^\.?\//, '').replace(/\*\*/g, '*');
    if (!line) continue;
    out.push(line.replace(/#/g, '#:'));
  }
  return out;
}

const inside = (child, parent) => {
  const c = path.resolve(child).toLowerCase();
  const p = path.resolve(parent).toLowerCase();
  return c === p || c.startsWith(p + path.sep);
};

/** Natywna różnica folderów: jeden plik .hdiff (HDIFF19). Zwraca { file, size, newFiles, oldFiles }. */
async function buildDir({ modifiedDir, originalDir, outFile, opt, ctx }) {
  const out = `${rawBase(outFile)}.hdiff`;
  if (path.resolve(modifiedDir).toLowerCase() === path.resolve(originalDir).toLowerCase()) throw new Error('Zmodyfikowany i oryginalny folder to ta sama ścieżka.');
  for (const d of [modifiedDir, originalDir]) {
    if (inside(out, d)) throw new Error(`Plik wynikowy (${out}) leży wewnątrz folderu „${d}” – hdiffz dołączyłby go do różnicy. Wskaż folder wyjściowy poza folderami wejściowymi.`);
  }
  const ignore = U.compileIgnore(opt.ignore);
  ctx.progress({ stage: 'scan', label: 'Skanowanie folderów…', overall: 0 }, true);
  const mods = await U.walk(modifiedDir, { ignore, ctx });
  const origs = await U.walk(originalDir, { ignore, ctx });
  if (!mods.length) throw new Error('Folder ze zmodyfikowanymi plikami jest pusty.');
  const sum = (l) => l.reduce((n, f) => n + f.size, 0);
  await U.ensureDir(path.dirname(out));
  ctx.log('info', `HDiffPatch – natywna różnica folderów: ${origs.length} → ${mods.length} plików (${out})`);
  ctx.progress({ stage: 'build', label: 'Tworzenie delty folderów (HDiffPatch, jeden plik .hdiff)…', overall: 0.1 }, true);
  const r = await H.encodeDir({
    oldPath: originalDir,
    newPath: modifiedDir,
    output: out,
    options: opt.hdiff,
    sizes: { oldSize: sum(origs), newSize: sum(mods) },
    ignore: ignoreToG(opt.ignore),
    ctx,
  });
  ctx.log('success', `Delta folderów zapisana: ${out} (${r.bytes} B)`);
  return { file: out, size: r.bytes, newFiles: mods.length, oldFiles: origs.length };
}

/** Zapisuje <plik>.sha256 z sumami wskazanych plików (format sha256sum). */
async function writeSums(listFile, entries, ctx) {
  const rows = [];
  for (const e of entries) rows.push({ rel: e.rel, hashes: await C.hashFile(e.abs, ['sha256'], { ctx }) });
  await fsp.writeFile(listFile, C.formatList(rows, 'sha256', 'gnu'), 'utf8');
}

/**
 * Budowa „tylko .hdiff” (bez .xdp). `analyze` = funkcja analizy z build.cjs (podawana, by uniknąć zależności kołowej).
 * Zwraca wynik zgodny z BuildResult (outFile = plik albo folder z deltami; rawOnly = true).
 */
async function build({ req, ctx, opt, analyze }) {
  const started = Date.now();
  const { modifiedDir, originalDir, outFile } = req;
  if (opt.engine !== 'hdiffpatch') throw new Error('Wynik „tylko .hdiff” wymaga silnika HDiffPatch – wybierz silnik HDiffPatch albo format „.xdp”.');
  // (1.15.0) rodzaje „tylko zmodyfikowane pliki” i „oryginał inny” też mogą dać same .hdiff: pliki to skompresowane kopie (hdiffz "" nowy),
  // a w „oryginał inny” klucz oryginału (opis jak manifest.lock) leży obok w pliku .lock.json
  const fullCopies = !!(opt.standalone || opt.makeLocked);
  if (!fullCopies && !originalDir) throw new Error('Wskaż oryginał (folder albo plik) – delta .hdiff jest liczona względem niego.');
  const hz = await H.locate('diff');
  ctx.log('info', `HDiffPatch hdiffz ${hz.version} (${hz.path}) – wynik: tylko .hdiff (bez patcha .xdp)`);
  const base = rawBase(outFile);

  const st0 = await Promise.all([modifiedDir, originalDir].map((p) => (p ? fsp.stat(p).catch(() => null) : null)));
  const bothDirs = !!(st0[0] && st0[1] && st0[0].isDirectory() && st0[1].isDirectory());

  if (opt.rawLayout === 'dir' && bothDirs) {
    const r = await buildDir({ modifiedDir, originalDir, outFile, opt, ctx });
    let checksumFile;
    if (opt.writeChecksumFile) {
      checksumFile = `${r.file}.sha256`;
      await writeSums(checksumFile, [{ rel: path.basename(r.file), abs: r.file }], ctx);
    }
    ctx.progress({ stage: 'done', label: 'Gotowe', overall: 1 }, true);
    return {
      ok: true,
      outFile: r.file,
      patchSize: r.size,
      rawOnly: true,
      rawHdiff: r.file,
      rawLayout: 'dir',
      pair: false,
      engine: 'hdiffpatch',
      counts: { delta: r.newFiles, added: 0, identical: 0, identicalIncluded: 0 },
      ...(checksumFile ? { checksumFile } : {}),
      files: [],
      durationMs: Date.now() - started,
    };
  }

  // para plików albo osobna delta dla każdego pliku (dopasowanie po strukturze folderów)
  const a = await analyze({ modifiedDir, originalDir, options: req.options, ctx, detectIdentical: true });
  const rows = a.rows.filter((r) => !(req.excluded || []).includes(r.rel));
  if (!rows.length) throw new Error('Brak plików do przetworzenia.');
  const single = !!a.pair || (fullCopies && !!st0[0] && st0[0].isFile());
  const destOf = (r) => (single ? `${base}.hdiff` : path.join(`${base}-hdiff`, ...String(r.rel).split('/')) + '.hdiff');
  for (const r of rows) if (String(r.rel).split('/').includes('..')) throw new Error(`Niebezpieczna ścieżka: ${r.rel}`);
  if (!single) {
    for (const d of [modifiedDir, originalDir].filter(Boolean)) {
      if (inside(`${base}-hdiff`, d)) throw new Error(`Folder z deltami (${base}-hdiff) leży wewnątrz „${d}”. Wskaż folder wyjściowy poza folderami wejściowymi.`);
    }
  }
  await U.ensureDir(path.dirname(destOf(rows[0])));
  const report = [];
  const written = [];
  const failures = [];
  const counts = { delta: 0, added: 0, identical: 0, identicalIncluded: 0 };
  for (let i = 0; i < rows.length; i++) {
    ctx.check();
    const r = rows[i];
    const base0 = { rel: r.rel, storePath: r.storePath, origRel: r.origRel };
    ctx.progress({ stage: 'build', label: 'Tworzenie delty .hdiff (HDiffPatch)', file: r.rel, fileIndex: i, fileCount: rows.length, fileFrac: 0, overall: (i / rows.length) * 0.97 });
    try {
      if (r.identical) {
        counts.identical++;
        report.push({ ...base0, status: 'identical', included: false, targetSize: r.size, patchSize: 0 });
        ctx.log('info', `= bez zmian (pominięto): ${r.rel}`);
        continue;
      }
      const dest = destOf(r);
      await U.ensureDir(path.dirname(dest));
      const isNew = r.status === 'new' || !r.origAbs || r.origSize === 0;
      const newSrc = await U.prepareSource(r.abs, ctx);
      const oldSrc = isNew ? { path: '', cleanup: async () => {} } : await U.prepareSource(r.origAbs, ctx);
      try {
        // nowy plik: delta względem „pustego” oryginału = skompresowana kopia (VCDIFF/bsdiff tego nie umieją → format -SD)
        const hopt = isNew && (opt.hdiff.format === 'vcd' || opt.hdiff.format === 'bsd') ? { ...opt.hdiff, format: 'sd' } : opt.hdiff;
        await H.encode({ oldFile: oldSrc.path, newFile: newSrc.path, output: dest, options: hopt, sizes: { oldSize: r.origSize || 0, newSize: r.size }, ctx });
      } finally {
        await newSrc.cleanup();
        await oldSrc.cleanup();
      }
      const st = await fsp.stat(dest);
      written.push({ rel: single ? path.basename(dest) : `${path.basename(base)}-hdiff/${r.rel}.hdiff`, abs: dest });
      if (isNew) counts.added++;
      else counts.delta++;
      report.push({ ...base0, status: isNew ? 'added' : 'delta', targetSize: r.size, patchSize: st.size });
      const pct = r.size ? Math.round((st.size / r.size) * 1000) / 10 : 0;
      ctx.log('info', `${isNew ? '+ nowy plik' : 'Δ'} ${r.storePath}  → ${dest} (${st.size} B, ${pct}% rozmiaru pliku)`);
    } catch (e) {
      if (e.cancelled) throw e;
      failures.push(r.rel);
      report.push({ ...base0, status: 'error', error: e.message });
      ctx.log('error', `Błąd przy "${r.rel}": ${e.message}`);
    }
  }
  if (failures.length) throw new Error(`Nie udało się przetworzyć ${failures.length} plik(ów). Szczegóły w logu.`);
  if (!written.length) {
    return {
      ok: false,
      message: 'Wszystkie pliki są identyczne z oryginałem – nie ma czego zapisać w plikach .hdiff.',
      files: report,
      durationMs: Date.now() - started,
    };
  }
  let total = 0;
  for (const w of written) total += (await fsp.stat(w.abs)).size;
  let checksumFile;
  if (opt.writeChecksumFile) {
    try {
      checksumFile = single ? `${destOf(rows[0])}.sha256` : `${base}-hdiff.sha256`;
      await writeSums(checksumFile, written, ctx);
      ctx.log('info', `Plik z sumami: ${checksumFile}`);
    } catch (e) {
      if (e.cancelled) throw e;
      checksumFile = undefined;
      ctx.log('warn', `Nie obliczono sum plików .hdiff: ${e.message}`);
    }
  }
  const main = single ? destOf(rows[0]) : `${base}-hdiff`;
  let lockInfo;
  let rawKey;
  if (opt.makeLocked) {
    const lockPaths = opt.lockPaths && opt.lockPaths.length ? opt.lockPaths : originalDir ? [originalDir] : [];
    if (!lockPaths.length) throw new Error('Wskaż oryginał (dowolny plik, kilka plików albo folder) – klucz uruchomienia delt .hdiff.');
    ctx.log('info', `Oryginał-klucz: ${lockPaths.join(' | ')} (porównanie: ${L.METHOD_LABEL[opt.lockMethod]})`);
    lockInfo = await L.scan({
      originalPaths: lockPaths,
      require: opt.lockRequire,
      minMatch: opt.lockMin,
      method: opt.lockMethod,
      ignore: U.compileIgnore(opt.ignore),
      exclude: written.map((w) => w.abs),
      ctx,
      createdWith: `${flavor.current().appName} ${req.appVersion || ''}`.trim(),
    });
    rawKey = await writeLockSidecar(main, lockInfo);
    ctx.log('info', `Klucz oryginału (${L.requireText(lockInfo)}): ${rawKey}`);
  }
  ctx.progress({ stage: 'done', label: 'Gotowe', overall: 1 }, true);
  ctx.log('success', `Zapisano ${written.length} plik(ów) .hdiff w: ${main} (${total} B)`);
  return {
    ok: true,
    outFile: main,
    patchSize: total,
    rawOnly: true,
    rawHdiff: main,
    rawLayout: single ? 'pair' : 'files',
    pair: single,
    engine: 'hdiffpatch',
    counts,
    ...(lockInfo ? { locked: true, original: L.describe(lockInfo), rawKey } : {}),
    ...(checksumFile ? { checksumFile } : {}),
    files: report,
    durationMs: Date.now() - started,
  };
}

/**
 * Opis wskazanego elementu „delty”: plik .hdiff (hpatchz -info) albo FOLDER z plikami .hdiff (ile ich jest, ile zajmują).
 * Zwraca { kind: 'file'|'folder', ... } – do podglądu w zakładce „Zastosuj”.
 */
async function inspectAny(p) {
  const st = await fsp.stat(p).catch(() => null);
  if (!st) throw new Error(`Nie istnieje: ${p}`);
  if (st.isFile()) {
    const m = await H.inspect(p);
    return { kind: 'file', ...m };
  }
  const list = (await U.walk(p, {})).filter((f) => EXT_RE.test(f.rel));
  if (!list.length) throw new Error('W tym folderze nie ma plików .hdiff.');
  return { kind: 'folder', file: p, count: list.length, size: list.reduce((n, f) => n + f.size, 0), files: list.slice(0, 200).map((f) => ({ rel: f.rel, size: f.size })) };
}

/**
 * Stosuje FOLDER z deltami (<nazwa>-hdiff/<ścieżka>.hdiff z budowy w układzie „files”) względem oryginału (folder albo pojedynczy plik):
 * oryginały są dopasowywane po strukturze folderów (jak przy .xdp), wynik trafia do `output/<ścieżka>`. Nic nie nadpisuje oryginałów.
 * Zwraca { output, isDir, files, bytes, applied, added, skipped, failed, items[] }.
 */
async function applyFolder({ deltaDir, originalDir, output, ctx }) {
  if (!deltaDir || !output) throw new Error('Wskaż folder z plikami .hdiff i miejsce zapisu wyniku.');
  const deltas = (await U.walk(deltaDir, { ctx })).filter((f) => EXT_RE.test(f.rel));
  if (!deltas.length) throw new Error('W wskazanym folderze nie ma plików .hdiff.');
  const ost = originalDir ? await fsp.stat(originalDir).catch(() => null) : null;
  if (originalDir && !ost) throw new Error(`Oryginał nie istnieje: ${originalDir}`);
  if (originalDir && path.resolve(originalDir).toLowerCase() === path.resolve(output).toLowerCase()) throw new Error('Wynik nie może nadpisywać oryginału – wskaż inny folder wyjściowy.');
  if (inside(output, deltaDir) || inside(deltaDir, output)) throw new Error('Folder wyjściowy nie może leżeć w folderze z deltami (ani odwrotnie).');
  const items = deltas.map((d) => ({ rel: d.rel.replace(EXT_RE, ''), abs: d.abs, size: d.size }));
  let origs = [];
  if (ost && ost.isDirectory()) origs = await U.walk(originalDir, { ctx });
  else if (ost && ost.isFile()) origs = [{ rel: path.basename(originalDir), abs: originalDir, size: ost.size }];
  // (1.15.0) delty z kluczem oryginału (3. rodzaj patcha jako same .hdiff): oryginał jest tylko kluczem – sprawdzamy go i stosujemy delty bez oryginału
  const key = await readLockSidecar(deltaDir);
  if (key) {
    if (!ost) throw new Error('Te pliki .hdiff mają klucz oryginału – wskaż oryginał (plik, kilka plików albo folder), do którego zbudowano patch.');
    const v = await L.verify(key, ost.isFile() ? { dir: path.dirname(originalDir), file: originalDir } : { dir: originalDir, file: null }, { ctx });
    if (!v.ok) throw new Error(v.message);
    origs = [];
  }
  ctx.log('info', `Plików .hdiff: ${items.length}, plików oryginału: ${origs.length}`);

  const { results } = matchAll(items, origs, { allowSuffix: true });
  const out = [];
  const stats = { applied: 0, added: 0, skipped: 0, failed: 0 };
  let bytes = 0;
  for (let i = 0; i < results.length; i++) {
    ctx.check();
    const r = results[i];
    const it = r.item;
    ctx.progress({ stage: 'apply', label: 'Stosowanie plików .hdiff (hpatchz)', file: it.rel, fileIndex: i, fileCount: results.length, fileFrac: 0, overall: i / results.length });
    let meta;
    try {
      meta = await H.inspect(it.abs);
      if (meta.isDir) throw new Error('to delta całych folderów (HDIFF19) – zastosuj ją jako pojedynczy plik .hdiff');
    } catch (e) {
      stats.failed++;
      out.push({ rel: it.rel, status: 'error', error: e.message });
      ctx.log('error', `${it.rel}: ${e.message}`);
      continue;
    }
    let oldFile = '';
    if (meta.oldSize !== 0) {
      let pick = r.file;
      if (r.status === 'ambiguous' || !pick) {
        // wiele pasujących oryginałów: wybierz ten o rozmiarze zapisanym w delcie (jeśli jest jednoznaczny)
        const pool = r.file ? origs.filter((o) => (r.candidates || []).includes(o.rel) || o === r.file) : [];
        const same = pool.filter((o) => o.size === meta.oldSize);
        pick = same.length === 1 ? same[0] : null;
      }
      if (!pick) {
        stats.skipped++;
        out.push({ rel: it.rel, status: 'missing', error: 'brak pasującego oryginału' });
        ctx.log('warn', `Pominięto (brak oryginału): ${it.rel}`);
        continue;
      }
      if (meta.oldSize !== undefined && pick.size !== meta.oldSize) {
        stats.skipped++;
        out.push({ rel: it.rel, status: 'wrong-version', error: `oryginał ma ${pick.size} B, delta oczekuje ${meta.oldSize} B (zła wersja pliku?)` });
        ctx.log('warn', `Pominięto (zła wersja oryginału): ${it.rel} – ${pick.size} B zamiast ${meta.oldSize} B`);
        continue;
      }
      oldFile = pick.abs;
    }
    const dest = U.safeJoin(output, it.rel);
    try {
      await U.ensureDir(path.dirname(dest));
      await H.applyRaw({ oldFile, diffFile: it.abs, output: dest, ctx });
      const st = await fsp.stat(dest);
      bytes += st.size;
      if (oldFile) stats.applied++;
      else stats.added++;
      out.push({ rel: it.rel, status: oldFile ? 'patched' : 'added', size: st.size });
      ctx.log('info', `${oldFile ? 'Δ' : '+'} ${it.rel} (${st.size} B)`);
    } catch (e) {
      if (e.cancelled) throw e;
      stats.failed++;
      out.push({ rel: it.rel, status: 'error', error: e.message });
      ctx.log('error', `${it.rel}: ${e.message}`);
    }
  }
  ctx.progress({ stage: 'done', label: 'Gotowe', overall: 1 }, true);
  const msg = `Folder .hdiff: zastosowano ${stats.applied}, nowych ${stats.added}, pominięto ${stats.skipped}, błędów ${stats.failed}`;
  ctx.log(stats.failed ? 'warn' : 'success', msg);
  return { output, isDir: true, kind: 'folder plików .hdiff', files: stats.applied + stats.added, bytes, ...stats, items: out };
}

// ───────── (1.15.0) klucz oryginału przy samych plikach .hdiff (3. rodzaj patcha: „oryginał inny + zmodyfikowane pliki”) ─────────
// Plik .hdiff nie ma manifestu, więc opis oryginału (jak `manifest.lock`: kind „xdp-original”, require all/any/min) leży obok:
//   <plik>.hdiff  →  <plik>.hdiff.lock.json      folder z deltami  →  <folder>/_original.lock.json
// Program sprawdza go przed zastosowaniem delt (sam hpatchz go nie widzi). Delty z kluczem to pełne kopie (delta względem pustego pliku).
const LOCK_FILE = '_original.lock.json';

async function lockSidecarPath(rawPath) {
  const st = await fsp.stat(rawPath).catch(() => null);
  return st && st.isDirectory() ? path.join(rawPath, LOCK_FILE) : `${rawPath}.lock.json`;
}

async function writeLockSidecar(rawPath, lock) {
  const f = await lockSidecarPath(rawPath);
  await U.ensureDir(path.dirname(f));
  await fsp.writeFile(f, JSON.stringify(lock), 'utf8');
  return f;
}

/** Klucz oryginału obok delty / folderu z deltami albo null (brak klucza). */
async function readLockSidecar(rawPath) {
  const f = await lockSidecarPath(rawPath);
  let txt;
  try {
    txt = await fsp.readFile(f, 'utf8');
  } catch {
    return null;
  }
  try {
    return L.normalize(JSON.parse(txt));
  } catch (e) {
    throw new Error(`Klucz oryginału przy plikach .hdiff jest uszkodzony (${f}): ${e.message}`);
  }
}

/** Sprawdza oryginał względem klucza (jeśli delta go ma). Zwraca klucz albo null; przy niezgodności rzuca błąd z czytelnym opisem. */
async function checkKey({ deltaPath, originalPath, ctx }) {
  const key = await readLockSidecar(deltaPath);
  if (!key) return null;
  if (!originalPath) throw new Error('Ta delta .hdiff ma klucz oryginału – wskaż oryginał (plik, kilka plików albo folder), do którego zbudowano patch.');
  const st = await fsp.stat(originalPath).catch(() => null);
  if (!st) throw new Error(`Oryginał nie istnieje: ${originalPath}`);
  const v = await L.verify(key, st.isFile() ? { dir: path.dirname(originalPath), file: originalPath } : { dir: originalPath, file: null }, { ctx });
  if (!v.ok) throw new Error(v.message);
  return key;
}

module.exports = { build, buildDir, applyFolder, inspectAny, ignoreToG, rawBase, lockSidecarPath, writeLockSidecar, readLockSidecar, checkKey };

