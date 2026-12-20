'use strict';
/**
 * Budowanie patcha: folder ze zmodyfikowanymi plikami + folder oryginalny -> plik .xdp
 */
const fsp = require('fs').promises;
const path = require('path');
const xdelta = require('./xdelta.cjs');
const patchfile = require('./patchfile.cjs');
const { matchAll, mapPath } = require('./match.cjs');
const U = require('./util.cjs');

const DEFAULT_IGNORE = ['Thumbs.db', 'desktop.ini', '.DS_Store', '.xdp-work-*/', '.xdp-ascii/'].join('\n');

function normOptions(o = {}) {
  return {
    level: Number.isInteger(o.level) ? o.level : 6,
    secondary: o.secondary || 'default',
    checksum: o.checksum !== false,
    srcWindowMB: Number(o.srcWindowMB) > 0 ? Number(o.srcWindowMB) : 64,
    allowSuffix: o.allowSuffix !== false,
    ignore: typeof o.ignore === 'string' ? o.ignore : DEFAULT_IGNORE,
  };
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

async function analyze({ modifiedDir, originalDir, options, ctx }) {
  const opt = normOptions(options);
  await assertDir(modifiedDir, 'zmodyfikowane pliki');
  await assertDir(originalDir, 'oryginał (folder główny)');
  if (path.resolve(modifiedDir).toLowerCase() === path.resolve(originalDir).toLowerCase()) {
    throw new Error('Folder zmodyfikowany i oryginalny to ten sam folder.');
  }
  const ignore = U.compileIgnore(opt.ignore);
  ctx.progress({ stage: 'scan', label: 'Skanowanie folderu ze zmodyfikowanymi plikami…', overall: 0 }, true);
  const mods = await U.walk(modifiedDir, { ignore, ctx });
  ctx.progress({ stage: 'scan', label: 'Skanowanie folderu oryginalnego…', overall: 0 }, true);
  const origs = await U.walk(originalDir, { ignore, ctx });
  ctx.check();
  const { results, offset } = matchAll(mods, origs, { allowSuffix: opt.allowSuffix });
  const rows = results.map((r) => {
    const m = r.item;
    if (!r.file) {
      return {
        rel: m.rel,
        abs: m.abs,
        size: m.size,
        status: 'new',
        storePath: mapPath(m.rel, offset),
        weak: false,
        candidates: [],
      };
    }
    return {
      rel: m.rel,
      abs: m.abs,
      size: m.size,
      status: r.status,
      weak: !!r.weak,
      origRel: r.file.rel,
      origAbs: r.file.abs,
      origSize: r.file.size,
      storePath: r.file.rel,
      candidates: r.candidates,
    };
  });
  return { rows, offset, modCount: mods.length, origCount: origs.length, options: opt };
}

/** Wersja dla UI (bez ścieżek absolutnych nie jest potrzebna, ale zostawiamy rel + rozmiary). */
async function analyzeForUi(req, ctx) {
  const a = await analyze({ ...req, ctx });
  const counts = { exact: 0, suffix: 0, ambiguous: 0, new: 0 };
  for (const r of a.rows) counts[r.status]++;
  return {
    rows: a.rows.map(({ abs, origAbs, ...rest }) => rest),
    counts,
    modCount: a.modCount,
    origCount: a.origCount,
    offset: a.offset && (a.offset.from || a.offset.to) ? a.offset : null,
  };
}

async function run(req, ctx) {
  const started = Date.now();
  const { modifiedDir, originalDir, outFile } = req;
  const excluded = new Set(req.excluded || []);
  if (!outFile) throw new Error('Nie wskazano pliku wyjściowego patcha.');
  const x = await xdelta.locate();
  ctx.log('info', `xdelta3 ${x.version} (${x.path})`);

  const a = await analyze({ modifiedDir, originalDir, options: req.options, ctx });
  const opt = a.options;
  const rows = a.rows.filter((r) => !excluded.has(r.rel));
  if (!rows.length) throw new Error('Brak plików do spakowania w patchu.');
  ctx.log('info', `Plików do przetworzenia: ${rows.length} (zmodyfikowane: ${a.modCount}, w oryginale: ${a.origCount})`);

  await U.ensureDir(path.dirname(outFile));
  const work = await U.makeWorkDir(path.dirname(outFile));

  // wagi postępu (bajty)
  let total = 0;
  for (const r of rows) total += (r.origSize || 0) + r.size * 2 + 1;
  let done = 0;
  const report = (label, file, idx, frac) =>
    ctx.progress({
      stage: 'build',
      label,
      file,
      fileIndex: idx,
      fileCount: rows.length,
      fileFrac: frac,
      overall: Math.min(0.9, (done / total) * 0.9),
    });

  const manifestFiles = [];
  const items = [];
  const report_files = [];
  let idCounter = 0;
  const failures = [];

  try {
    for (let i = 0; i < rows.length; i++) {
      ctx.check();
      const r = rows[i];
      const id = String(++idCounter).padStart(6, '0');
      const base = { rel: r.rel, storePath: r.storePath, origRel: r.origRel };
      try {
        if (r.status === 'new' || r.origSize === 0) {
          report('Hashowanie nowego pliku', r.rel, i, 0);
          let seen = 0;
          const sha = await U.hashFile(r.abs, {
            ctx,
            onBytes: (n) => {
              seen += n;
              report('Hashowanie nowego pliku', r.rel, i, r.size ? seen / r.size : 1);
            },
          });
          done += r.size * 2 + (r.origSize || 0);
          manifestFiles.push({
            id: idCounter,
            path: r.storePath,
            type: 'add',
            entry: `a/${id}.bin`,
            targetSize: r.size,
            targetSha256: sha,
            patchSize: r.size,
          });
          items.push({ file: r.abs, entry: `a/${id}.bin` });
          report_files.push({ ...base, status: 'added', targetSize: r.size, patchSize: r.size });
          ctx.log('info', `+ nowy plik: ${r.storePath}`);
          continue;
        }

        // plik zmodyfikowany
        const frac = (n) => n / (r.origSize + r.size * 2 + 1);
        let local = 0;
        const tick = (label) => (n) => {
          done += n;
          local += n;
          report(label, r.rel, i, frac(local));
        };
        report('Hashowanie oryginału', r.rel, i, 0);
        const srcSha = await U.hashFile(r.origAbs, { ctx, onBytes: tick('Hashowanie oryginału') });
        const tgtSha = await U.hashFile(r.abs, { ctx, onBytes: tick('Hashowanie pliku zmodyfikowanego') });
        if (srcSha === tgtSha) {
          done += r.size;
          report_files.push({ ...base, status: 'identical', targetSize: r.size, patchSize: 0 });
          ctx.log('info', `= bez zmian (pominięto): ${r.rel}`);
          continue;
        }
        const out = path.join(work, `d-${id}.xdelta`);
        const src = await U.prepareSource(r.origAbs, ctx);
        try {
          await xdelta.encode({
            source: src.path,
            input: r.abs,
            output: out,
            options: opt,
            ctx,
            onIn: tick('Tworzenie delty (xdelta3)'),
          });
        } finally {
          await src.cleanup();
        }
        const st = await fsp.stat(out);
        manifestFiles.push({
          id: idCounter,
          path: r.storePath,
          type: 'delta',
          entry: `d/${id}.xdelta`,
          sourceSize: r.origSize,
          sourceSha256: srcSha,
          targetSize: r.size,
          targetSha256: tgtSha,
          patchSize: st.size,
        });
        items.push({ file: out, entry: `d/${id}.xdelta` });
        report_files.push({ ...base, status: 'delta', targetSize: r.size, patchSize: st.size });
        const pct = r.size ? Math.round((st.size / r.size) * 1000) / 10 : 0;
        ctx.log('info', `Δ ${r.storePath}  (${st.size} B, ${pct}% rozmiaru pliku)`);
      } catch (e) {
        if (e.cancelled) throw e;
        failures.push(r.rel);
        report_files.push({ ...base, status: 'error', error: e.message });
        ctx.log('error', `Błąd przy "${r.rel}": ${e.message}`);
      }
    }

    if (failures.length) {
      throw new Error(`Nie udało się przetworzyć ${failures.length} plik(ów) – patch nie został zapisany. Szczegóły w logu.`);
    }
    if (!items.length) {
      return {
        ok: false,
        message: 'Wszystkie pliki są identyczne z oryginałem – nie ma czego patchować.',
        files: report_files,
        durationMs: Date.now() - started,
      };
    }

    manifestFiles.sort((p, q) => (p.path < q.path ? -1 : 1));
    const manifest = {
      format: patchfile.FORMAT,
      version: patchfile.VERSION,
      name: req.name || path.basename(outFile, path.extname(outFile)),
      description: req.description || '',
      createdAt: new Date().toISOString(),
      createdWith: `XDelta Folder Patcher ${req.appVersion || ''}`.trim(),
      xdelta: x.version,
      options: { level: opt.level, secondary: opt.secondary, checksum: opt.checksum, srcWindowMB: opt.srcWindowMB },
      files: manifestFiles,
    };

    let expected = 1;
    for (const it of items) {
      const f = manifestFiles.find((m) => m.entry === it.entry);
      expected += f ? f.patchSize : 0;
    }
    let packed = 0;
    ctx.log('info', 'Pakowanie patcha…');
    await patchfile.writePatch({
      outFile,
      manifest,
      items,
      ctx,
      onBytes: (n) => {
        packed += n;
        ctx.progress({
          stage: 'pack',
          label: 'Zapisywanie pliku patcha',
          file: path.basename(outFile),
          fileIndex: rows.length,
          fileCount: rows.length,
          fileFrac: Math.min(1, packed / expected),
          overall: 0.9 + 0.1 * Math.min(1, packed / expected),
        });
      },
    });
    const st = await fsp.stat(outFile);
    ctx.progress({ stage: 'done', label: 'Gotowe', overall: 1 }, true);
    const counts = { delta: 0, added: 0, identical: 0 };
    for (const f of report_files) {
      if (f.status === 'delta') counts.delta++;
      else if (f.status === 'added') counts.added++;
      else if (f.status === 'identical') counts.identical++;
    }
    ctx.log('success', `Patch zapisany: ${outFile} (${st.size} B)`);
    return { ok: true, outFile, patchSize: st.size, counts, files: report_files, durationMs: Date.now() - started };
  } finally {
    await U.removeDir(work);
  }
}

module.exports = { analyzeForUi, run, DEFAULT_IGNORE, normOptions };
