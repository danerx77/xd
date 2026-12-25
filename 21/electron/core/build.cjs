'use strict';
/**
 * Budowanie patcha: folder ze zmodyfikowanymi plikami + folder oryginalny -> plik .xdp
 */
const fsp = require('fs').promises;
const path = require('path');
const xdelta = require('./xdelta.cjs');
const H = require('./hdiffpatch.cjs');
const flavor = require('./flavor.cjs');
const patchfile = require('./patchfile.cjs');
const { matchAll, mapPath } = require('./match.cjs');
const U = require('./util.cjs');
const exe = require('./exe.cjs');
const C = require('./checksum.cjs');
const L = require('./lock.cjs');
const rawhdiff = require('./rawhdiff.cjs');

const DEFAULT_IGNORE = ['Thumbs.db', 'desktop.ini', '.DS_Store', '.xdp-work-*/', '.xdp-ascii/', '_xdp_backup/', '_hdiff_backup/'].join('\n');

function normOptions(o = {}) {
  const engine = flavor.normEngine(o.engine);
  // (1.14.0) FORMAT WYNIKU: 'xdp' (sam patch .xdp – domyślnie) | 'both' (.xdp + pliki .hdiff) | 'hdiff' (SAME pliki .hdiff, bez .xdp – tylko HDiffPatch).
  // Stara opcja `rawHdiff: true` (1.13.0) = 'both'. 'hdiff' przy innym silniku / trybie bez delt zgłasza błąd (rawhdiff.build), nie jest po cichu zmieniane.
  const output = o.output === 'hdiff' || o.output === 'both' ? o.output : o.rawHdiff === true ? 'both' : 'xdp';
  return {
    // (1.12.0) silnik delt: 'xdelta3' (domyślny) albo 'hdiffpatch' (wydanie „hdiff” zawsze używa HDiffPatch)
    engine,
    hdiff: H.normOptions(o.hdiff),
    output,
    // układ plików .hdiff dla folderów: 'files' = <patch>-hdiff/<ścieżka>.hdiff (po jednym na plik), 'dir' = jeden plik .hdiff (natywna różnica folderów HDIFF19)
    rawLayout: o.rawLayout === 'dir' ? 'dir' : 'files',
    // (1.13.0) obok .xdp zapisz też SUROWE delty HDiffPatch (.hdiff) – para plików: <patch>.hdiff, foldery: <patch>-hdiff/<ścieżka>.hdiff
    // (1.15.0) „.xdp + .hdiff” dotyczy też rodzajów z pełnymi kopiami (pliki .hdiff = skompresowane kopie: hdiffz "" nowy)
    rawHdiff: output === 'both' && engine === 'hdiffpatch',
    level: Number.isInteger(o.level) ? o.level : 6,
    secondary: o.secondary || 'default',
    checksum: o.checksum !== false,
    srcWindowMB: Number(o.srcWindowMB) > 0 ? Number(o.srcWindowMB) : 64,
    allowSuffix: o.allowSuffix !== false,
    // pliki identyczne z oryginałem: domyślnie pomijane; po włączeniu trafiają do patcha jako pełne kopie
    includeIdentical: o.includeIdentical === true,
    // zapisz w patchu nazwę wskazanego folderu ze zmodyfikowanymi plikami (folder główny)
    includeRootFolder: o.includeRootFolder === true,
    // zapisz w każdym wpisie ścieżkę z folderu zmodyfikowanego (`outPath`), np. romfs/bin/x.arc + exefs/main –
    // wynik stosowania patcha odtwarza wtedy dokładnie strukturę folderu zmodyfikowanego (domyślnie włączone)
    keepLayout: o.keepLayout !== false || o.standalone === true || o.makeLocked === true,
    ignore: typeof o.ignore === 'string' ? o.ignore : DEFAULT_IGNORE,
    // dodatkowo utwórz samodzielny patcher .exe (Lite + wbudowany patch) obok pliku .xdp
    makeExe: o.makeExe === true && o.makeLocked !== true, // 3. rodzaj patcha tworzy tylko .xdp
    // (1.10.0) 3. rodzaj patcha: „ORYGINAŁ INNY + ZMODYFIKOWANE PLIKI” – powstaje TYLKO plik .xdp (żadnego .exe). Oryginał może być
    // DOWOLNYM plikiem / wieloma plikami / folderem (nie musi pasować do zmodyfikowanych). Jego opis (ścieżki, rozmiary, sumy)
    // trafia do manifestu patcha (`lock`), a patch uruchomi się dopiero po wskazaniu zgodnego oryginału. Zmodyfikowane pliki
    // są w patchu w całości (jak w trybie „bez oryginału”), więc oryginał służy wyłącznie jako „klucz”.
    makeLocked: o.makeLocked === true,
    // jak porównywać oryginał: 'sha256' (suma kontrolna każdego pliku – dokładnie) albo 'size' (sam rozmiar – szybko)
    lockMethod: o.lockMethod === 'size' ? 'size' : 'sha256',
    // (1.15.0) 3. rodzaj: kilka plików / folderów jako oryginał (`lockPaths`) oraz warunek uruchomienia: 'all' (wszystkie pliki) | 'any' (wystarczy którykolwiek) | 'min' (co najmniej lockMin)
    lockPaths: Array.isArray(o.lockPaths) ? o.lockPaths.map((x) => String(x || '').trim()).filter(Boolean) : [],
    lockRequire: L.REQUIRES.includes(o.lockRequire) ? o.lockRequire : 'all',
    lockMin: Math.max(1, Number(o.lockMin) || 1),
    // dodatkowe sumy kontrolne zapisywane w patchu obok SHA-256 (które jest zawsze): crc32, md5, sha1, sha512
    checksums: Array.isArray(o.checksums) ? C.normAlgos(o.checksums, []).filter((a) => a !== 'sha256') : C.DEFAULT_EXTRA.slice(),
    // zapisz obok patcha plik z sumami (<patch>.sha256 – format sha256sum) do publikacji razem z patchem
    writeChecksumFile: o.writeChecksumFile !== false,
    // (1.6.0) patch „tylko ze zmodyfikowanych plików”: oryginał NIE jest potrzebny ani przy budowie, ani przy stosowaniu –
    // każdy plik trafia do patcha w całości (wpis `add`, kompresja deflate), bez delt xdelta
    standalone: o.standalone === true || o.makeLocked === true,
  };
}

