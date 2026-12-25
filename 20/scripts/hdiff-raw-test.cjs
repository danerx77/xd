'use strict';
/**
 * (1.14.0) Test „czystego” HDiffPatch: wynik „same pliki .hdiff” (bez .xdp), natywna różnica folderów, VCDIFF, stosowanie folderu .hdiff, opis delty.
 * Wymaga hdiffz + hpatchz (node scripts/get-hdiffpatch.cjs; na Linuksie: --platform linux64). Nie wymaga xdelta3.
 *   node scripts/hdiff-raw-test.cjs
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');
const core = require('../electron/core/index.cjs');

const T = fs.mkdtempSync(path.join(os.tmpdir(), 'hdiff-raw-'));
const mk = (p, c) => {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, c);
};
const same = (a, b) => assert.ok(fs.readFileSync(a).equals(fs.readFileSync(b)), `różne pliki: ${a} / ${b}`);
let n = 0;
const ok = (m) => console.log(`  ok  - ${m}`, ++n && '');

(async () => {
  const big = Buffer.alloc(200000);
  for (let i = 0; i < big.length; i++) big[i] = (i * 7 + (i % 13)) & 255;
  const big2 = Buffer.from(big);
  big2[5000] = 1;
  big2[100000] = 9;
  mk(`${T}/orig/game/data/a.bin`, big);
  mk(`${T}/orig/game/data/b.txt`, 'hello world\n'.repeat(100));
  mk(`${T}/orig/game/same.txt`, 'same');
  mk(`${T}/mod/data/a.bin`, big2);
  mk(`${T}/mod/data/b.txt`, 'hello world\n'.repeat(100) + 'extra\n');
  mk(`${T}/mod/same.txt`, 'same');
  mk(`${T}/mod/data/new.txt`, 'brand new file');
  const ctx = core.createContext({});
  const run = (outFile, options, mod = `${T}/mod`, orig = `${T}/orig/game`) => core.build.run({ modifiedDir: mod, originalDir: orig, outFile, options }, ctx);

  console.log('— same pliki .hdiff: układ „files”');
  let r = await run(`${T}/o1/patch.xdp`, { engine: 'hdiffpatch', output: 'hdiff', rawLayout: 'files' });
  assert.ok(r.ok && r.rawOnly && r.rawLayout === 'files');
  assert.ok(!fs.existsSync(`${T}/o1/patch.xdp`), 'nie powinno powstać .xdp');
  assert.ok(fs.existsSync(`${T}/o1/patch-hdiff/data/a.bin.hdiff`) && fs.existsSync(`${T}/o1/patch-hdiff/data/new.txt.hdiff`));
  assert.ok(!fs.existsSync(`${T}/o1/patch-hdiff/same.txt.hdiff`), 'plik bez zmian pominięty');
  assert.ok(r.counts.delta === 2 && r.counts.added === 1 && r.counts.identical === 1);
  ok('powstają same .hdiff (bez .xdp), pliki bez zmian pominięte, nowy plik = skompresowana kopia');
  const insp = await core.rawhdiff.inspectAny(`${T}/o1/patch-hdiff`);
  assert.ok(insp.kind === 'folder' && insp.count === 3);
  ok('inspectAny(folder) – liczba plików .hdiff');
  const a1 = await core.rawhdiff.applyFolder({ deltaDir: `${T}/o1/patch-hdiff`, originalDir: `${T}/orig/game`, output: `${T}/res1`, ctx });
  assert.ok(a1.applied === 2 && a1.added === 1 && a1.failed === 0 && a1.skipped === 0);
  same(`${T}/res1/data/a.bin`, `${T}/mod/data/a.bin`);
  same(`${T}/res1/data/b.txt`, `${T}/mod/data/b.txt`);
  same(`${T}/res1/data/new.txt`, `${T}/mod/data/new.txt`);
  ok('applyFolder: wynik bajt-w-bajt jak folder zmodyfikowany');
  const bad = await core.rawhdiff.applyFolder({ deltaDir: `${T}/o1/patch-hdiff`, originalDir: `${T}/mod`, output: `${T}/res1b`, ctx });
  assert.ok(bad.skipped >= 1, 'zła wersja oryginału ma być pominięta');
  ok('applyFolder: zła wersja oryginału (rozmiar) pominięta');

  console.log('— same pliki .hdiff: natywna różnica folderów (jeden plik HDIFF19)');
  r = await run(`${T}/o2/patch.xdp`, { engine: 'hdiffpatch', output: 'hdiff', rawLayout: 'dir' });
  assert.ok(r.ok && r.rawLayout === 'dir' && r.outFile.endsWith('patch.hdiff') && !fs.existsSync(`${T}/o2/patch.xdp`));
  const m = await core.rawhdiff.inspectAny(r.outFile);
  assert.ok(m.isDir && m.type === 'DirHDiff' && m.needsOldDir);
  const b2 = await core.hdiffpatch.applyRaw({ oldFile: `${T}/orig/game`, diffFile: r.outFile, output: `${T}/res2`, ctx });
  assert.ok(b2.isDir && b2.files === 4);
  for (const f of ['data/a.bin', 'data/b.txt', 'data/new.txt', 'same.txt']) same(`${T}/res2/${f}`, `${T}/mod/${f}`);
  ok('jeden plik .hdiff z całym folderem → applyRaw odtwarza folder');
  await assert.rejects(() => core.hdiffpatch.applyRaw({ oldFile: `${T}/orig/game/same.txt`, diffFile: r.outFile, output: `${T}/resX`, ctx }), /FOLDER/);
  ok('delta folderów + oryginał-plik = czytelny błąd');

  console.log('— para plików, VCDIFF / bsdiff4');
  for (const fmt of ['sd', 'wd', 'std', 'vcd', 'bsd']) {
    r = await run(`${T}/o3/${fmt}.xdp`, { engine: 'hdiffpatch', output: 'hdiff', hdiff: { format: fmt } }, `${T}/mod/data/a.bin`, `${T}/orig/game/data/a.bin`);
    assert.ok(r.ok && r.rawLayout === 'pair' && r.outFile.endsWith(`${fmt}.hdiff`), fmt);
    const c = await core.hdiffpatch.applyRaw({ oldFile: `${T}/orig/game/data/a.bin`, diffFile: r.outFile, output: `${T}/res3-${fmt}.bin`, ctx });
    same(`${T}/res3-${fmt}.bin`, `${T}/mod/data/a.bin`);
    assert.ok(c.sha256 && c.kind);
  }
  ok('format sd / wd / std / vcd / bsd: delta → odtworzony plik identyczny');

  console.log('— .xdp + .hdiff');
  r = await run(`${T}/o4/p.xdp`, { engine: 'hdiffpatch', output: 'both', rawLayout: 'dir' });
  assert.ok(r.ok && fs.existsSync(`${T}/o4/p.xdp`) && r.rawHdiff.endsWith('p.hdiff') && fs.existsSync(r.rawHdiff));
  r = await run(`${T}/o5/p.xdp`, { engine: 'hdiffpatch', rawHdiff: true });
  assert.ok(r.ok && fs.existsSync(`${T}/o5/p-hdiff/data/a.bin.hdiff`), 'stara opcja rawHdiff = „both”');
  r = await run(`${T}/o6/p.xdp`, { engine: 'hdiffpatch' });
  assert.ok(r.ok && fs.existsSync(`${T}/o6/p.xdp`) && !r.rawHdiff && !fs.existsSync(`${T}/o6/p-hdiff`));
  ok('both (+dir), stare rawHdiff, sam .xdp bez plików .hdiff');

  console.log('— (1.15.0) same .hdiff w rodzajach „tylko zmodyfikowane pliki” i „oryginał inny”');
  r = await core.build.run({ modifiedDir: `${T}/mod`, outFile: `${T}/s1/p.xdp`, options: { engine: 'hdiffpatch', output: 'hdiff', standalone: true } }, ctx);
  assert.ok(r.ok && r.rawOnly && !fs.existsSync(`${T}/s1/p.xdp`) && fs.existsSync(`${T}/s1/p-hdiff/data/a.bin.hdiff`) && r.counts.added === 4);
  const sa = await core.rawhdiff.applyFolder({ deltaDir: `${T}/s1/p-hdiff`, originalDir: '', output: `${T}/sres`, ctx });
  assert.ok(sa.failed === 0 && sa.files === 4);
  same(`${T}/sres/data/a.bin`, `${T}/mod/data/a.bin`);
  same(`${T}/sres/same.txt`, `${T}/mod/same.txt`);
  ok('tylko zmodyfikowane pliki → same .hdiff → zastosowanie bez oryginału (bajt-w-bajt)');
  r = await core.build.run({ modifiedDir: `${T}/mod/data/a.bin`, outFile: `${T}/s2/p.xdp`, options: { engine: 'hdiffpatch', output: 'hdiff', standalone: true } }, ctx);
  assert.ok(r.ok && r.outFile.endsWith('p.hdiff') && fs.statSync(r.outFile).isFile());
  ok('pojedynczy plik w trybie „bez oryginału” → <nazwa>.hdiff');
  r = await core.build.run({ modifiedDir: `${T}/mod`, outFile: `${T}/s3/p.xdp`, options: { engine: 'hdiffpatch', output: 'both', standalone: true } }, ctx);
  assert.ok(r.ok && fs.existsSync(`${T}/s3/p.xdp`) && fs.existsSync(`${T}/s3/p-hdiff/same.txt.hdiff`) && fs.existsSync(`${T}/s3/p-hdiff/data/new.txt.hdiff`));
  ok('tylko zmodyfikowane pliki → .xdp + .hdiff (skompresowane kopie)');

  // oryginał inny: dwa niezależne pliki a i b (z różnych folderów)
  mk(`${T}/ka/a.bin`, Buffer.alloc(3000, 3));
  mk(`${T}/kb/b.bin`, Buffer.alloc(4000, 5));
  mk(`${T}/kother/o.bin`, Buffer.alloc(100, 7));
  const lockOpts = (require_, output = 'hdiff') => ({ engine: 'hdiffpatch', output, makeLocked: true, lockPaths: [`${T}/ka/a.bin`, `${T}/kb/b.bin`], lockRequire: require_ });
  r = await core.build.run({ modifiedDir: `${T}/mod`, originalDir: `${T}/ka/a.bin`, outFile: `${T}/l1/p.xdp`, options: lockOpts('any') }, ctx);
  assert.ok(r.ok && r.rawOnly && r.locked && r.original.fileCount === 2 && r.original.require === 'any' && fs.existsSync(`${T}/l1/p-hdiff/_original.lock.json`));
  ok('oryginał inny (a, b) → same .hdiff + klucz _original.lock.json (warunek „którykolwiek”)');
  const key = await core.rawhdiff.readLockSidecar(`${T}/l1/p-hdiff`);
  const verify = (rootPath) => {
    const isFile = fs.statSync(rootPath).isFile();
    return require('../electron/core/lock.cjs').verify(key, { dir: isFile ? path.dirname(rootPath) : rootPath, file: isFile ? rootPath : null }, { ctx });
  };
  assert.ok((await verify(`${T}/ka/a.bin`)).ok && (await verify(`${T}/kb/b.bin`)).ok, 'wystarczy a albo b');
  assert.ok(!(await verify(`${T}/kother/o.bin`)).ok, 'obcy plik odrzucony');
  ok('lock.verify (any): wystarczy a albo b, obcy plik odrzucony');
  await assert.rejects(() => core.rawhdiff.applyFolder({ deltaDir: `${T}/l1/p-hdiff`, originalDir: '', output: `${T}/lres0`, ctx }), /klucz oryginału/);
  await assert.rejects(() => core.rawhdiff.applyFolder({ deltaDir: `${T}/l1/p-hdiff`, originalDir: `${T}/kother/o.bin`, output: `${T}/lres0`, ctx }), /warunku/);
  const lres = await core.rawhdiff.applyFolder({ deltaDir: `${T}/l1/p-hdiff`, originalDir: `${T}/kb/b.bin`, output: `${T}/lres`, ctx });
  assert.ok(lres.failed === 0 && lres.files === 4);
  same(`${T}/lres/data/a.bin`, `${T}/mod/data/a.bin`);
  ok('applyFolder z kluczem: bez oryginału / zły oryginał → błąd; plik b → wynik bajt-w-bajt');
  assert.ok((await core.rawhdiff.checkKey({ deltaPath: `${T}/l1/p-hdiff`, originalPath: `${T}/ka/a.bin`, ctx })));
  assert.strictEqual(await core.rawhdiff.checkKey({ deltaPath: `${T}/o1/patch-hdiff`, originalPath: '', ctx }), null);
  ok('checkKey: z kluczem → klucz, bez klucza → null');
  r = await core.build.run({ modifiedDir: `${T}/mod`, originalDir: `${T}/ka/a.bin`, outFile: `${T}/l2/p.xdp`, options: lockOpts('all', 'both') }, ctx);
  assert.ok(r.ok && r.locked && fs.existsSync(`${T}/l2/p.xdp`) && fs.existsSync(`${T}/l2/p-hdiff/_original.lock.json`) && r.original.require === 'all');
  const pa = await core.apply.verifyOriginal({ patchFile: `${T}/l2/p.xdp`, rootDir: `${T}/ka` }, ctx);
  assert.ok(pa && pa.kind === 'lock' && pa.ok === false, 'warunek „wszystkie”: sam folder a nie wystarcza');
  mk(`${T}/kboth/a.bin`, Buffer.alloc(3000, 3));
  mk(`${T}/kboth/b.bin`, Buffer.alloc(4000, 5));
  const pb = await core.apply.verifyOriginal({ patchFile: `${T}/l2/p.xdp`, rootDir: `${T}/kboth` }, ctx);
  assert.ok(pb.ok === true && pb.kind === 'lock');
  ok('.xdp + .hdiff z kluczem „wszystkie”: jeden plik nie wystarcza, folder z obydwoma tak');
  r = await core.build.run({ modifiedDir: `${T}/mod`, originalDir: `${T}/ka/a.bin`, outFile: `${T}/l3/p.xdp`, options: lockOpts('any', 'xdp') }, ctx);
  const pc = await core.apply.verifyOriginal({ patchFile: `${T}/l3/p.xdp`, rootDir: `${T}/kb/b.bin` }, ctx);
  assert.ok(pc.ok === true && /którykolwiek/.test(pc.message));
  ok('.xdp z kluczem „którykolwiek”: wystarczy sam plik b');

  console.log('— błędy');
  await assert.rejects(() => run(`${T}/e/p.xdp`, { engine: 'xdelta3', output: 'hdiff' }), /HDiffPatch/);
  await assert.rejects(() => run(`${T}/e/p.xdp`, { engine: 'hdiffpatch', output: 'hdiff', makeLocked: true }, `${T}/mod`, ''), /oryginał/i);
  await assert.rejects(() => core.hdiffpatch.inspect(`${T}/orig/game/same.txt`), /nie jest plik/);
  ok('hdiff przy xdelta3 / klucz bez oryginału / zwykły plik zamiast .hdiff → czytelne błędy');

  fs.rmSync(T, { recursive: true, force: true });
  console.log(`\nWSZYSTKIE TESTY .hdiff OK (${n} grup)`);
})().catch((e) => {
  console.error('BŁĄD TESTU:', e);
  process.exit(1);
});
