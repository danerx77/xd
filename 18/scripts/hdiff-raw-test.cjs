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

  console.log('— błędy');
  await assert.rejects(() => run(`${T}/e/p.xdp`, { engine: 'xdelta3', output: 'hdiff' }), /HDiffPatch/);
  await assert.rejects(() => run(`${T}/e/p.xdp`, { engine: 'hdiffpatch', output: 'hdiff', standalone: true }), /delt/);
  await assert.rejects(() => core.hdiffpatch.inspect(`${T}/orig/game/same.txt`), /nie jest plik/);
  ok('hdiff przy xdelta3 / bez delt / zwykły plik zamiast .hdiff → czytelne błędy');

  fs.rmSync(T, { recursive: true, force: true });
  console.log(`\nWSZYSTKIE TESTY .hdiff OK (${n} grup)`);
})().catch((e) => {
  console.error('BŁĄD TESTU:', e);
  process.exit(1);
});