/** Nazwa wskazanego folderu (ostatni segment) – bez znaków niedozwolonych w nazwach plików. */
function rootFolderName(dir) {
  const name = path.basename(path.resolve(dir || ''));
  return name.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').replace(/[. ]+$/, '');
}

/** Zwraca 'dir' albo 'file' (rzuca czytelny błąd, gdy ścieżka nie istnieje). */
async function inputKind(p, label) {
  if (!p) throw new Error(`Nie wskazano: ${label}`);
  let st;
  try {
    st = await fsp.stat(p);
  } catch {
    throw new Error(`Nie istnieje: ${label} (${p})`);
  }
  if (st.isDirectory()) return 'dir';
  if (st.isFile()) return 'file';
  throw new Error(`Nieobsługiwany typ ścieżki: ${label} (${p})`);
}

async function singleFile(p) {
  const st = await fsp.stat(p);
  return { rel: path.basename(p), abs: p, size: st.size, mtimeMs: st.mtimeMs };
}

/**
 * Analiza: tryb FOLDERÓW (dopasowanie po strukturze) albo tryb PARY PLIKÓW (od 1.4.0) – oba wejścia to pojedyncze pliki,
 * dowolnych nazw i rozszerzeń (np. 1.txt → 1.jpg). Para jest dopasowana wprost; w patchu `path` = nazwa oryginału,
 * `outPath` = nazwa pliku zmodyfikowanego, więc wynik dostaje nową nazwę/rozszerzenie.
 */
