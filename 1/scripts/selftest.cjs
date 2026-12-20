'use strict';
/**
 * Test rdzenia bez Electrona:  node scripts/selftest.cjs
 * Wymaga xdelta3 (bin/xdelta3[.exe], PATH lub XDELTA3_PATH).
 * Tworzy tymczasowe drzewo "gry", wersję zmodyfikowaną (inna struktura nadrzędna), buduje patch,
 * stosuje go (tryb folder i w miejscu) i sprawdza zgodność bajt-w-bajt.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const core = require('../electron/core/index.cjs');

const assert = (c, m) => {
  if (!c) throw new Error('TEST FAIL: ' + m);
  console.log('  ok  -', m);
};
const rnd = (n, seed) => {
  const b = Buffer.alloc(n);
  let s = seed;
  for (let i = 0; i < n; i++) {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    b[i] = s >> 16;
  }
  return b;
};
const w = (p, buf) => (fs.mkdirSync(path.dirname(p), { recursive: true }), fs.writeFileSync(p, buf));
const sha = (p) => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');

(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'xdp-test-'));
  const orig = path.join(tmp, 'Gra');
  const mod = path.join(tmp, 'Moje Zmiany', 'Gra'); // dodatkowy poziom nad "Gra"
  const logs = [];
  const mk = () => core.createContext({ onLog: (l) => logs.push(l), onProgress: () => {} });

  // oryginał
  const a = rnd(300000, 1);
  const b = rnd(120000, 2);
  w(path.join(orig, 'data', 'maps', 'level1.bin'), a);
  w(path.join(orig, 'data', 'maps', 'level2.bin'), rnd(1000, 9));
  w(path.join(orig, 'data', 'textures', 'level1.bin'), b); // ta sama nazwa w innym folderze!
  w(path.join(orig, 'readme.txt'), Buffer.from('hello world'));
  // zmodyfikowane
  const a2 = Buffer.from(a);
  a2.fill(7, 1000, 1200);
  w(path.join(mod, 'data', 'maps', 'level1.bin'), a2);
  w(path.join(mod, 'data', 'maps', 'level2.bin'), rnd(1000, 9)); // identyczny
  w(path.join(mod, 'data', 'newfile.dat'), rnd(5000, 5)); // nowy
  w(path.join(mod, 'readme.txt'), Buffer.from('hello brave new world'));

  console.log('> analiza');
  const an = await core.build.analyze({ modifiedDir: path.join(tmp, 'Moje Zmiany'), originalDir: orig }, mk());
  const row = (r) => an.rows.find((x) => x.rel.endsWith(r));
  assert(row('maps/level1.bin').origRel === 'data/maps/level1.bin', 'dopasowanie po ogonie ścieżki (Gra/ przesunięcie)');
  assert(an.counts.new === 1, 'jeden plik nowy');
  assert(row('newfile.dat').storePath === 'data/newfile.dat', 'nowy plik mapowany wg przesunięcia');

  console.log('> budowanie');
  const outFile = path.join(tmp, 'out', 'test.xdp');
  const br = await core.build.run({ modifiedDir: mod, originalDir: orig, outFile, name: 'Test', options: { level: 6 } }, mk());
  assert(br.ok && fs.existsSync(outFile), 'patch zapisany');
  assert(br.counts.delta === 2 && br.counts.added === 1 && br.counts.identical === 1, `liczniki: ${JSON.stringify(br.counts)}`);

  console.log('> inspekcja');
  const info = await core.apply.inspect(outFile);
  assert(info.fileCount === 3, 'patch ma 3 pliki');

  console.log('> stosowanie (nowy folder)');
  const outDir = path.join(tmp, 'wynik');
  const ar = await core.apply.run({ patchFile: outFile, rootDir: orig, outDir, mode: 'folder' }, mk());
  assert(ar.ok && ar.counts.patched === 2 && ar.counts.added === 1, `liczniki: ${JSON.stringify(ar.counts)}`);
  assert(sha(path.join(outDir, 'data/maps/level1.bin')) === sha(path.join(mod, 'data/maps/level1.bin')), 'level1.bin zgodny bajt-w-bajt');
  assert(sha(path.join(outDir, 'readme.txt')) === sha(path.join(mod, 'readme.txt')), 'readme.txt zgodny');
  assert(fs.existsSync(path.join(outDir, 'data/newfile.dat')), 'nowy plik w poprawnym miejscu');
  assert(!fs.existsSync(path.join(outDir, 'data/textures')), 'niezmienione pliki nie są kopiowane');

  console.log('> stosowanie z innym poziomem folderu głównego (wskazano podfolder data/)');
  const sub = await core.apply.analyze({ patchFile: outFile, rootDir: path.join(orig, 'data') }, mk());
  assert(sub.rows.filter((r) => r.status === 'suffix').length >= 1, 'dopasowanie po ogonie przy podfolderze');

  console.log('> stosowanie w miejscu + kopia zapasowa');
  const copy = path.join(tmp, 'Gra-kopia');
  fs.cpSync(orig, copy, { recursive: true });
  const ip = await core.apply.run({ patchFile: outFile, rootDir: copy, mode: 'inplace', backup: true }, mk());
  assert(ip.ok && ip.backupDir && fs.existsSync(path.join(ip.backupDir, 'readme.txt')), 'backup utworzony');
  assert(sha(path.join(copy, 'readme.txt')) === sha(path.join(mod, 'readme.txt')), 'plik załatany w miejscu');

  console.log('> ponowne zastosowanie (już załatane)');
  const again = await core.apply.run({ patchFile: outFile, rootDir: copy, mode: 'inplace' }, mk());
  assert(again.counts.already === 2, 'wykryto "już załatane"');

  console.log('> zła wersja pliku');
  w(path.join(copy, 'data/maps/level1.bin'), rnd(5000, 77));
  fs.rmSync(path.join(copy, '_xdp_backup'), { recursive: true, force: true });
  const bad = await core.apply.run({ patchFile: outFile, rootDir: copy, mode: 'inplace' }, mk());
  assert(bad.counts.mismatch === 1, 'wykryto niezgodną sumę');

  fs.rmSync(tmp, { recursive: true, force: true });
  console.log('\nWSZYSTKIE TESTY OK');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
