'use strict';
/**
 * Stosowanie patcha: plik .xdp + folder główny (oryginał) -> pliki zmodyfikowane
 * z zachowaniem struktury folderów (w nowym folderze albo w miejscu z kopią zapasową).
 */
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');
const { Transform } = require('stream');
const { pipeline } = require('stream/promises');
const xdelta = require('./xdelta.cjs');
const patchfile = require('./patchfile.cjs');
const { matchAll, mapPath } = require('./match.cjs');
const { DEFAULT_IGNORE } = require('./build.cjs');
const U = require('./util.cjs');

/** Nazwa folderu głównego z manifestu (jeden bezpieczny segment) albo ''. */
function safeRootFolder(name) {
  const n = String(name || '').trim();
  if (!n || n === '.' || n === '..' || /[\\/:*?"<>|]/.test(n)) return '';
  return n;
}

/** Ścieżka z folderu zmodyfikowanego (`outPath`, format v3) – znormalizowana albo ''. */
function layoutOf(e) {
  const raw = String((e && e.outPath) || '');
  const parts = raw.split(/[\\/]+/).filter((x) => x && x !== '.');
  if (!parts.length || parts.some((x) => x === '..' || x.includes(':'))) return '';
  return parts.join('/');
}

async function inspect(patchFile) {
  if (!patchFile) throw new Error('Nie wskazano pliku patcha.');
  const p = await patchfile.openPatch(patchFile);
  try {
    const m = p.manifest;
    const st = await fsp.stat(patchFile);
    let target = 0;
    let delta = 0;
    let added = 0;
    let identical = 0;
    let layout = 0;
    for (const f of m.files) {
      target += f.targetSize || 0;
      if (layoutOf(f)) layout++;
      if (f.type === 'delta') delta++;
      else if (f.identical) identical++;
      else added++;
    }
    return {
      name: m.name,
      description: m.description || '',
      createdAt: m.createdAt,
      createdWith: m.createdWith,
      xdelta: m.xdelta,
      options: m.options,
      version: m.version,
      patchSize: st.size,
      fileCount: m.files.length,
      deltaCount: delta,
      addedCount: added,
      identicalCount: identical,
      rootFolder: safeRootFolder(m.rootFolder),
      hasLayout: layout > 0,
      layoutTop: layoutTopFolders(m.files),
      targetTotal: target,
      files: m.files.map((f) => ({
        path: f.path,
        outPath: layoutOf(f) || undefined,
        type: f.type,
        identical: !!f.identical,
        targetSize: f.targetSize,
        patchSize: f.patchSize,
        sourceSize: f.sourceSize,
      })),
    };
  } finally {
    p.close();
  }
}

/** Foldery najwyższego poziomu w strukturze folderu zmodyfikowanego (np. exefs, romfs). */
function layoutTopFolders(files) {
  const set = new Set();
  for (const f of files) {
    const l = layoutOf(f);
    if (l && l.includes('/')) set.add(l.split('/')[0]);
  }
  return [...set].sort();
}

async function assertDir(p, label) {
  if (!p) throw new Error(`Nie wskazano folderu: ${label}`);
  let st;
  try {
    st = await fsp.stat(p);
  } catch {
    throw new Error(`Folder nie istnieje: ${label} (${p})`);
  }
  if (!st.isDirectory()) throw new Error(`To nie jest folder: ${label} (${p})`);
}

async function plan(patch, rootDir, ctx, options = {}) {
  const ignore = U.compileIgnore(options.ignore != null ? options.ignore : DEFAULT_IGNORE);
  ctx.progress({ stage: 'scan', label: 'Skanowanie folderu głównego…', overall: 0 }, true);
  const rootFiles = await U.walk(rootDir, { ignore, ctx });
  ctx.check();
  const entries = patch.manifest.files;
  // dopasowujemy wpisy delta oraz pliki „bez zmian” (add + identical) – one też mają odpowiednik w folderze głównym
  const deltas = entries.filter((e) => e.type === 'delta' || e.identical).map((e) => ({ rel: e.path, entry: e }));
  const { results, offset } = matchAll(deltas, rootFiles, { allowSuffix: options.allowSuffix !== false });
  const byPath = new Map(results.map((r) => [r.item.entry.path, r]));
  const rows = entries.map((e) => {
    if (e.type === 'add' && !e.identical) {
      return {
        path: e.path,
        type: 'add',
        status: 'add',
        targetSize: e.targetSize,
        patchSize: e.patchSize,
        outRel: mapPath(e.path, offset),
        layoutRel: layoutOf(e),
        entry: e,
        candidates: [],
      };
    }
    const r = byPath.get(e.path);
    if (e.identical && (!r || !r.file)) {
      // plik bez zmian, którego nie ma w folderze głównym – zostanie odtworzony z patcha
      return {
        path: e.path,
        type: 'add',
        identical: true,
        status: 'add',
        targetSize: e.targetSize,
        patchSize: e.patchSize,
        outRel: mapPath(e.path, offset),
        layoutRel: layoutOf(e),
        entry: e,
        candidates: [],
      };
    }
    if (!r || !r.file) {
      return { path: e.path, type: 'delta', status: 'missing', targetSize: e.targetSize, patchSize: e.patchSize, sourceSize: e.sourceSize, layoutRel: layoutOf(e), entry: e, candidates: [] };
    }
    return {
      path: e.path,
      type: e.type === 'add' ? 'add' : 'delta',
      identical: !!e.identical,
      status: r.status,
      weak: !!r.weak,
      targetSize: e.targetSize,
      patchSize: e.patchSize,
      sourceSize: e.sourceSize,
      rootRel: r.file.rel,
      rootAbs: r.file.abs,
      rootSize: r.file.size,
      sizeOk: r.file.size === (e.identical ? e.targetSize : e.sourceSize),
      outRel: r.file.rel,
      layoutRel: layoutOf(e),
      entry: e,
      candidates: r.candidates,
    };
  });
  return { rows, offset, rootCount: rootFiles.length };
}

async function analyze({ patchFile, rootDir, options }, ctx) {
  await assertDir(rootDir, 'folder główny (oryginał)');
  const patch = await patchfile.openPatch(patchFile);
  try {
    const p = await plan(patch, rootDir, ctx, options);
    const counts = { exact: 0, suffix: 0, ambiguous: 0, missing: 0, add: 0 };
    for (const r of p.rows) counts[r.status]++;
    return {
      rows: p.rows.map(({ entry, rootAbs, ...rest }) => rest),
      rootFolder: safeRootFolder(patch.manifest.rootFolder),
      counts,
      rootCount: p.rootCount,
      offset: p.offset && (p.offset.from || p.offset.to) ? p.offset : null,
    };
  } finally {
    patch.close();
  }
}

const stamp = () => {
  const d = new Date();
  const z = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${z(d.getMonth() + 1)}${z(d.getDate())}-${z(d.getHours())}${z(d.getMinutes())}${z(d.getSeconds())}`;
};

async function run(req, ctx) {
  const started = Date.now();
  const { patchFile, rootDir } = req;
  const mode = req.mode === 'inplace' ? 'inplace' : 'folder';
  const force = !!req.force;
  const backup = req.backup !== false;
  await assertDir(rootDir, 'folder główny (oryginał)');
  let destBase;
  if (mode === 'folder') {
    if (!req.outDir) throw new Error('Nie wskazano folderu wyjściowego.');
    if (path.resolve(req.outDir).toLowerCase() === path.resolve(rootDir).toLowerCase()) {
      throw new Error('Folder wyjściowy jest taki sam jak folder główny. Wybierz inny albo użyj trybu „w miejscu”.');
    }
    destBase = req.outDir;
  } else destBase = rootDir;

  const x = await xdelta.locate();
  ctx.log('info', `xdelta3 ${x.version} (${x.path})`);
  const patch = await patchfile.openPatch(patchFile);
  let work;
  try {
    // folder główny zapisany w patchu: w trybie „nowy folder” wynik trafia do <wyjście>/<folder główny>/…
    const rootFolder = safeRootFolder(patch.manifest.rootFolder);
    if (mode === 'folder' && rootFolder && req.useRootFolder !== false) {
      destBase = U.safeJoin(destBase, rootFolder);
      ctx.log('info', `Folder główny z patcha: ${rootFolder}`);
    }
    const p = await plan(patch, rootDir, ctx, req.options);
    const rows = p.rows;
    // Struktura folderu zmodyfikowanego (np. romfs/…, exefs/…) – tylko w trybie „nowy folder”.
    // W trybie „w miejscu” pliki trafiają tam, gdzie leży oryginał w folderze głównym.
    const useLayout = mode === 'folder' && req.useLayout !== false;
    let layoutN = 0;
    for (const r of rows) {
      r.finalRel = useLayout && r.layoutRel ? r.layoutRel : r.outRel;
      if (useLayout && r.layoutRel) layoutN++;
    }
    if (layoutN) ctx.log('info', `Struktura folderu zmodyfikowanego z patcha: ${layoutN} plik(ów) trafi do ścieżek zgodnych z folderem źródłowym patcha`);
    else if (mode === 'folder' && req.useLayout !== false) ctx.log('info', 'Patch bez zapisanej struktury (starszy format) – ścieżki wynikowe wg folderu głównego.');
    await U.ensureDir(destBase);
    work = await U.makeWorkDir(destBase);
    const backupRoot = path.join(rootDir, '_xdp_backup', stamp());
    let backupUsed = false;

    let total = 1;
    for (const r of rows) total += r.type === 'delta' ? (r.sourceSize || 0) + (r.targetSize || 0) : (r.targetSize || 0) * (r.rootAbs ? 2 : 1);
    let done = 0;
    const report = (label, file, idx, frac) =>
      ctx.progress({
        stage: 'apply',
        label,
        file,
        fileIndex: idx,
        fileCount: rows.length,
        fileFrac: Math.min(1, frac),
        overall: Math.min(0.99, done / total),
      });

    const counts = { patched: 0, added: 0, already: 0, missing: 0, mismatch: 0, failed: 0 };
    const files = [];

    const finalize = async (tmp, outRel) => {
      const dest = U.safeJoin(destBase, outRel);
      if (mode === 'inplace' && (await U.exists(dest))) {
        if (backup) {
          const bpath = U.safeJoin(backupRoot, outRel);
          await U.moveFile(dest, bpath);
          backupUsed = true;
          try {
            await U.moveFile(tmp, dest);
          } catch (e) {
            await U.moveFile(bpath, dest).catch(() => {});
            throw e;
          }
          return dest;
        }
        await fsp.unlink(dest);
      }
      await U.moveFile(tmp, dest);
      return dest;
    };

    for (let i = 0; i < rows.length; i++) {
      ctx.check();
      const r = rows[i];
      const e = r.entry;
      const tmp = path.join(work, `o-${i}.tmp`);
      try {
        if (r.status === 'missing') {
          counts.missing++;
          files.push({ path: r.path, status: 'missing', error: 'Nie znaleziono pliku źródłowego w folderze głównym' });
          ctx.log('warn', `✗ brak pliku źródłowego: ${r.path}`);
          done += (r.sourceSize || 0) + (r.targetSize || 0);
          continue;
        }

        if (r.type === 'add' && r.rootAbs) {
          // plik „bez zmian” z patcha, który istnieje w folderze głównym
          const same = await U.hashFile(r.rootAbs, { ctx });
          done += r.targetSize || 0;
          if (same === e.targetSha256) {
            counts.already++;
            files.push({ path: r.finalRel, status: 'already' });
            ctx.log('info', `= bez zmian: ${r.finalRel}`);
            if (mode === 'folder') {
              await U.ensureDir(path.dirname(U.safeJoin(destBase, r.finalRel)));
              await fsp.copyFile(r.rootAbs, U.safeJoin(destBase, r.finalRel));
            }
            continue;
          }
          ctx.log('warn', `! plik w folderze głównym różni się od wersji z patcha – zostanie zastąpiony: ${r.finalRel}`);
        }

        if (r.type === 'add') {
          report('Zapisywanie nowego pliku', r.path, i, 0);
          const rs = await patch.openStream(e.entry);
          const h = crypto.createHash('sha256');
          let n = 0;
          await pipeline(
            rs,
            new Transform({
              transform(chunk, _e, cb) {
                if (ctx.cancelled) return cb(new U.CancelError());
                h.update(chunk);
                n += chunk.length;
                done += chunk.length;
                report('Zapisywanie nowego pliku', r.path, i, r.targetSize ? n / r.targetSize : 1);
                cb(null, chunk);
              },
            }),
            fs.createWriteStream(tmp)
          );
          if (h.digest('hex') !== e.targetSha256) throw new Error('Suma kontrolna nowego pliku się nie zgadza (patch uszkodzony?)');
          await finalize(tmp, r.finalRel);
          counts.added++;
          files.push({ path: r.finalRel, status: 'added' });
          ctx.log('info', `+ ${r.finalRel}`);
          continue;
        }

        // delta
        let seen = 0;
        const total1 = (r.sourceSize || 0) + (r.targetSize || 0) || 1;
        report('Weryfikacja pliku źródłowego', r.rootRel, i, 0);
        const srcSha = await U.hashFile(r.rootAbs, {
          ctx,
          onBytes: (n) => {
            done += n;
            seen += n;
            report('Weryfikacja pliku źródłowego', r.rootRel, i, seen / total1);
          },
        });
        done += Math.max(0, (r.sourceSize || 0) - seen);
        if (srcSha === e.targetSha256) {
          counts.already++;
          files.push({ path: r.finalRel, status: 'already' });
          ctx.log('info', `✓ już załatany: ${r.finalRel}`);
          if (mode === 'folder') {
            await U.ensureDir(path.dirname(U.safeJoin(destBase, r.finalRel)));
            await fsp.copyFile(r.rootAbs, U.safeJoin(destBase, r.finalRel));
          }
          done += r.targetSize || 0;
          continue;
        }
        if (srcSha !== e.sourceSha256 && !force) {
          counts.mismatch++;
          files.push({ path: r.finalRel, status: 'mismatch', error: 'Plik źródłowy różni się od oryginału użytego do zbudowania patcha (inna wersja?)' });
          ctx.log('warn', `✗ zła wersja pliku źródłowego (suma SHA-256): ${r.rootRel}`);
          done += r.targetSize || 0;
          continue;
        }
        if (srcSha !== e.sourceSha256) ctx.log('warn', `! wymuszono patchowanie mimo niezgodnej sumy: ${r.rootRel}`);

        const src = await U.prepareSource(r.rootAbs, ctx);
        let res;
        try {
          const input = await patch.openStream(e.entry);
          let outN = 0;
          res = await xdelta.decode({
            source: src.path,
            input,
            output: tmp,
            options: {
              secondary: 'default',
              srcWindowMB: Math.max(Number(patch.manifest.options && patch.manifest.options.srcWindowMB) || 64, 64),
            },
            ctx,
            onOut: (n) => {
              done += n;
              outN += n;
              report('Stosowanie delty (xdelta3)', r.rootRel, i, ((r.sourceSize || 0) + outN) / total1);
            },
          });
        } finally {
          await src.cleanup();
        }
        if (res.sha256 !== e.targetSha256) {
          await fsp.unlink(tmp).catch(() => {});
          throw new Error('Weryfikacja wyniku nie powiodła się (SHA-256 różni się od oczekiwanego)');
        }
        await finalize(tmp, r.finalRel);
        counts.patched++;
        files.push({ path: r.finalRel, status: 'patched' });
        ctx.log('info', `✓ ${r.finalRel}`);
      } catch (err) {
        if (err.cancelled) throw err;
        counts.failed++;
        files.push({ path: r.finalRel || r.path, status: 'error', error: err.message });
        ctx.log('error', `Błąd przy "${r.path}": ${err.message}`);
        await fsp.unlink(tmp).catch(() => {});
      }
    }

    ctx.progress({ stage: 'done', label: 'Gotowe', overall: 1 }, true);
    const okCount = counts.patched + counts.added + counts.already;
    const ok = counts.failed === 0 && okCount > 0;
    ctx.log(ok ? 'success' : 'warn', `Zakończono: załatane ${counts.patched}, nowe ${counts.added}, już załatane ${counts.already}, brak ${counts.missing}, zła wersja ${counts.mismatch}, błędy ${counts.failed}`);
    return {
      ok,
      mode,
      outDir: destBase,
      backupDir: backupUsed ? backupRoot : null,
      counts,
      files,
      durationMs: Date.now() - started,
    };
  } finally {
    patch.close();
    await U.removeDir(work);
  }
}

module.exports = { inspect, analyze, run };