async function analyze({ modifiedDir, originalDir, options, ctx, detectIdentical = false }) {
  const opt = normOptions(options);
  if (opt.standalone) return analyzeStandalone({ modifiedDir, options: opt, ctx });
  const mk = await inputKind(modifiedDir, 'zmodyfikowane pliki');
  const ok = await inputKind(originalDir, 'oryginał');
  if (mk !== ok) throw new Error('Wskaż albo dwa foldery, albo dwa pliki (tryb pary plików) – nie można mieszać pliku z folderem.');
  if (path.resolve(modifiedDir).toLowerCase() === path.resolve(originalDir).toLowerCase()) {
    throw new Error('Zmodyfikowany i oryginalny element to ta sama ścieżka.');
  }
  if (mk === 'file') {
    const m = await singleFile(modifiedDir);
    const o = await singleFile(originalDir);
    const rows = [
      {
        rel: m.rel,
        abs: m.abs,
        size: m.size,
        status: 'exact',
        weak: false,
        origRel: o.rel,
        origAbs: o.abs,
        origSize: o.size,
        storePath: o.rel,
        renamed: m.rel.toLowerCase() !== o.rel.toLowerCase(),
        candidates: [],
      },
    ];
    if (detectIdentical) await markIdentical(rows, ctx);
    return { rows, offset: null, modCount: 1, origCount: 1, options: opt, pair: true };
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
  if (detectIdentical) await markIdentical(rows, ctx);
  return { rows, offset, modCount: mods.length, origCount: origs.length, options: opt, pair: false };
}

/**
 * Tryb „tylko zmodyfikowane pliki” (1.6.0): bez oryginału. Każdy plik (z folderu albo pojedynczy) to wiersz `new` –
 * `storePath` = ścieżka względna w folderze zmodyfikowanym (to samo trafia do `outPath`).
 */
async function analyzeStandalone({ modifiedDir, options: opt, ctx }) {
  const mk = await inputKind(modifiedDir, 'zmodyfikowane pliki');
  if (mk === 'file') {
    const m = await singleFile(modifiedDir);
    const rows = [{ rel: m.rel, abs: m.abs, size: m.size, status: 'new', storePath: m.rel, weak: false, identical: false, candidates: [] }];
    return { rows, offset: null, modCount: 1, origCount: 0, options: opt, pair: false, standalone: true };
  }
  const ignore = U.compileIgnore(opt.ignore);
  ctx.progress({ stage: 'scan', label: 'Skanowanie folderu ze zmodyfikowanymi plikami…', overall: 0 }, true);
  const mods = await U.walk(modifiedDir, { ignore, ctx });
  ctx.check();
  const rows = mods.map((m) => ({ rel: m.rel, abs: m.abs, size: m.size, status: 'new', storePath: m.rel, weak: false, identical: false, candidates: [] }));
  return { rows, offset: null, modCount: mods.length, origCount: 0, options: opt, pair: false, standalone: true };
}

/**
 * Oznacza wiersze (flaga `identical`), których zawartość jest identyczna z oryginałem.
 * Tanio: SHA-256 liczymy tylko dla par o tym samym rozmiarze.
 */
async function markIdentical(rows, ctx) {
  const cand = rows.filter((r) => r.status !== 'new' && r.origAbs && r.size === r.origSize && r.size > 0);
  let total = 0;
  for (const r of cand) total += r.size * 2;
  let done = 0;
  for (let i = 0; i < cand.length; i++) {
    ctx.check();
    const r = cand[i];
    const tick = (n) => {
      done += n;
      ctx.progress({
        stage: 'scan',
        label: 'Wykrywanie plików bez zmian…',
        file: r.rel,
        fileIndex: i,
        fileCount: cand.length,
        fileFrac: 0,
        overall: total ? Math.min(1, done / total) : 1,
      });
    };
    const a = await U.hashFile(r.abs, { ctx, onBytes: tick });
    const b = await U.hashFile(r.origAbs, { ctx, onBytes: tick });
    if (a === b) r.identical = true;
  }
  for (const r of rows) if (r.identical !== true) r.identical = false;
}

/** Wersja dla UI (bez ścieżek absolutnych nie jest potrzebna, ale zostawiamy rel + rozmiary). */
async function analyzeForUi(req, ctx) {
  const a = await analyze({ ...req, ctx, detectIdentical: true });
  const counts = { exact: 0, suffix: 0, ambiguous: 0, new: 0 };
  let identical = 0;
  for (const r of a.rows) {
    counts[r.status]++;
    if (r.identical) identical++;
  }
  return {
    pair: !!a.pair,
    standalone: !!a.standalone,
    identicalCount: identical,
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
  {
    // (1.14.0) wynik „tylko .hdiff” – bez patcha .xdp (osobny moduł; format .xdp bez zmian)
    const opt0 = normOptions(req.options);
    if (opt0.output === 'hdiff') return rawhdiff.build({ req: { ...req, excluded: [...excluded] }, ctx, opt: opt0, analyze });
  }
  let x = null; // xdelta3
  let hz = null; // hdiffz
  const engineOpt = flavor.normEngine(req.options && req.options.engine);
  if (engineOpt === 'hdiffpatch') {
    // patch „bez oryginału” / „oryginał inny” nie tworzy delt – hdiffz nie jest wtedy potrzebny
    const needDelta = !(req.options && (req.options.standalone === true || req.options.makeLocked === true));
    const wantsRaw = !!(req.options && (req.options.output === 'both' || req.options.rawHdiff === true));
    if (needDelta || wantsRaw) {
      hz = await H.locate('diff');
      ctx.log('info', `HDiffPatch hdiffz ${hz.version} (${hz.path})`);
    }
  } else {
    x = await xdelta.locate();
    ctx.log('info', `xdelta3 ${x.version} (${x.path})`);
  }

  const a = await analyze({ modifiedDir, originalDir, options: req.options, ctx });
  const opt = a.options;
  // (1.10.0) 3. rodzaj patcha: opis DOWOLNEGO oryginału (plik / pliki / folder) trafia do manifestu – „klucz” do uruchomienia patcha
  let lock = null;
  if (opt.makeLocked) {
    const lockPaths = opt.lockPaths.length ? opt.lockPaths : originalDir ? [originalDir] : [];
    if (!lockPaths.length) throw new Error('Wskaż oryginał (dowolny plik, kilka plików albo folder) – patch „oryginał inny + zmodyfikowane pliki” uruchomi się tylko z nim.');
    ctx.log('info', `Oryginał-klucz: ${lockPaths.join(' | ')} (porównanie: ${L.METHOD_LABEL[opt.lockMethod]})`);
    lock = await L.scan({
      originalPaths: lockPaths,
      require: opt.lockRequire,
      minMatch: opt.lockMin,
      method: opt.lockMethod,
      ignore: U.compileIgnore(opt.ignore),
      exclude: [outFile],
      ctx,
      createdWith: `${flavor.current().appName} ${req.appVersion || ''}`.trim(),
    });
    ctx.log('info', `Oryginał-klucz: ${lock.files.length} plik(ów) w opisie (${lock.rootType === 'file' ? 'pojedynczy plik' : lock.rootType === 'multi' ? 'kilka plików / folderów' : 'folder'}), warunek: ${L.requireText(lock)}`);
  }
  // (1.15.0) pojedynczy plik w rodzajach z pełnymi kopiami → <nazwa>.hdiff (jak para plików)
  const rawSingle = !!a.pair || (!!a.standalone && !!(await fsp.stat(modifiedDir).catch(() => null) || { isFile: () => false }).isFile());
  let rawHdiffPath = ''; // (1.13.0) gdzie zapisano surowe delty .hdiff (opcja rawHdiff)
  let rawHdiffError = '';
  const algos = C.normAlgos(['sha256', ...opt.checksums]);
  /** sumy dodatkowe (bez SHA-256, który jest w polach sourceSha256/targetSha256) – tylko gdy włączone */
  const extras = (h) => {
    const o2 = {};
    for (const k of algos) if (k !== 'sha256' && h[k]) o2[k] = h[k];
    return Object.keys(o2).length ? o2 : undefined;
  };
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
      const layout = opt.keepLayout ? { outPath: r.rel } : {};
      try {
        if (r.status === 'new' || r.origSize === 0) {
          report('Hashowanie nowego pliku', r.rel, i, 0);
          let seen = 0;
          const hh = await C.hashFile(r.abs, algos, {
            ctx,
            onBytes: (n) => {
              seen += n;
              report('Hashowanie nowego pliku', r.rel, i, r.size ? seen / r.size : 1);
            },
          });
          const sha = hh.sha256;
          done += r.size * 2 + (r.origSize || 0);
          manifestFiles.push({
            id: idCounter,
            path: r.storePath,
            ...layout,
            type: 'add',
            entry: `a/${id}.bin`,
            targetSize: r.size,
            targetSha256: sha,
            ...(extras(hh) ? { targetHashes: extras(hh) } : {}),
            patchSize: r.size,
          });
          items.push({ file: r.abs, entry: `a/${id}.bin`, compress: opt.level > 0 }); // 1.11.0: pełne kopie zawsze deflate (poziom 0 = bez kompresji)
          if (opt.rawHdiff && !String(r.rel).split('/').includes('..')) {
            // (1.15.0) format „.xdp + .hdiff”: nowy plik (także w rodzajach z pełnymi kopiami) trafia też jako skompresowana kopia .hdiff (hdiffz "" nowy)
            const rb = outFile.replace(/\.(xdp|hdp)$/i, '');
            const dest = rawSingle ? `${rb}.hdiff` : path.join(`${rb}-hdiff`, ...String(r.rel).split('/')) + '.hdiff';
            await U.ensureDir(path.dirname(dest));
            const newSrc2 = await U.prepareSource(r.abs, ctx);
            try {
              const hopt = opt.hdiff.format === 'vcd' || opt.hdiff.format === 'bsd' ? { ...opt.hdiff, format: 'sd' } : opt.hdiff;
              await H.encode({ oldFile: '', newFile: newSrc2.path, output: dest, options: hopt, sizes: { oldSize: 0, newSize: r.size }, ctx });
            } finally {
              await newSrc2.cleanup();
            }
            rawHdiffPath = rawSingle ? dest : `${rb}-hdiff`;
            ctx.log('info', `Skompresowana kopia HDiffPatch (.hdiff): ${dest}`);
          }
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
        const srcH = await C.hashFile(r.origAbs, algos, { ctx, onBytes: tick('Hashowanie oryginału') });
        const tgtH = await C.hashFile(r.abs, algos, { ctx, onBytes: tick('Hashowanie pliku zmodyfikowanego') });
        const srcSha = srcH.sha256;
        const tgtSha = tgtH.sha256;
        if (srcSha === tgtSha) {
          done += r.size;
          if (opt.includeIdentical) {
            // plik bez zmian dołączony do patcha jako pełna kopia (typ "add" + flaga identical)
            manifestFiles.push({
              id: idCounter,
              path: r.storePath,
              ...layout,
              type: 'add',
              identical: true,
              entry: `a/${id}.bin`,
              sourceSha256: srcSha,
              ...(extras(srcH) ? { sourceHashes: extras(srcH) } : {}),
              targetSize: r.size,
              targetSha256: tgtSha,
              ...(extras(tgtH) ? { targetHashes: extras(tgtH) } : {}),
              patchSize: r.size,
            });
            items.push({ file: r.abs, entry: `a/${id}.bin`, compress: opt.level > 0 }); // 1.11.0: pliki bez zmian też pakowane deflate
            report_files.push({ ...base, status: 'identical', included: true, targetSize: r.size, patchSize: r.size });
            ctx.log('info', `= bez zmian (dołączono do patcha): ${r.rel}`);
          } else {
            report_files.push({ ...base, status: 'identical', included: false, targetSize: r.size, patchSize: 0 });
            ctx.log('info', `= bez zmian (pominięto): ${r.rel}`);
          }
          continue;
        }
        const isH = opt.engine === 'hdiffpatch';
        const ext = isH ? 'hdiff' : 'xdelta';
        const out = path.join(work, `d-${id}.${ext}`);
        const src = await U.prepareSource(r.origAbs, ctx);
        try {
          if (isH) {
            // HDiffPatch pracuje na plikach: stary + nowy → delta (hdiffz sam sprawdza patch(stary, delta) == nowy, chyba że wyłączono)
            const newSrc = await U.prepareSource(r.abs, ctx);
            try {
              report('Tworzenie delty (HDiffPatch)', r.rel, i, frac(local));
              await H.encode({ oldFile: src.path, newFile: newSrc.path, output: out, options: opt.hdiff, sizes: { oldSize: r.origSize, newSize: r.size }, ctx });
            } finally {
              await newSrc.cleanup();
            }
            tick('Tworzenie delty (HDiffPatch)')(r.size);
            if (opt.rawHdiff && (a.pair || opt.rawLayout !== 'dir') && !String(r.rel).split('/').includes('..')) {
              const rawBase = outFile.replace(/\.(xdp|hdp)$/i, '');
              const dest = a.pair ? `${rawBase}.hdiff` : path.join(`${rawBase}-hdiff`, ...String(r.rel).split('/')) + '.hdiff';
              await U.ensureDir(path.dirname(dest));
              await fsp.copyFile(out, dest);
              rawHdiffPath = a.pair ? dest : `${rawBase}-hdiff`;
              ctx.log('info', `Surowa delta HDiffPatch (.hdiff): ${dest}`);
            }
          } else {
            await xdelta.encode({
              source: src.path,
              input: r.abs,
              output: out,
              options: opt,
              ctx,
              onIn: tick('Tworzenie delty (xdelta3)'),
            });
          }
        } finally {
          await src.cleanup();
        }
        const st = await fsp.stat(out);
        const deltaSha = (await C.hashFile(out, ['sha256'])).sha256; // suma samej delty – do kontroli integralności patcha bez oryginałów
        manifestFiles.push({
          id: idCounter,
          path: r.storePath,
          ...layout,
          type: 'delta',
          entry: `d/${id}.${ext}`,
          sourceSize: r.origSize,
          sourceSha256: srcSha,
          ...(extras(srcH) ? { sourceHashes: extras(srcH) } : {}),
          targetSize: r.size,
          targetSha256: tgtSha,
          ...(extras(tgtH) ? { targetHashes: extras(tgtH) } : {}),
          patchSize: st.size,
          entrySha256: deltaSha,
        });
        items.push({ file: out, entry: `d/${id}.${ext}` });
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
        message: 'Wszystkie pliki są identyczne z oryginałem – nie ma czego patchować. Włącz opcję „Dołącz pliki bez zmian”, aby mimo to je spakować.',
        files: report_files,
        durationMs: Date.now() - started,
      };
    }

    manifestFiles.sort((p, q) => (p.path < q.path ? -1 : 1));
    const rootFolder = opt.includeRootFolder && !a.pair ? rootFolderName(modifiedDir) : '';
    const usesV3 = manifestFiles.some((f) => f.outPath);
    const manifest = {
      format: patchfile.FORMAT,
      // v5 tylko z opisem oryginału (starsze programy odrzucą taki patch – nie zignorują „klucza”); reszta jak dotąd v4
      version: opt.engine === 'hdiffpatch' && manifestFiles.some((f) => f.type === 'delta') ? patchfile.VERSION : lock ? patchfile.LOCK_VERSION : patchfile.BASE_VERSION,
      name: req.name || path.basename(outFile, path.extname(outFile)),
      description: req.description || '',
      createdAt: new Date().toISOString(),
      createdWith: `${flavor.current().appName} ${req.appVersion || ''}`.trim(),
      ...(opt.engine === 'hdiffpatch' && hz ? { engine: 'hdiffpatch', hdiffpatch: hz.version } : { xdelta: x ? x.version : undefined }),
      ...(rootFolder ? { rootFolder } : {}),
      options: { level: opt.level, secondary: opt.secondary, checksum: opt.checksum, srcWindowMB: opt.srcWindowMB, ...(opt.engine === 'hdiffpatch' ? { hdiff: opt.hdiff } : {}) },
      checksums: { algorithms: algos, entryHashes: true },
      pair: !!a.pair,
      // (1.6.0) jawne pola „czy patch potrzebuje oryginału” – czytnik i tak wylicza je z typów wpisów (`describeNeeds`)
      standalone: !!a.standalone && !lock,
      requiresOriginal: manifestFiles.some((f) => f.type === 'delta') || !!lock,
      ...(lock ? { lock } : {}),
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
    const counts = { delta: 0, added: 0, identical: 0, identicalIncluded: 0 };
    for (const f of report_files) {
      if (f.status === 'delta') counts.delta++;
      else if (f.status === 'added') counts.added++;
      else if (f.status === 'identical') {
        counts.identical++;
        if (f.included) counts.identicalIncluded++;
      }
    }
    ctx.log('success', `Patch zapisany: ${outFile} (${st.size} B)`);
    // (1.14.0) „.xdp + .hdiff” w układzie „jeden plik”: natywna różnica folderów HDiffPatch obok patcha (<nazwa>.hdiff)
    if (opt.rawHdiff && opt.rawLayout === 'dir' && !a.pair && !a.standalone) {
      try {
        const rd = await rawhdiff.buildDir({ modifiedDir, originalDir, outFile, opt, ctx });
        rawHdiffPath = rd.file;
      } catch (e) {
        if (e.cancelled) throw e;
        rawHdiffError = e.message;
        ctx.log('warn', `Nie utworzono pliku .hdiff folderów: ${e.message}`);
      }
    }
    // (1.15.0) 3. rodzaj + pliki .hdiff obok patcha: klucz oryginału leży obok delt (<nazwa>.hdiff.lock.json / <folder>/_original.lock.json)
    let rawKeyFile = '';
    if (lock && rawHdiffPath) {
      rawKeyFile = await rawhdiff.writeLockSidecar(rawHdiffPath, lock);
      ctx.log('info', `Klucz oryginału przy plikach .hdiff: ${rawKeyFile}`);
    }
    // opcjonalnie: samodzielny patcher .exe (stub Lite + patch). 3. rodzaj patcha („oryginał inny”) tworzy TYLKO .xdp.
    let exeFile;
    let exeError;
    if (opt.makeExe && !lock) {
      try {
        exeFile = outFile.replace(/\.(xdp|hdp)$/i, '') + '.exe';
        ctx.progress({ stage: 'pack', label: 'Tworzenie samodzielnego pliku .exe…', overall: 0.97 }, true);
        const r = await exe.makeExe({ patchFile: outFile, outFile: exeFile, ctx });
        ctx.log('success', `Samodzielny patcher: ${exeFile} (${r.size} B)`);
      } catch (e) {
        if (e.cancelled) throw e;
        exeFile = undefined;
        exeError = e.message;
        ctx.log('warn', `Nie utworzono pliku .exe: ${e.message}`);
      }
    }
    // sumy kontrolne wynikowych plików (do podania odbiorcy) + opcjonalny plik <patch>.sha256
    let patchHashes;
    let exeHashes;
    let checksumFile;
    try {
      ctx.progress({ stage: 'hash', label: 'Liczenie sum kontrolnych patcha…', overall: 0.99 }, true);
      patchHashes = await C.hashFile(outFile, ['crc32', 'md5', 'sha1', 'sha256'], { ctx });
      if (exeFile) exeHashes = await C.hashFile(exeFile, ['crc32', 'md5', 'sha1', 'sha256'], { ctx });
      ctx.log('info', `Suma SHA-256 patcha: ${patchHashes.sha256}`);
      if (opt.writeChecksumFile) {
        const lines = [{ rel: path.basename(outFile), hashes: patchHashes }];
        if (exeFile && exeHashes) lines.push({ rel: path.basename(exeFile), hashes: exeHashes });
        checksumFile = outFile.replace(/\.(xdp|hdp)$/i, '') + '.sha256';
        await fsp.writeFile(checksumFile, C.formatList(lines, 'sha256', 'gnu'), 'utf8');
        ctx.log('info', `Plik z sumami: ${checksumFile}`);
      }
    } catch (e) {
      if (e.cancelled) throw e;
      ctx.log('warn', `Nie obliczono sum patcha: ${e.message}`);
    }
    return {
      ok: true,
      outFile,
      patchSize: st.size,
      patchHashes,
      ...(exeHashes ? { exeHashes } : {}),
      ...(checksumFile ? { checksumFile } : {}),
      checksumAlgos: algos,
      counts,
      rootFolder,
      keepLayout: usesV3,
      pair: !!a.pair,
      engine: opt.engine === 'hdiffpatch' && counts.delta > 0 ? 'hdiffpatch' : 'xdelta3',
      ...(rawHdiffPath ? { rawHdiff: rawHdiffPath, rawLayout: a.pair ? 'pair' : opt.rawLayout } : {}),
      ...(rawHdiffError ? { rawHdiffError } : {}),
      ...(rawKeyFile ? { rawKey: rawKeyFile } : {}),
      ...(exeFile ? { exeFile } : {}),
      ...(exeError ? { exeError } : {}),
      ...(lock ? { locked: true, original: L.describe(lock) } : {}),
      files: report_files,
      durationMs: Date.now() - started,
    };
  } finally {
    await U.removeDir(work);
  }
}

module.exports = { analyzeForUi, run, DEFAULT_IGNORE, normOptions };
