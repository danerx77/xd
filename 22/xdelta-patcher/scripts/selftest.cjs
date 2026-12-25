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

const patchfileManifest = async (f) => {
  const pp = await require('../electron/core/patchfile.cjs').openPatch(f);
  try {
    return pp.manifest;
  } finally {
    pp.close();
  }
};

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

  console.log('> nowy folder + kopia zapasowa nadpisywanego pliku wyniku (1.17.0)');
  fs.writeFileSync(path.join(outDir, 'readme.txt'), 'stary plik uzytkownika');
  const ar2 = await core.apply.run({ patchFile: outFile, rootDir: orig, outDir, mode: 'folder', backup: true }, mk());
  assert(ar2.ok && ar2.backupDir && ar2.backupDir.startsWith(path.join(outDir, '_xdp_backup')), `kopia zapasowa w folderze wyjściowym: ${ar2.backupDir}`);
  assert(fs.readFileSync(path.join(ar2.backupDir, 'readme.txt'), 'utf8') === 'stary plik uzytkownika', 'nadpisany plik wyniku zachowany w kopii');
  assert(sha(path.join(outDir, 'readme.txt')) === sha(path.join(mod, 'readme.txt')), 'plik wyniku nadpisany poprawną wersją');
  const ar3 = await core.apply.run({ patchFile: outFile, rootDir: orig, outDir, mode: 'folder', backup: true }, mk());
  assert(ar3.ok && !ar3.backupDir, 'identyczne pliki wyniku nie trafiają do kopii zapasowej');
  const ar4 = await core.apply.run({ patchFile: outFile, rootDir: orig, outDir, mode: 'folder', backup: false }, mk());
  assert(ar4.ok && !ar4.backupDir, 'backup:false – bez kopii zapasowej');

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

  console.log('> wykrywanie plików bez zmian w analizie');
  assert(row('maps/level2.bin').identical === true && row('maps/level1.bin').identical === false, 'flaga identical w podglądzie');
  assert(an.identicalCount === 1, 'identicalCount = 1');

  console.log('> patch z plikami bez zmian + folder główny');
  const out2 = path.join(tmp, 'out2', 'full.xdp');
  const b2 = await core.build.run(
    { modifiedDir: mod, originalDir: orig, outFile: out2, name: 'Full', options: { includeIdentical: true, includeRootFolder: true } },
    mk()
  );
  assert(b2.ok && b2.counts.identical === 1 && b2.counts.identicalIncluded === 1, `liczniki: ${JSON.stringify(b2.counts)}`);
  assert(b2.rootFolder === 'Gra', 'rootFolder = nazwa wskazanego folderu');
  const info2 = await core.apply.inspect(out2);
  assert(info2.fileCount === 4 && info2.identicalCount === 1 && info2.rootFolder === 'Gra' && info2.version === 4, 'manifest v4: 4 pliki, 1 identical, rootFolder');
  const outDir2 = path.join(tmp, 'wynik2');
  const a2r = await core.apply.run({ patchFile: out2, rootDir: orig, outDir: outDir2, mode: 'folder' }, mk());
  assert(a2r.ok && a2r.outDir === path.join(outDir2, 'Gra'), 'wynik w folderze <wyjście>/<folder główny>');
  assert(a2r.counts.patched === 2 && a2r.counts.added === 1 && a2r.counts.already === 1, `liczniki: ${JSON.stringify(a2r.counts)}`);
  assert(sha(path.join(outDir2, 'Gra/data/maps/level2.bin')) === sha(path.join(mod, 'data/maps/level2.bin')), 'plik bez zmian skopiowany do wyniku');
  assert(sha(path.join(outDir2, 'Gra/data/maps/level1.bin')) === sha(path.join(mod, 'data/maps/level1.bin')), 'delta zastosowana w folderze głównym');
  const outDir3 = path.join(tmp, 'wynik3');
  const a3r = await core.apply.run({ patchFile: out2, rootDir: orig, outDir: outDir3, mode: 'folder', useRootFolder: false }, mk());
  assert(a3r.outDir === outDir3 && fs.existsSync(path.join(outDir3, 'data/maps/level2.bin')), 'opcja wyłączenia folderu głównego');
  // plik bez zmian odtwarzany z patcha, gdy w folderze głównym ma inną zawartość
  const copy2 = path.join(tmp, 'Gra-kopia2');
  fs.cpSync(orig, copy2, { recursive: true });
  w(path.join(copy2, 'data/maps/level2.bin'), rnd(1000, 123));
  const rr = await core.apply.run({ patchFile: out2, rootDir: copy2, mode: 'inplace', backup: false }, mk());
  assert(sha(path.join(copy2, 'data/maps/level2.bin')) === sha(path.join(mod, 'data/maps/level2.bin')), 'plik z patcha zastąpił zmienioną wersję');
  // patch zbudowany z wyłączoną strukturą i bez nowych opcji nadal ma format v1 (zgodność wstecz)
  const outV1 = path.join(tmp, 'out-v1', 'v1.xdp');
  await core.build.run({ modifiedDir: mod, originalDir: orig, outFile: outV1, options: { keepLayout: false } }, mk());
  assert((await core.apply.inspect(outV1)).version === 4 && !(await core.apply.inspect(outV1)).hasLayout, 'keepLayout=false: bez outPath, format v4');
  assert(info.version === 4, 'domyślnie patch ma format v4 (sumy dodatkowe + outPath)');

  console.log('> struktura folderu zmodyfikowanego (romfs + exefs) – patch v3');
  // oryginał = zawartość romfs (korzeń: bin/…), folder zmodyfikowany ma romfs/ i exefs/
  const gOrig = path.join(tmp, 'oryginal-romfs');
  const gMod = path.join(tmp, 'PLAPL 1.0.0');
  const g1 = rnd(200000, 31);
  const g1b = Buffer.from(g1);
  g1b.fill(9, 500, 700);
  w(path.join(gOrig, 'bin', 'appli', 'battle', 'a_eng.arc'), g1);
  w(path.join(gOrig, 'bin', 'appli', 'boot', 'same.arc'), rnd(3000, 32));
  w(path.join(gMod, 'romfs', 'bin', 'appli', 'battle', 'a_eng.arc'), g1b);
  w(path.join(gMod, 'romfs', 'bin', 'appli', 'boot', 'same.arc'), rnd(3000, 32));
  w(path.join(gMod, 'exefs', 'main.npdm'), rnd(4000, 33));
  const gOut = path.join(tmp, 'g', 'layout.xdp');
  const gb = await core.build.run(
    { modifiedDir: gMod, originalDir: gOrig, outFile: gOut, name: 'Layout', options: { includeIdentical: true, includeRootFolder: true } },
    mk()
  );
  assert(gb.ok && gb.counts.delta === 1 && gb.counts.added === 1 && gb.counts.identical === 1, `liczniki: ${JSON.stringify(gb.counts)}`);
  const gi = await core.apply.inspect(gOut);
  assert(gi.version === 4 && gi.hasLayout && gi.layoutTop.join(',') === 'exefs,romfs', `manifest v3, foldery: ${gi.layoutTop}`);
  const gRes = path.join(tmp, 'g-wynik');
  const ga = await core.apply.run({ patchFile: gOut, rootDir: gOrig, outDir: gRes, mode: 'folder' }, mk());
  assert(ga.ok && ga.outDir === path.join(gRes, 'PLAPL 1.0.0'), 'wynik w <wyjście>/PLAPL 1.0.0');
  assert(sha(path.join(gRes, 'PLAPL 1.0.0/romfs/bin/appli/battle/a_eng.arc')) === sha(path.join(gMod, 'romfs/bin/appli/battle/a_eng.arc')), 'romfs/ zachowany, delta zastosowana');
  assert(fs.existsSync(path.join(gRes, 'PLAPL 1.0.0/romfs/bin/appli/boot/same.arc')), 'plik bez zmian też w romfs/');
  assert(fs.existsSync(path.join(gRes, 'PLAPL 1.0.0/exefs/main.npdm')), 'exefs/ zachowany');
  assert(!fs.existsSync(path.join(gRes, 'PLAPL 1.0.0/bin')), 'brak „zjedzonego” folderu: nie ma bin/ obok romfs/');
  // bez struktury (opcja wyłączona w UI) – zachowanie jak dawniej
  const gRes2 = path.join(tmp, 'g-wynik2');
  const ga2 = await core.apply.run({ patchFile: gOut, rootDir: gOrig, outDir: gRes2, mode: 'folder', useLayout: false, useRootFolder: false }, mk());
  assert(ga2.ok && fs.existsSync(path.join(gRes2, 'bin/appli/battle/a_eng.arc')), 'useLayout=false → ścieżki wg folderu głównego');
  // w miejscu: pliki trafiają tam, gdzie leży oryginał (bez romfs/)
  const gCopy = path.join(tmp, 'oryginal-kopia');
  fs.cpSync(gOrig, gCopy, { recursive: true });
  const gi2 = await core.apply.run({ patchFile: gOut, rootDir: gCopy, mode: 'inplace', backup: false }, mk());
  assert(gi2.ok && sha(path.join(gCopy, 'bin/appli/battle/a_eng.arc')) === sha(path.join(gMod, 'romfs/bin/appli/battle/a_eng.arc')), 'tryb „w miejscu” ignoruje strukturę z patcha');
  // wyłączenie struktury przy budowie → patch w formacie sprzed v3
  const gOut2 = path.join(tmp, 'g', 'nolayout.xdp');
  await core.build.run({ modifiedDir: gMod, originalDir: gOrig, outFile: gOut2, options: { keepLayout: false } }, mk());
  const gi3 = await core.apply.inspect(gOut2);
  assert(!gi3.hasLayout, 'keepLayout=false → brak outPath');

  // ---- tryb pary plików (1.4.0): dowolny typ → dowolny typ, np. 1.txt → 1.jpg ----
  console.log('> para plików (.txt → .jpg)');
  const pOrig = path.join(tmp, 'pair', 'orig', '1.txt');
  const pMod = path.join(tmp, 'pair', 'mod', '1.jpg');
  w(pOrig, Buffer.from('1'));
  const jpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), rnd(20000, 11), Buffer.from([0xff, 0xd9])]);
  w(pMod, jpg);
  const pAn = await core.build.analyze({ modifiedDir: pMod, originalDir: pOrig }, mk());
  assert(pAn.pair === true && pAn.rows.length === 1 && pAn.rows[0].renamed === true, 'analiza: para plików z inną nazwą/rozszerzeniem');
  let mixedErr = '';
  try {
    await core.build.analyze({ modifiedDir: pMod, originalDir: path.join(tmp, 'pair', 'orig') }, mk());
  } catch (e) {
    mixedErr = e.message;
  }
  assert(/albo dwa foldery, albo dwa pliki/.test(mixedErr), 'plik + folder jest odrzucane czytelnym błędem');
  // wzorzec samodzielnego patchera: sztuczny „program” (do testu liczy się tylko układ bajtów)
  const stub = path.join(tmp, 'fake-stub.exe');
  const stubBytes = Buffer.concat([Buffer.from('MZ'), rnd(7000, 21)]);
  w(stub, stubBytes);
  process.env.XDP_LITE_STUB = stub;
  const pOut = path.join(tmp, 'pair', 'out', 'para.xdp');
  const pb = await core.build.run({ modifiedDir: pMod, originalDir: pOrig, outFile: pOut, options: { makeExe: true } }, mk());
  assert(pb.ok && pb.pair === true && pb.counts.delta === 1, `patch pary zbudowany (${JSON.stringify(pb.counts)})`);
  const pInfo = await core.apply.inspect(pOut);
  assert(pInfo.files[0].path === '1.txt' && pInfo.files[0].outPath === '1.jpg', 'patch: path = oryginał (1.txt), outPath = wynik (1.jpg)');
  const pRoot = path.join(tmp, 'pair', 'root');
  w(path.join(pRoot, '1.txt'), Buffer.from('1'));
  const pRes = await core.apply.run({ patchFile: pOut, rootDir: pRoot, outDir: path.join(tmp, 'pair', 'wynik'), mode: 'folder' }, mk());
  assert(pRes.ok && sha(path.join(tmp, 'pair', 'wynik', '1.jpg')) === sha(pMod), 'po zastosowaniu powstaje 1.jpg identyczny z docelowym');

  console.log('> samodzielny patcher .exe');
  assert(pb.exeFile && pb.exeFile === path.join(tmp, 'pair', 'out', 'para.exe') && fs.existsSync(pb.exeFile), 'build.run(makeExe) tworzy para.exe obok .xdp');
  const xdpBytes = fs.readFileSync(pOut);
  const exeBytes = fs.readFileSync(pb.exeFile);
  assert(exeBytes.length === stubBytes.length + xdpBytes.length + 16, 'rozmiar = stub + patch + stopka 16 B');
  assert(exeBytes.subarray(0, stubBytes.length).equals(stubBytes), 'początek pliku to niezmieniony stub (program)');
  assert(exeBytes.subarray(exeBytes.length - 8).toString('ascii') === 'XDPEXE01', 'stopka kończy się znacznikiem XDPEXE01');
  const foot = await core.exe.readFooter(pb.exeFile);
  assert(foot && foot.stubLen === stubBytes.length && foot.payloadLen === xdpBytes.length, 'readFooter zwraca długości stuba i patcha');
  assert((await core.exe.readFooter(stub)) === null, 'zwykły plik bez patcha → brak stopki');
  const back = path.join(tmp, 'pair', 'back.xdp');
  await core.exe.extractPayload(pb.exeFile, back);
  assert(fs.readFileSync(back).equals(xdpBytes), 'extractPayload oddaje dokładnie ten sam patch');
  // użycie gotowego .exe jako stuba nie dubluje patchów (stary patch jest odcinany)
  const reExe = path.join(tmp, 'pair', 'again.exe');
  await core.exe.makeExe({ patchFile: gOut, outFile: reExe, stub: pb.exeFile });
  const f2 = await core.exe.readFooter(reExe);
  assert(f2.stubLen === stubBytes.length && f2.payloadLen === fs.statSync(gOut).size, 'makeExe na stubie z patchem: stary patch odcięty');
  delete process.env.XDP_LITE_STUB;

  // ---- 3. rodzaj patcha: PLIK WYKONAWCZY .exe z weryfikacją oryginału (1.10.0) ----
  console.log('> plik wykonawczy .exe z weryfikacją oryginału (3. rodzaj patcha)');
  const lkDir = path.join(tmp, 'lock');
  const kOut = path.join(lkDir, 'patch.xdp');
  await core.build.run({ modifiedDir: mod, originalDir: orig, outFile: kOut, name: 'Lock', options: { level: 6 } }, mk());
  const L_lOut = path.join(lkDir, 'auto.xdp');
  process.env.XDP_LITE_STUB = stub;
  const L_lb = await core.build.run({ modifiedDir: mod, originalDir: orig, outFile: L_lOut, options: { makeLocked: true, makeExe: true } }, mk());
  assert(L_lb.ok && L_lb.locked === true && !L_lb.exeFile && !L_lb.exeError && fs.existsSync(L_lOut) && !fs.existsSync(path.join(lkDir, 'auto.exe')), 'build.run(makeLocked) tworzy TYLKO .xdp – żadnego .exe (nawet przy makeExe)');
  assert((await core.exe.readFooter(L_lOut)) === null, '.xdp 3. rodzaju nie ma stopki .exe');
  assert(L_lb.original && L_lb.original.method === 'sha256' && L_lb.original.fileCount >= 2 && L_lb.original.rootType === 'folder', 'wynik budowy opisuje oryginał (sha256, folder, ≥ 2 pliki)');
  // opis oryginału leży w manifeście .xdp (v5); plik .exe z opisem (XDPEXE03) to już tylko format zgodności wstecznej – robimy go ręcznie
  const L_scan = await require('../electron/core/lock.cjs').scan({ originalPath: orig, method: 'sha256' });
  delete L_scan.require; // (1.16.0) „stary” opis sprzed 1.15.0 (bez pola require) – test sprawdza zachowanie legacy: pojedynczy plik = którykolwiek wpis
  delete L_scan.minMatch;
  const lExe = path.join(lkDir, 'stary-z-opisem.exe');
  await core.exe.makeExe({ patchFile: L_lOut, outFile: lExe, stub, lock: L_scan });
  const L_lBytes = fs.readFileSync(lExe);
  const L_lXdp = fs.readFileSync(L_lOut);
  const L_lf = await core.exe.readFooter(lExe);
  assert(L_lBytes.subarray(L_lBytes.length - 8).toString('ascii') === 'XDPEXE03', 'stopka pliku wykonawczego kończy się znacznikiem XDPEXE03');
  assert(L_lf.locked && L_lf.stubLen === stubBytes.length && L_lf.payloadLen === L_lXdp.length && L_lf.lockLen > 0, 'readFooter: stub, długość patcha i długość opisu oryginału');
  assert(L_lBytes.length === L_lf.stubLen + L_lf.payloadLen + L_lf.lockLen + 8 + 16, 'rozmiar = stub + patch + opis oryginału + int64 + stopka 16 B');
  assert(L_lBytes.subarray(L_lf.stubLen, L_lf.stubLen + L_lf.payloadLen).equals(L_lXdp), 'patch wewnątrz .exe jest bajt-w-bajt jak .xdp');
  const L_lk = await core.exe.readLock(lExe);
  const L_lkEntry = L_lk.files.find((f) => f.path === 'data/maps/level1.bin');
  assert(L_lk.kind === 'xdp-original' && L_lkEntry && L_lkEntry.sha256 === sha(path.join(orig, 'data/maps/level1.bin')) && L_lkEntry.size === fs.statSync(path.join(orig, 'data/maps/level1.bin')).size, 'opis oryginału: ścieżka, rozmiar i SHA-256 pliku z oryginału');
  assert((await core.exe.readLock(pb.exeFile)) === null, 'zwykły samodzielny .exe nie ma opisu oryginału');
  const L_li = await core.apply.inspect(lExe);
  assert(L_li.locked === true && L_li.embedded === true && L_li.original && L_li.original.fileCount === L_lk.files.length && L_li.original.method === 'sha256', 'inspect: locked + opis oryginału, patch wbudowany');
  assert(!/klucz/i.test(JSON.stringify(L_li)), 'inspect nie wspomina o kluczu');
  const L_lv = await core.apply.verifyPatch({ patchFile: lExe }, mk());
  assert(L_lv.ok && L_lv.embedded, 'verifyPatch(plik wykonawczy): integralność wbudowanego patcha');
  const L_lph = await core.apply.patchHashes({ patchFile: lExe }, mk());
  assert(L_lph.payloadSize === L_lXdp.length && L_lph.payloadHashes && L_lph.payloadHashes.sha256 === sha(L_lOut), 'patchHashes: suma wbudowanego patcha = suma .xdp');
  // ---- ten sam opis w manifeście .xdp (1.10.0+): to jest właściwy 3. rodzaj patcha ----
  const L_xi = await core.apply.inspect(L_lOut);
  assert(L_xi.locked === true && L_xi.lockInManifest === true && L_xi.embedded === false && L_xi.original.fileCount === L_lk.files.length, 'inspect(.xdp): opis oryginału w manifeście (lockInManifest), nie .exe');
  assert(L_xi.requiresOriginal === true && L_xi.standalone === false, 'inspect(.xdp): wymaga oryginału, nie jest „samowystarczalny”');
  assert(!/klucz/i.test(JSON.stringify(L_xi)), 'inspect(.xdp) nie wspomina o kluczu');
  const L_xRes = path.join(tmp, 'lock-xdp-wynik');
  const L_xa = await core.apply.run({ patchFile: L_lOut, rootDir: orig, outDir: L_xRes, mode: 'folder' }, mk());
  assert(L_xa.ok && L_xa.originalCheck && L_xa.originalCheck.ok, '.xdp + zgodny oryginał → patch zastosowany (originalCheck.ok)');
  assert(sha(path.join(L_xRes, 'data/maps/level1.bin')) === sha(path.join(mod, 'data/maps/level1.bin')), '.xdp (3. rodzaj): wynik = plik zmodyfikowany (bajt-w-bajt)');
  // oryginał „inny” – dowolny plik niezwiązany ze zmodyfikowanymi też może być kluczem, ale TYLKO ten opisany w patchu
  const L_anyOrig = path.join(tmp, 'lock-dowolny-orig', 'skrot.lnk');
  w(L_anyOrig, rnd(2048, 4242));
  const L_anyOut = path.join(lkDir, 'dowolny.xdp');
  const L_anyB = await core.build.run({ modifiedDir: mod, originalDir: L_anyOrig, outFile: L_anyOut, options: { makeLocked: true } }, mk());
  assert(L_anyB.ok && L_anyB.original.rootType === 'file' && !L_anyB.exeFile, 'oryginał inny (dowolny plik, nie związany ze zmodyfikowanymi) → patch .xdp bez .exe');
  const L_anyRun = await core.apply.run({ patchFile: L_anyOut, rootDir: L_anyOrig, outDir: path.join(tmp, 'lock-dowolny-wynik'), mode: 'folder' }, mk());
  assert(L_anyRun.ok && sha(path.join(tmp, 'lock-dowolny-wynik', 'data/maps/level1.bin')) === sha(path.join(mod, 'data/maps/level1.bin')), 'dowolny plik jako oryginał → patch rozpakowuje zmodyfikowane pliki');
  let L_anyErr = '';
  try {
    await core.apply.run({ patchFile: L_anyOut, rootDir: orig, outDir: path.join(tmp, 'lock-dowolny-zly'), mode: 'folder' }, mk());
  } catch (e) {
    L_anyErr = e.message;
  }
  assert(/nie jest zgodny|nie spełnia warunku/.test(L_anyErr), 'inny oryginał niż opisany w patchu → odrzucony');
  // dobry oryginał → patch działa (przez plik wykonawczy w starym formacie XDPEXE03)
  const L_lRes = path.join(tmp, 'lock-wynik');
  const L_la = await core.apply.run({ patchFile: lExe, rootDir: orig, outDir: L_lRes, mode: 'folder' }, mk());
  assert(L_la.ok && L_la.originalCheck && L_la.originalCheck.ok && L_la.originalCheck.verified === L_lk.files.length, 'oryginał zgodny → patch zastosowany, wynik zawiera originalCheck');
  assert(sha(path.join(L_lRes, 'data/maps/level1.bin')) === sha(path.join(mod, 'data/maps/level1.bin')), 'wynik przez plik wykonawczy = plik zmodyfikowany (bajt-w-bajt)');
  // oryginał inaczej ułożony (wyższy poziom zagnieżdżenia) nadal jest rozpoznawany po strukturze
  const L_nest = path.join(tmp, 'lock-zagniezdzony', 'Gra');
  fs.cpSync(orig, L_nest, { recursive: true });
  const L_ln = await core.apply.analyze({ patchFile: lExe, rootDir: path.dirname(L_nest) }, mk());
  assert(L_ln.originalCheck.ok, 'oryginał w głębszym folderze: dopasowanie po „ogonie” ścieżki działa też w weryfikacji');
  // zły oryginał (jeden bajt zmieniony) → bramka blokuje, nic nie jest zapisane
  const L_lkBad = path.join(tmp, 'lock-zly-orig');
  fs.cpSync(orig, L_lkBad, { recursive: true });
  const L_badFile = path.join(L_lkBad, 'data/maps/level1.bin');
  const L_bb = fs.readFileSync(L_badFile);
  L_bb[10] ^= 0xff;
  fs.writeFileSync(L_badFile, L_bb);
  const L_lBadOut = path.join(tmp, 'lock-zly-wynik');
  let L_lErr = '';
  try {
    await core.apply.run({ patchFile: lExe, rootDir: L_lkBad, outDir: L_lBadOut, mode: 'folder' }, mk());
  } catch (e) {
    L_lErr = e.message;
  }
  assert(/nie jest zgodny|nie spełnia warunku/.test(L_lErr) && /level1\.bin/.test(L_lErr) && !/klucz/i.test(L_lErr), 'zły oryginał → czytelny błąd z nazwą pliku (bez słowa „klucz”)');
  assert(!fs.existsSync(L_lBadOut) || fs.readdirSync(L_lBadOut).length === 0, 'zły oryginał → żaden plik nie został zapisany');
  const L_lbA = await core.apply.analyze({ patchFile: lExe, rootDir: L_lkBad }, mk());
  assert(L_lbA.originalCheck && L_lbA.originalCheck.ok === false && L_lbA.originalCheck.problems.some((x) => x.path === 'data/maps/level1.bin' && x.reason === 'hash'), 'analyze: originalCheck.ok=false i wskazany plik (reason=hash)');
  // „Ignoruj niezgodność” (force) NIE omija weryfikacji oryginału
  let L_forceErr = '';
  try {
    await core.apply.run({ patchFile: lExe, rootDir: L_lkBad, outDir: L_lBadOut, mode: 'folder', force: true }, mk());
  } catch (e) {
    L_forceErr = e.message;
  }
  assert(/nie jest zgodny|nie spełnia warunku/.test(L_forceErr), 'force nie omija weryfikacji oryginału');
  // brak pliku w oryginale
  const L_miss = path.join(tmp, 'lock-brak');
  fs.cpSync(orig, L_miss, { recursive: true });
  const rmAll = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const f = path.join(d, e.name);
      if (e.isDirectory()) rmAll(f);
      else if (e.name.toLowerCase() === 'level1.bin') fs.rmSync(f);
    }
  };
  rmAll(L_miss);
  const L_lmA = await core.apply.analyze({ patchFile: lExe, rootDir: L_miss }, mk());
  assert(!L_lmA.originalCheck.ok && L_lmA.originalCheck.problems.some((x) => x.reason === 'missing'), 'brak pliku w oryginale → reason=missing');
  // bez wskazania oryginału
  let L_noRootErr = '';
  try {
    await core.apply.run({ patchFile: lExe, outDir: path.join(tmp, 'lock-bez'), mode: 'folder' }, mk());
  } catch (e) {
    L_noRootErr = e.message;
  }
  assert(/wymaga wskazania oryginału/.test(L_noRootErr), 'brak oryginału → „wymaga wskazania oryginału”');
  // oryginał = pojedynczy plik: właściwy plik przechodzi, obcy jest odrzucany
  const L_lOne = path.join(orig, 'data', 'maps', 'level1.bin');
  const L_lOneA = await core.apply.analyze({ patchFile: lExe, rootDir: L_lOne }, mk());
  assert(L_lOneA.originalCheck.ok && L_lOneA.originalCheck.rootIsFile && L_lOneA.originalCheck.checked === 1, 'oryginał = jeden plik: pasuje do wpisu z listy');
  const L_lOneRun = await core.apply.run({ patchFile: lExe, rootDir: L_lOne, outDir: path.join(tmp, 'lock-plik'), mode: 'folder' }, mk());
  assert(L_lOneRun.counts.patched + L_lOneRun.counts.added >= 1 && L_lOneRun.counts.failed === 0 && sha(path.join(tmp, 'lock-plik', 'data/maps/level1.bin')) === sha(path.join(mod, 'data/maps/level1.bin')), 'oryginał = jeden plik: patch zastosowany');
  const L_alien = path.join(tmp, 'obcy', 'level1.bin');
  w(L_alien, rnd(3000, 77));
  let L_alienErr = '';
  try {
    await core.apply.run({ patchFile: lExe, rootDir: L_alien, outDir: path.join(tmp, 'lock-obcy'), mode: 'folder' }, mk());
  } catch (e) {
    L_alienErr = e.message;
  }
  assert(/nie jest zgodny|nie spełnia warunku/.test(L_alienErr), 'obcy plik o tej samej nazwie → odrzucony');
  const L_renamedOne = path.join(tmp, 'lock-ren', 'zupelnie-inna-nazwa.dat');
  fs.mkdirSync(path.dirname(L_renamedOne), { recursive: true });
  fs.copyFileSync(L_lOne, L_renamedOne);
  const L_lrA = await core.apply.analyze({ patchFile: lExe, rootDir: L_renamedOne }, mk());
  assert(L_lrA.originalCheck.ok, 'przemianowany plik oryginału jest rozpoznany po rozmiarze i sumie');
  // metoda „rozmiar” (szybko)
  const L_sOut = path.join(lkDir, 'rozmiar.xdp');
  const L_sb = await core.build.run({ modifiedDir: mod, originalDir: orig, outFile: L_sOut, options: { makeLocked: true, lockMethod: 'size' } }, mk());
  assert(L_sb.ok && L_sb.original.method === 'size', 'lockMethod=size zapisany w opisie');
  const L_sk = (await core.apply.inspect(L_sOut)).original;
  assert(L_sk.method === 'size' && L_sb.original.method === 'size', 'opis (size) zapisany w manifeście .xdp');
  const L_sameSize = path.join(tmp, 'lock-ten-sam-rozmiar');
  fs.cpSync(L_lkBad, L_sameSize, { recursive: true }); // zmieniony bajt, ten sam rozmiar
  const L_sA = await core.apply.analyze({ patchFile: L_sOut, rootDir: L_sameSize }, mk());
  assert(L_sA.originalCheck.ok && L_sA.originalCheck.method === 'size', 'metoda „rozmiar”: ten sam rozmiar przechodzi weryfikację');
  fs.appendFileSync(path.join(L_sameSize, 'data/maps/level1.bin'), Buffer.from([1]));
  const L_sB = await core.apply.analyze({ patchFile: L_sOut, rootDir: L_sameSize }, mk());
  assert(!L_sB.originalCheck.ok && L_sB.originalCheck.problems.some((x) => x.reason === 'size'), 'metoda „rozmiar”: inny rozmiar nie przechodzi (reason=size)');
  // para plików: oryginał = plik
  const L_pLockOut = path.join(tmp, 'pair', 'out', 'para-lock.xdp');
  const L_pl = await core.build.run({ modifiedDir: pMod, originalDir: pOrig, outFile: L_pLockOut, options: { makeLocked: true } }, mk());
  assert(L_pl.ok && L_pl.locked && L_pl.original.rootType === 'file' && L_pl.original.fileCount === 1, 'para plików + makeLocked: oryginał = plik (rootType=file, 1 wpis)');
  const L_plA = await core.apply.analyze({ patchFile: L_pLockOut, rootDir: pOrig }, mk());
  assert(L_plA.originalCheck.ok && L_plA.originalCheck.rootIsFile, 'para plików: właściwy plik przechodzi weryfikację');
  // przekształcenia pliku wykonawczego
  const L_lBack = path.join(lkDir, 'back.xdp');
  await core.exe.extractPayload(lExe, L_lBack);
  assert(fs.readFileSync(L_lBack).equals(L_lXdp), 'extractPayload(plik wykonawczy) oddaje dokładnie patch .xdp (bez opisu oryginału)');
  const L_unlocked = path.join(lkDir, 'bez-blokady.exe');
  await core.exe.makeExe({ patchFile: lExe, outFile: L_unlocked, stub });
  const uf = await core.exe.readFooter(L_unlocked);
  assert(!uf.locked && uf.payloadLen === L_lXdp.length && (await core.exe.readLock(L_unlocked)) === null, 'makeExe z pliku wykonawczego jako źródła: lista oryginału odcięta');
  const L_relocked = path.join(lkDir, 'ponownie.exe');
  await core.exe.makeExe({ patchFile: L_lOut, outFile: L_relocked, stub: lExe, lock: L_lk });
  const rf = await core.exe.readFooter(L_relocked);
  assert(rf.locked && rf.stubLen === stubBytes.length, 'plik wykonawczy użyty jako stub: poprzedni patch i lista odcięte');
  // „Bez oryginału” + makeLocked → ostrzeżenie (nie ma czego porównywać)
  const L_soloOut = path.join(lkDir, 'solo.xdp');
  let L_soErr = '';
  try {
    await core.build.run({ modifiedDir: mod, outFile: L_soloOut, options: { standalone: true, makeLocked: true } }, mk());
  } catch (e) {
    L_soErr = e.message;
  }
  assert(/Wskaż oryginał/.test(L_soErr) && !fs.existsSync(L_soloOut), '3. rodzaj bez wskazanego oryginału → czytelny błąd, patch nie powstaje');
  // dawny format XDPEXE02 (klucz z 1.8–1.9) – czytelny błąd, bez wspominania o kluczu w UI-owych polach
  const L_oldKey = path.join(lkDir, 'stary.exe');
  const L_oldPayload = Buffer.from('{"kind":"xdp-key"}');
  const L_oldFoot = Buffer.alloc(16);
  L_oldFoot.writeBigUInt64LE(BigInt(L_oldPayload.length), 0);
  L_oldFoot.write('XDPEXE02', 8, 'ascii');
  fs.writeFileSync(L_oldKey, Buffer.concat([stubBytes, L_oldPayload, L_oldFoot]));
  let L_oldErr = '';
  try {
    await core.apply.inspect(L_oldKey);
  } catch (e) {
    L_oldErr = e.message;
  }
  assert(/starszej wersji/.test(L_oldErr), 'stary plik XDPEXE02 → komunikat o starszej wersji');
  delete process.env.XDP_LITE_STUB;

  // ---- (1.9.0) oryginał = POJEDYNCZY PLIK (nie tylko folder) dla wszystkich rodzajów patcha ----
  console.log('> oryginał jako pojedynczy plik (delta .xdp, plik wykonawczy .exe, samodzielny .exe, w miejscu, para plików)');
  const oneFile = path.join(orig, 'data', 'maps', 'level1.bin');
  const modOne = path.join(mod, 'data', 'maps', 'level1.bin');
  const fa = await core.apply.analyze({ patchFile: kOut, rootDir: oneFile }, mk());
  assert(fa.rootIsFile === true && fa.rootCount === 1, 'analyze: plik zamiast folderu (rootIsFile, 1 plik)');
  const faRow = fa.rows.find((r) => r.path === 'data/maps/level1.bin');
  assert(faRow && faRow.status !== 'missing' && faRow.status !== 'ambiguous', 'analyze: wpis level1.bin dopasowany do wskazanego pliku');
  assert(fa.rows.filter((r) => r.type === 'delta' && r.status === 'missing').length === fa.rows.filter((r) => r.type === 'delta').length - 1, 'analyze: pozostałe delty → „brak źródła” (nie ma dla nich pliku)');
  const fOut = path.join(tmp, 'plik-wynik');
  const fr = await core.apply.run({ patchFile: kOut, rootDir: oneFile, outDir: fOut, mode: 'folder' }, mk());
  assert(fr.rootIsFile === true && fr.counts.patched === 1 && fr.counts.failed === 0, 'run (.xdp): załatany 1 plik, bez błędów');
  assert(sha(path.join(fOut, 'data', 'maps', 'level1.bin')) === sha(modOne), 'run (.xdp, plik): wynik bajt-w-bajt jak plik zmodyfikowany');
  // ten sam plik przez plik wykonawczy .exe z weryfikacją oryginału (patch w środku)
  const fkOut = path.join(tmp, 'plik-wynik-wyk');
  const fk = await core.apply.run({ patchFile: lExe, rootDir: oneFile, outDir: fkOut, mode: 'folder' }, mk());
  assert(fk.counts.patched + fk.counts.added >= 1 && fk.counts.failed === 0 && fk.originalCheck.ok && sha(path.join(fkOut, 'data', 'maps', 'level1.bin')) === sha(modOne), 'run (plik wykonawczy .exe, plik): jak zwykły .xdp');
  // ten sam plik przez samodzielny .exe (patch w środku)
  const fExe = path.join(tmp, 'plik-samodzielny.exe');
  await core.exe.makeExe({ patchFile: kOut, outFile: fExe, stub });
  const feOut = path.join(tmp, 'plik-wynik-exe');
  const fe = await core.apply.run({ patchFile: fExe, rootDir: oneFile, outDir: feOut, mode: 'folder' }, mk());
  assert(fe.counts.patched === 1 && sha(path.join(feOut, 'data', 'maps', 'level1.bin')) === sha(modOne), 'run (samodzielny .exe, plik): jak zwykły .xdp');
  // plik przemianowany – dopasowanie po sumie SHA-256
  const renamed = path.join(tmp, 'zmieniona-nazwa', 'cos-innego.dat');
  fs.mkdirSync(path.dirname(renamed), { recursive: true });
  fs.copyFileSync(oneFile, renamed);
  const frn = await core.apply.run({ patchFile: kOut, rootDir: renamed, outDir: path.join(tmp, 'plik-wynik-ren'), mode: 'folder' }, mk());
  assert(frn.counts.patched === 1 && sha(path.join(tmp, 'plik-wynik-ren', 'data', 'maps', 'level1.bin')) === sha(modOne), 'plik z inną nazwą → dopasowany po sumie SHA-256');
  // tryb „w miejscu” + kopia zapasowa obok pliku
  const ipDir = path.join(tmp, 'plik-wmiejscu');
  const ipFile = path.join(ipDir, 'level1.bin');
  fs.mkdirSync(ipDir, { recursive: true });
  fs.copyFileSync(oneFile, ipFile);
  const fip = await core.apply.run({ patchFile: kOut, rootDir: ipFile, mode: 'inplace', backup: true }, mk());
  assert(fip.counts.patched === 1 && sha(ipFile) === sha(modOne), 'w miejscu (plik): oryginał zastąpiony wersją zmodyfikowaną');
  assert(fip.backupDir && fs.existsSync(path.join(fip.backupDir, 'level1.bin')) && sha(path.join(fip.backupDir, 'level1.bin')) === sha(oneFile), 'w miejscu (plik): kopia zapasowa oryginału w _xdp_backup obok pliku');
  // wynik w folderze samego pliku = nadpisanie oryginału → czytelny błąd, oryginał nietknięty
  const guardDir = path.join(tmp, 'plik-straznik');
  const guardFile = path.join(guardDir, 'level1.bin');
  fs.mkdirSync(guardDir, { recursive: true });
  fs.copyFileSync(oneFile, guardFile);
  const guardSha = sha(guardFile);
  const fg = await core.apply.run({ patchFile: kOut, rootDir: guardFile, outDir: guardDir, mode: 'folder', useLayout: false }, mk());
  assert(fg.counts.failed >= 1 && sha(guardFile) === guardSha, 'wynik nadpisałby oryginał (folder pliku) → błąd, oryginał nietknięty');
  // obcy plik – żaden wpis nie pasuje (patch ma kilka delt, więc brak „jedynego wpisu”)
  const foreign = path.join(tmp, 'obcy', 'obcy.bin');
  w(foreign, rnd(4000, 123));
  const fa2 = await core.apply.analyze({ patchFile: kOut, rootDir: foreign }, mk());
  assert(fa2.rows.filter((r) => r.type === 'delta' && r.status !== 'missing').length === 0, 'obcy plik → żaden wpis patcha nie jest dopasowany');
  // para plików: 1.txt → 1.jpg stosowana na pojedynczym pliku o dowolnej nazwie
  const pdir = path.join(tmp, 'para-plikow');
  const pA = path.join(pdir, 'a', '1.txt');
  const pB = path.join(pdir, 'b', '1.jpg');
  w(pA, rnd(30000, 31));
  w(pB, Buffer.concat([rnd(30000, 31).subarray(0, 20000), rnd(5000, 32)]));
  const pX = path.join(pdir, 'para.xdp');
  await core.build.run({ modifiedDir: pB, originalDir: pA, outFile: pX }, mk());
  const pIn = path.join(pdir, 'inne-imie.bin');
  fs.copyFileSync(pA, pIn);
  const pr = await core.apply.run({ patchFile: pX, rootDir: pIn, outDir: path.join(pdir, 'wynik'), mode: 'folder' }, mk());
  assert(pr.counts.patched === 1 && sha(path.join(pdir, 'wynik', '1.jpg')) === sha(pB), 'para plików: plik o innej nazwie + patch → wynik 1.jpg bajt-w-bajt');
  // folder jako oryginał nadal działa tak samo (regresja)
  const fd = await core.apply.run({ patchFile: kOut, rootDir: orig, outDir: path.join(tmp, 'plik-regresja'), mode: 'folder' }, mk());
  assert(fd.rootIsFile === false && fd.ok, 'folder jako oryginał działa jak dotąd (rootIsFile=false)');

  // ---- sumy kontrolne, integralność, patch czytany z .exe bez %TEMP% (1.5.0) ----
  console.log('> sumy kontrolne (CRC-32, MD5, SHA-1, SHA-256, SHA-512)');
  const C = core.checksum;
  const vec = C.hashBuffer(Buffer.from('123456789'), C.ALL);
  assert(vec.crc32 === 'cbf43926', 'CRC-32("123456789") = cbf43926');
  assert(C.hashBuffer(Buffer.from('abc'), ['md5']).md5 === '900150983cd24fb0d6963f7d28e17f72', 'MD5("abc")');
  assert(C.hashBuffer(Buffer.from('abc'), ['sha1']).sha1 === 'a9993e364706816aba3e25717850c26c9cd0d89d', 'SHA-1("abc")');
  assert(C.detectAlgo('CBF43926') === 'crc32' && C.detectAlgo(vec.md5) === 'md5' && C.detectAlgo(vec.sha1) === 'sha1' && C.detectAlgo(vec.sha256) === 'sha256' && C.detectAlgo(vec.sha512) === 'sha512', 'algorytm rozpoznawany po długości sumy');
  assert(C.detectAlgo('xyz') === null && C.detectAlgo('abcd') === null, 'zła suma → brak algorytmu');
  assert(C.normHex('0xCB:F4:39:26') === 'cbf43926', 'normalizacja zapisu „0x…” i „AA:BB:…”');
  assert(C.matchHash(' CBF43926 ', vec).matched === true && C.matchHash('cbf43927', vec).matched === false, 'porównanie wpisanej sumy');
  const sumDir = path.join(tmp, 'sumy');
  w(path.join(sumDir, 'a.bin'), rnd(5000, 31));
  w(path.join(sumDir, 'pod', 'b ze spacją.txt'), Buffer.from('zażółć gęślą jaźń'));
  const comp = await C.compute({ paths: [sumDir], algos: ['crc32', 'md5', 'sha1', 'sha256', 'sha512'] }, mk());
  assert(comp.rows.length === 2 && comp.rows.every((r) => r.hashes.sha512.length === 128), 'compute: folder → 2 pliki, 5 algorytmów');
  assert(comp.rows.find((r) => r.rel.endsWith('a.bin')).hashes.sha256 === sha(path.join(sumDir, 'a.bin')), 'compute: SHA-256 zgodny z crypto');
  for (const fmt of ['gnu', 'bsd', 'sfv']) {
    const lf = path.join(tmp, `lista-${fmt}.txt`);
    await C.saveList({ rows: comp.rows.map((r) => ({ ...r, rel: r.rel.replace(/^sumy\//, '') })), algo: 'sha256', format: fmt, outFile: lf });
    const vr = await C.verifyList({ listFile: lf, baseDir: sumDir }, mk());
    assert(vr.ok && vr.counts.ok === 2, `lista sum (${fmt}): zapis i weryfikacja – wszystko zgodne`);
  }
  const lfGnu = path.join(tmp, 'lista-gnu.txt');
  fs.appendFileSync(path.join(sumDir, 'a.bin'), 'x');
  fs.rmSync(path.join(sumDir, 'pod', 'b ze spacją.txt'));
  const vr2 = await C.verifyList({ listFile: lfGnu, baseDir: sumDir }, mk());
  assert(!vr2.ok && vr2.counts.mismatch === 1 && vr2.counts.missing === 1, 'lista sum: wykrywa zmieniony i brakujący plik');
  const one = await C.verifyOne({ file: path.join(sumDir, 'a.bin'), expected: vec.crc32 }, mk());
  assert(one.matched === false && one.algo === 'crc32', 'verifyOne: niezgodna suma CRC-32');

  console.log('> patch v4: dodatkowe sumy, integralność, brak %TEMP%');
  const v4 = await patchfileManifest(gOut);
  const delta4 = v4.files.find((f) => f.type === 'delta');
  assert(v4.version === 4 && v4.checksums.algorithms.join() === 'crc32,md5,sha1,sha256', 'manifest v4: algorytmy crc32,md5,sha1,sha256');
  assert(delta4.sourceHashes.crc32 && delta4.targetHashes.md5 && delta4.targetHashes.sha1 && delta4.entrySha256, 'wpis delta: sourceHashes/targetHashes/entrySha256');
  const gInfo = await core.apply.inspect(gOut);
  assert(gInfo.checksums.join() === 'crc32,md5,sha1,sha256' && gInfo.entryHashes, 'inspect: lista algorytmów i entryHashes');
  const vp = await core.apply.verifyPatch({ patchFile: gOut }, mk());
  assert(vp.ok && vp.checked === 3 && vp.bad === 0, 'verifyPatch: patch nienaruszony');
  const gBytes = fs.readFileSync(gOut);
  const dEntry = await (async () => {
    const pp = await require('../electron/core/patchfile.cjs').openPatch(gOut);
    try {
      const rs = await pp.openStream(delta4.entry);
      const ch = [];
      for await (const c of rs) ch.push(c);
      return Buffer.concat(ch);
    } finally {
      pp.close();
    }
  })();
  const at = gBytes.indexOf(dEntry);
  assert(at > 0, 'delta znaleziona w pliku .xdp (store)');
  const broken = Buffer.from(gBytes);
  broken[at + Math.floor(dEntry.length / 2)] ^= 0xff;
  const gBroken = path.join(tmp, 'g', 'uszkodzony.xdp');
  fs.writeFileSync(gBroken, broken);
  const vb = await core.apply.verifyPatch({ patchFile: gBroken }, mk());
  assert(!vb.ok && vb.bad === 1, 'verifyPatch: wykrywa uszkodzony bajt w delcie (CRC-32 + SHA-256)');
  const ph = await core.apply.patchHashes({ patchFile: gOut }, mk());
  assert(ph.hashes.sha256 === sha(gOut) && ph.hashes.crc32.length === 8, 'patchHashes: sumy pliku .xdp');
  assert(fs.existsSync(gOut.replace(/\.xdp$/, '.sha256')) && /\*gra\.xdp|\*[^\n]+\.xdp/.test(fs.readFileSync(gOut.replace(/\.xdp$/, '.sha256'), 'utf8')), 'obok patcha zapisany plik z sumami .sha256');
  // .exe czytany w miejscu
  const tmpBefore = fs.readdirSync(os.tmpdir()).filter((n) => /^xdp-embedded|XDeltaPatcherLite-embedded/.test(n)).length;
  const exeInfo = await core.apply.inspect(pb.exeFile);
  assert(exeInfo.embedded === true && exeInfo.pair === true && exeInfo.files[0].outPath === '1.jpg', 'inspect(.exe): patch czytany bezpośrednio z pliku .exe');
  const exeVp = await core.apply.verifyPatch({ patchFile: pb.exeFile }, mk());
  assert(exeVp.ok && exeVp.embedded, 'verifyPatch(.exe): integralność wbudowanego patcha');
  const exeOut = path.join(tmp, 'pair', 'wynik-exe');
  const exeRun = await core.apply.run({ patchFile: pb.exeFile, rootDir: pRoot, outDir: exeOut, mode: 'folder' }, mk());
  assert(exeRun.ok && sha(path.join(exeOut, '1.jpg')) === sha(pMod), 'apply.run z samego .exe → 1.jpg w wskazanym folderze');
  assert(exeRun.verifiedWritten === true && exeRun.files[0].hashes.crc32 && exeRun.files[0].hashes.md5 && exeRun.files[0].hashes.sha1, 'wynik zweryfikowany z dysku wszystkimi sumami (hashes w raporcie)');
  assert(fs.readdirSync(os.tmpdir()).filter((n) => /^xdp-embedded|XDeltaPatcherLite-embedded/.test(n)).length === tmpBefore, 'nic nie wypakowano do %TEMP%');
  const exeHash = await core.apply.patchHashes({ patchFile: pb.exeFile }, mk());
  assert(exeHash.payloadHashes && exeHash.payloadHashes.sha256 === sha(pOut), 'patchHashes(.exe): osobno suma wbudowanego patcha');
  // makeExe z innego .exe (bierze tylko wbudowany patch)
  const exe2 = path.join(tmp, 'pair', 'z-exe.exe');
  process.env.XDP_LITE_STUB = stub;
  await core.exe.makeExe({ patchFile: pb.exeFile, outFile: exe2 });
  delete process.env.XDP_LITE_STUB;
  const f3 = await core.exe.readFooter(exe2);
  assert(f3 && f3.payloadLen === fs.statSync(pOut).size, 'makeExe(źródło = .exe) kopiuje tylko wbudowany patch');
  // niezgodna dodatkowa suma źródła → zła wersja
  const bad4 = JSON.parse(JSON.stringify(v4));
  assert(bad4.files.length === 3, 'manifest wczytany do testu zgodności sum');
  const noExtras = path.join(tmp, 'g', 'bez-dodatkowych.xdp');
  await core.build.run({ modifiedDir: gMod, originalDir: gOrig, outFile: noExtras, options: { checksums: [] } }, mk());
  const neInfo = await core.apply.inspect(noExtras);
  assert(neInfo.checksums.join() === 'sha256', 'checksums: [] → tylko SHA-256 (jak w starszych wersjach)');
  const neRes = await core.apply.run({ patchFile: noExtras, rootDir: gOrig, outDir: path.join(tmp, 'g-bez'), mode: 'folder' }, mk());
  assert(neRes.ok, 'patch bez dodatkowych sum też się stosuje');

  // ---- patch „tylko zmodyfikowane pliki” (bez oryginału, 1.6.0) ----
  console.log('> patch tylko ze zmodyfikowanych plików (bez oryginału)');
  const sMod = path.join(tmp, 'solo', 'Mod');
  w(path.join(sMod, 'romfs', 'a.bin'), rnd(40000, 11));
  w(path.join(sMod, 'romfs', 'sub', 'b.txt'), Buffer.from('b'.repeat(5000)));
  w(path.join(sMod, 'exefs', 'main.npdm'), rnd(900, 12));
  const sOut = path.join(tmp, 'solo', 'solo.xdp');
  const sb = await core.build.run({ modifiedDir: sMod, originalDir: '', outFile: sOut, options: { standalone: true, includeRootFolder: true } }, mk());
  assert(sb.ok && sb.counts.added === 3 && sb.counts.delta === 0, `budowa bez oryginału: ${JSON.stringify(sb.counts)}`);
  const sInfo = await core.apply.inspect(sOut);
  assert(sInfo.requiresOriginal === false && sInfo.standalone === true && sInfo.deltaCount === 0, 'inspect: patch NIE wymaga oryginału');
  assert(sInfo.hasLayout && sInfo.layoutTop.join() === 'exefs,romfs', 'struktura folderu zapisana (romfs, exefs)');
  const sMan = await patchfileManifest(sOut);
  assert(sMan.standalone === true && sMan.requiresOriginal === false, 'manifest: standalone=true, requiresOriginal=false');
  const sVp = await core.apply.verifyPatch({ patchFile: sOut }, mk());
  assert(sVp.ok && sVp.checked === 3, 'verifyPatch (wpisy deflate)');
  const sRes = path.join(tmp, 'solo', 'wynik');
  const sr = await core.apply.run({ patchFile: sOut, rootDir: '', outDir: sRes, mode: 'folder' }, mk());
  assert(sr.ok && sr.counts.added === 3, 'stosowanie BEZ folderu głównego');
  for (const f of ['romfs/a.bin', 'romfs/sub/b.txt', 'exefs/main.npdm']) assert(sha(path.join(sRes, 'Mod', f)) === sha(path.join(sMod, f)), `bajt-w-bajt: ${f}`);
  const sPlain = path.join(tmp, 'solo', 'plain.xdp');
  await core.build.run({ modifiedDir: sMod, originalDir: '', outFile: sPlain, options: { standalone: true, includeRootFolder: false } }, mk());
  assert(fs.statSync(sPlain).size < 40000 + 900 + 5000, 'wpisy skompresowane (patch mniejszy niż suma plików)');
  // patch z deltami: wykrycie, że potrzebuje oryginału, i czytelny błąd bez folderu głównego
  const dInfo = await core.apply.inspect(outFile);
  assert(dInfo.requiresOriginal === true && dInfo.standalone === false, 'inspect: zwykły patch (delty) WYMAGA oryginału');
  let noRootErr = '';
  try {
    await core.apply.run({ patchFile: outFile, rootDir: '', outDir: path.join(tmp, 'solo', 'x'), mode: 'folder' }, mk());
  } catch (e) {
    noRootErr = e.message;
  }
  assert(/folder główny/i.test(noRootErr), 'patch z deltami bez folderu głównego → czytelny błąd');
  // pojedynczy plik bez oryginału
  const sOne = path.join(tmp, 'solo', 'one.xdp');
  await core.build.run({ modifiedDir: path.join(sMod, 'exefs', 'main.npdm'), originalDir: '', outFile: sOne, options: { standalone: true } }, mk());
  const oRes = path.join(tmp, 'solo', 'one-out');
  const orr = await core.apply.run({ patchFile: sOne, rootDir: '', outDir: oRes, mode: 'folder' }, mk());
  assert(orr.ok && sha(path.join(oRes, 'main.npdm')) === sha(path.join(sMod, 'exefs', 'main.npdm')), 'pojedynczy plik bez oryginału');
  // w miejscu: folder docelowy = folder główny
  const sTarget = path.join(tmp, 'solo', 'target');
  w(path.join(sTarget, 'romfs', 'a.bin'), Buffer.from('stary'));
  const sip = await core.apply.run({ patchFile: sPlain, rootDir: sTarget, mode: 'inplace' }, mk());
  assert(sip.ok && sha(path.join(sTarget, 'romfs', 'a.bin')) === sha(path.join(sMod, 'romfs', 'a.bin')) && sip.backupDir, 'tryb „w miejscu” dla patcha bez oryginału + kopia zapasowa');

  // ---- skrypty budowania (regresje z błędów zgłoszonych przez użytkowników) ----
  // ---- (1.11.0) kompresja pełnych kopii (deflate) i poziom 0 ----
  console.log('> kompresja patcha (deflate dla pełnych kopii, poziom 0 = bez kompresji)');
  const cmpMod = path.join(tmp, 'cmp-mod');
  const cmpOrig = path.join(tmp, 'cmp-orig');
  w(path.join(cmpOrig, 'a.txt'), Buffer.from('stary plik\n'));
  w(path.join(cmpMod, 'a.txt'), Buffer.from('nowy plik\n'));
  w(path.join(cmpMod, 'duzy-tekst.txt'), Buffer.from('powtarzalny tekst patcha 1234567890\n'.repeat(4000))); // ~140 kB, silnie kompresowalny
  const cmpOut6 = path.join(tmp, 'cmp-6.xdp');
  const cmpOut0 = path.join(tmp, 'cmp-0.xdp');
  const c6 = await core.build.run({ modifiedDir: cmpMod, originalDir: cmpOrig, outFile: cmpOut6, options: { level: 6 } }, mk());
  const c0 = await core.build.run({ modifiedDir: cmpMod, originalDir: cmpOrig, outFile: cmpOut0, options: { level: 0 } }, mk());
  assert(c6.ok && c0.ok && c6.patchSize < c0.patchSize / 4, `nowy plik w patchu delta jest kompresowany (poziom 6: ${c6.patchSize} B ≪ poziom 0: ${c0.patchSize} B)`);
  const c6run = await core.apply.run({ patchFile: cmpOut6, rootDir: cmpOrig, outDir: path.join(tmp, 'cmp-wynik'), mode: 'folder' }, mk());
  assert(c6run.ok && sha(path.join(tmp, 'cmp-wynik', 'duzy-tekst.txt')) === sha(path.join(cmpMod, 'duzy-tekst.txt')) && sha(path.join(tmp, 'cmp-wynik', 'a.txt')) === sha(path.join(cmpMod, 'a.txt')), 'patch ze skompresowanymi pełnymi kopiami: wynik bajt-w-bajt');

  console.log('> skrypty .bat / .ps1');
  const rootDir = path.join(__dirname, '..');
  for (const f of ['build.bat', 'build-lite.bat', 'run.bat', 'build-hdiff.bat', 'run-hdiff.bat']) {
    const txt = fs.readFileSync(path.join(rootDir, f), 'latin1');
    assert(!/[^\x00-\x7f]/.test(txt), `${f}: tylko znaki ASCII (kodowanie konsoli)`);
    assert(/\r\n/.test(txt) && !/[^\r]\n/.test(txt), `${f}: końce linii CRLF`);
    const code = txt.split('\r\n').filter((l) => !/^\s*rem\b/i.test(l)).join('\n');
    assert(!/\|\s*find(\.exe)?\s/i.test(code.replace(/System32\\find\.exe/gi, '')), `${f}: brak polecenia find bez pełnej ścieżki (kolizja z Git/MSYS)`);
    assert(!/\/resource:"/i.test(code), `${f}: /resource bez cudzysłowu wokół „plik,nazwa” (CS1566)`);
  }
  const ps = fs.readFileSync(path.join(rootDir, 'scripts', 'build-lite.ps1'), 'utf8');
  assert(!/[^\x00-\x7f]/.test(ps), 'build-lite.ps1: tylko znaki ASCII (PowerShell 5.1)');
  assert(/'\/resource:bin\\xdelta3\.exe,xdelta3\.exe'/.test(ps), 'build-lite.ps1: /resource ze ścieżką względną bin\\xdelta3.exe,xdelta3.exe');

  // ---- wersje Lite / Mini: ikona, napisy, okno wyboru folderu (1.7.0) ----
  console.log('> Lite / Mini: ikona, napisy, wybór folderu');
  const ico = fs.readFileSync(path.join(rootDir, 'lite', 'icon.ico'));
  assert(ico.readUInt16LE(0) === 0 && ico.readUInt16LE(2) === 1 && ico.readUInt16LE(4) >= 4, 'lite/icon.ico: poprawny nagłówek ICO, ≥ 4 rozmiary');
  assert(/win32icon:lite\\icon\.ico/.test(ps) && /function Ensure-Icon/.test(ps), 'build-lite.ps1: ikona EXE (/win32icon + automatyczne generowanie)');
  const cs = fs.readFileSync(path.join(rootDir, 'lite', 'XdpLite.cs'), 'utf8');
  assert((cs.match(/Icon = AppIcon\.Get\(\)/g) || []).length === 2, 'XdpLite.cs: ikona w obu oknach (główne + „Buduj patch”)');
  assert(!/np\. romfs, exefs/.test(cs), 'XdpLite.cs: brak podpowiedzi „(np. romfs, exefs)” w opcjach');
  assert(!/Gdzie zapisać wynik/.test(cs) && /"3\. Gdzie zapisać"/.test(cs), 'XdpLite.cs: nagłówek „3. Gdzie zapisać”');
  assert(/"1\. Patch \(\.xdp lub \.hdiff\)"/.test(cs), 'XdpLite.cs (Mini): „1. Patch (.xdp lub .hdiff)” – jedno pole dla obu formatów (1.14.1)');
  // 1.14.1: .hdiff w TYM SAMYM oknie co .xdp (bez osobnego okna „Sam plik .hdiff”), Lite i Mini
  assert(!/class RawHdiffForm/.test(cs) && !/OpenRawForm/.test(cs) && !/\bbRaw\b/.test(cs), 'XdpLite.cs: brak osobnego okna „Sam plik .hdiff” (RawHdiffForm usunięte)');
  assert(/static bool IsRawHdiffPath/.test(cs) && /void StartApplyRaw\(\)/.test(cs) && /ApplyRawHdiffAuto/.test(cs) && /bPatchDir/.test(cs) && /rawMode/.test(cs), 'XdpLite.cs: główne okno stosuje .xdp i .hdiff (IsRawHdiffPath / StartApplyRaw / „Folder…” przy patchu)');
    assert((cs.match(/new FolderBrowserDialog\(\)/g) || []).length === 1 && /FOS_PICKFOLDERS/.test(cs), 'XdpLite.cs: FolderBrowserDialog tylko jako zapas – normalne okno to IFileOpenDialog');
    // 1.10.0: 3. rodzaj patcha = „oryginał inny” – opis oryginału w manifeście (v5); klucz XDPEXE02 już nie istnieje, XDPEXE03 tylko do odczytu
    assert(/FooterMagicLock = "XDPEXE03"/.test(cs) && !/FooterMagicKey/.test(cs) && !/MakeKey\b/.test(cs), 'XdpLite.cs: stopka XDPEXE03 zgodna z exe.cjs, brak dawnego klucza XDPEXE02');
    assert(/public OriginalCheck VerifyOriginal/.test(cs) && /ReadLock/.test(cs) && /LockToDict/.test(cs) && /man\["lock"\] = LockToDict/.test(cs), 'XdpLite.cs: opis oryginału w manifeście (ReadLock / VerifyOriginal / manifest.lock)');
    assert(/o\.MakeLocked = rbLocked\.Checked/.test(cs) && /o\.MakeExe = cbExe\.Checked && !rbLocked\.Checked/.test(cs), 'XdpLite.cs: 3. rodzaj z okna „Buduj patch” tworzy tylko .xdp (bez .exe)');
    assert(/public static string Sha256OfFile/.test(cs), 'XdpLite.cs: statyczne Sha256OfFile (naprawa CS0120)');
    // 1.10.0/1.11.0: opisy – bez „(bez .exe)” w opisach 3. rodzaju i bez przykładów 1.txt → 1.jpg w tekstach interfejsu
    const bt = fs.readFileSync(path.join(rootDir, 'src', 'tabs', 'BuildTab.tsx'), 'utf8');
    assert(!/Powstaje (wyłącznie |tylko )?plik \.xdp \(bez \.exe\)/.test(cs + bt) && !/\(bez \.exe\)\./.test(cs + bt), 'opisy 3. rodzaju patcha: bez dopisku „(bez .exe)”');
    assert(!/np\. 1\.txt|<span className="font-mono">1\.txt/.test(cs + bt) && !/\(np\. <span/.test(bt), 'opisy patcha: bez przykładu 1.txt → 1.jpg w interfejsie (Lite i pełna wersja)');
    // 1.11.0: kompresja w oknie „Buduj patch” wersji Lite (poziom 0–9 + kompresja wtórna) jak w pełnej wersji
    assert(/public string Secondary = "default"/.test(cs) && /SecondaryArg\(secUsed\)/.test(cs) && /" -S " \+ secArg/.test(cs), 'XdpLite.cs: kompresja wtórna xdelta (-S) w budowie patcha');
    assert(/rbLv0/.test(cs) && /rbLv9/.test(cs) && /rbSecLzma/.test(cs) && /o\.Level = SelectedLevel\(\)/.test(cs) && /o\.Secondary = /.test(cs), 'XdpLite.cs: okno „Buduj patch” ma wybór poziomu kompresji i kompresji wtórnej');
    assert(/it\[1\]\.StartsWith\("a\/"\) && o\.Level > 0/.test(cs) && /mo\["secondary"\] = secUsed/.test(cs), 'XdpLite.cs: pełne kopie (a/…) pakowane deflate, secondary zapisane w manifeście');
    assert(/MatchSingleFile/.test(cs) && /rootFileAbs/.test(cs) && /bRootFile/.test(cs) && /PickAnyFile/.test(cs), 'XdpLite.cs: oryginał może być pojedynczym plikiem (silnik + przycisk „Plik…”)');


  // ───────────────────────── 1.12.0: drugi silnik delt – HDiffPatch (+ wydanie „hdiff”) ─────────────────────────
  console.log('> HDiffPatch (1.12.0): silnik, formaty, kompresje, wydania');
  {
    const H = core.hdiffpatch;
    const flavor = core.flavor;
    const hi = await H.info(true);
    assert(hi.ok && hi.diff && hi.patch && /^\d+\.\d+/.test(hi.version), `hdiffz + hpatchz odnalezione (v${hi.version})`);
    const n1 = H.normOptions({ compress: 'zstd', level: 99, threads: 0, format: 'zzz', mode: 'x' });
    assert(n1.level === 22 && n1.format === 'sd' && n1.mode === 'auto' && n1.threads === 4 && n1.matchScore === 6, 'normOptions: poziom obcięty do zakresu, nieznane wartości → domyślne');
    const args = H.buildDiffArgs('a', 'b', 'c', { compress: 'lzma2', level: 5, format: 'wd', mode: 's', matchBlock: 32, threads: 2, verify: false }, {});
    assert(args.join(' ') === '-f -s-32 -WD -c-lzma2-5-16m -p-2 -d a b c', `buildDiffArgs (-s, -WD, lzma2, bez sprawdzania): ${args.join(' ')}`);
    assert(H.buildDiffArgs('a', 'b', 'c', {}, { oldSize: 2e9, newSize: 1 }).includes('-s-64') && H.buildDiffArgs('a', 'b', 'c', {}, { oldSize: 10, newSize: 1 }).includes('-m-6'), 'tryb auto: -m do 1 GiB, powyżej -s (strumień)');
    assert(/-c-no/.test(H.buildDiffArgs('a', 'b', 'c', { compress: 'no' }).join(' ')) && /-c-zlib-9 /.test(H.buildDiffArgs('a', 'b', 'c', { compress: 'zlib' }).join(' ') + ' '), 'kompresja: no → -c-no, zlib → -c-zlib-9');

    const hroot = path.join(tmp, 'hd');
    const ho = path.join(hroot, 'Gra');
    const hm = path.join(hroot, 'Moje', 'Gra');
    const big = rnd(500000, 21);
    const big2 = Buffer.from(big);
    big2.fill(9, 2000, 2600);
    big2.fill(3, 400000, 400100);
    w(path.join(ho, 'data', 'a.bin'), big);
    w(path.join(ho, 'data', 'same.bin'), rnd(3000, 22));
    w(path.join(ho, 'ąę zażółć', 'ł.bin'), rnd(40000, 23));
    w(path.join(ho, 'readme.txt'), Buffer.from('hello world'));
    w(path.join(hm, 'data', 'a.bin'), big2);
    w(path.join(hm, 'data', 'same.bin'), rnd(3000, 22));
    w(path.join(hm, 'ąę zażółć', 'ł.bin'), Buffer.concat([rnd(40000, 23), Buffer.from('koniec')]));
    w(path.join(hm, 'readme.txt'), Buffer.from('hello brave new world'));
    w(path.join(hm, 'data', 'nowy.dat'), rnd(7000, 24));

    const hOut = path.join(hroot, 'out', 'h.xdp');
    const hb = await core.build.run({ modifiedDir: hm, originalDir: ho, outFile: hOut, name: 'H', options: { engine: 'hdiffpatch' } }, mk());
    assert(hb.ok && hb.counts.delta === 3 && hb.counts.added === 1 && hb.counts.identical === 1, `HDiffPatch: budowa patcha (${JSON.stringify(hb.counts)})`);
    const hman = await patchfileManifest(hOut);
    assert(hman.engine === 'hdiffpatch' && hman.version === 6 && /^\d+\.\d+/.test(hman.hdiffpatch) && !hman.xdelta, `manifest: engine=hdiffpatch, version=6, hdiffpatch=${hman.hdiffpatch}`);
    assert(hman.files.filter((f) => f.type === 'delta').every((f) => /^d\/\d+\.hdiff$/.test(f.entry) && f.entrySha256), 'wpisy delt: d/<id>.hdiff + entrySha256');
    assert(hman.options.hdiff && hman.options.hdiff.compress === 'zstd' && hman.options.hdiff.format === 'sd', 'manifest.options.hdiff zapisane (zstd, -SD)');
    const hinfo = await core.apply.inspect(hOut);
    assert(hinfo.engine === 'hdiffpatch' && hinfo.engineLabel === 'HDiffPatch' && hinfo.engineSupported && /HDiffPatch/.test(hinfo.needsReason), 'inspect: silnik HDiffPatch rozpoznany, opis „delty HDiffPatch”');
    const hv = await core.apply.verifyPatch({ patchFile: hOut }, mk());
    assert(hv && hv.ok !== false, 'verifyPatch działa także dla patcha HDiffPatch (sumy wpisów)');
    const hRes = path.join(hroot, 'wynik');
    const ha = await core.apply.run({ patchFile: hOut, rootDir: ho, outDir: hRes, mode: 'folder' }, mk());
    assert(ha.ok && ha.counts.patched === 3 && ha.counts.added === 1, `HDiffPatch: stosowanie (${JSON.stringify(ha.counts)})`);
    const same = (rel) => fs.readFileSync(path.join(hm, rel)).equals(fs.readFileSync(path.join(hRes, rel)));
    assert(same('data/a.bin') && same('ąę zażółć/ł.bin') && same('readme.txt') && same('data/nowy.dat'), 'HDiffPatch: wynik bajt-w-bajt (w tym nazwy spoza ASCII)');
    assert(hb.patchSize < fs.statSync(path.join(hm, 'data', 'a.bin')).size / 10, `HDiffPatch: delta znacznie mniejsza od pliku (${hb.patchSize} B)`);
    const hRes2 = path.join(hroot, 'wynik2');
    const ha2 = await core.apply.run({ patchFile: hOut, rootDir: hRes, outDir: hRes2, mode: 'folder' }, mk());
    assert(ha2.counts.already >= 3 && ha2.counts.patched === 0, 'HDiffPatch: już załatany oryginał → „już załatane”');
    const wrongRoot = path.join(hroot, 'zly');
    w(path.join(wrongRoot, 'data', 'a.bin'), rnd(500000, 77));
    const hw = await core.apply.run({ patchFile: hOut, rootDir: wrongRoot, outDir: path.join(hroot, 'wynik3'), mode: 'folder' }, mk());
    assert(hw.counts.mismatch >= 1 && hw.counts.patched === 0, 'HDiffPatch: zła wersja pliku źródłowego jest odrzucona (SHA-256)');

    // wszystkie kompresje × formaty (małe pliki)
    const combos = [];
    for (const c of Object.keys(H.COMPRESSORS)) for (const f of ['sd', 'wd', 'std']) combos.push([c, f]);
    const cOld = path.join(hroot, 'c-old.bin');
    const cNew = path.join(hroot, 'c-new.bin');
    const cBuf = rnd(200000, 31);
    const cBuf2 = Buffer.from(cBuf);
    cBuf2.fill(1, 5000, 5500);
    w(cOld, cBuf);
    w(cNew, cBuf2);
    let combosOk = 0;
    for (const [c, f] of combos) {
      const d = path.join(hroot, `c-${c}-${f}.hdiff`);
      const out = path.join(hroot, `c-${c}-${f}.out`);
      await H.encode({ oldFile: cOld, newFile: cNew, output: d, options: { compress: c, format: f, mode: c === 'lzma' ? 's' : 'm', threads: 2 } });
      const r = await H.decode({ oldFile: cOld, diffFile: d, output: out });
      if (fs.readFileSync(out).equals(cBuf2) && r.sha256 === sha(cNew)) combosOk++;
    }
    assert(combosOk === combos.length, `HDiffPatch: ${combosOk}/${combos.length} kombinacji kompresja × format (round-trip)`);

    // para plików + tryb „w miejscu” z kopią zapasową + brak oryginału (standalone: hdiffz niepotrzebny)
    const pOut = path.join(hroot, 'para.xdp');
    const pb = await core.build.run({ modifiedDir: cNew, originalDir: cOld, outFile: pOut, options: { engine: 'hdiffpatch', hdiff: { compress: 'lzma2', level: 3 } } }, mk());
    assert(pb.ok && pb.pair && pb.counts.delta === 1, 'HDiffPatch: para plików (lzma2-3)');
    const pDir = path.join(hroot, 'para-wynik');
    const pa = await core.apply.run({ patchFile: pOut, rootDir: cOld, outDir: pDir, mode: 'folder' }, mk());
    assert(pa.ok && fs.readFileSync(path.join(pDir, 'c-new.bin')).equals(cBuf2), 'HDiffPatch: para plików – wynik pod nową nazwą, bajt-w-bajt');
    const inplaceRoot = path.join(hroot, 'inplace');
    w(path.join(inplaceRoot, 'data', 'a.bin'), big);
    w(path.join(inplaceRoot, 'readme.txt'), Buffer.from('hello world'));
    const ip = await core.apply.run({ patchFile: hOut, rootDir: inplaceRoot, mode: 'inplace', backup: true }, mk());
    assert(ip.ok && fs.readFileSync(path.join(inplaceRoot, 'data', 'a.bin')).equals(big2) && ip.backupDir && fs.existsSync(ip.backupDir), 'HDiffPatch: tryb „w miejscu” + kopia zapasowa');
    const sb = await core.build.run({ modifiedDir: hm, outFile: path.join(hroot, 'solo.xdp'), options: { engine: 'hdiffpatch', standalone: true } }, mk());
    const sman = await patchfileManifest(path.join(hroot, 'solo.xdp'));
    assert(sb.ok && sman.version <= 5 && !sman.engine && sman.requiresOriginal === false, 'patch „bez oryginału” z silnikiem HDiffPatch nie wymaga HDiffPatch (zostaje v4, bez pola engine)');

    // xdelta bez zmian (wstecznie) i współistnienie silników
    const xOut = path.join(hroot, 'x.xdp');
    const xb = await core.build.run({ modifiedDir: hm, originalDir: ho, outFile: xOut, options: { engine: 'xdelta3' } }, mk());
    const xman = await patchfileManifest(xOut);
    assert(xb.ok && xman.version === 4 && !xman.engine && xman.xdelta && xman.files.some((f) => /\.xdelta$/.test(f.entry || '')), 'xdelta3 bez zmian: manifest v4, bez pola engine, wpisy d/*.xdelta');
    const xa = await core.apply.run({ patchFile: xOut, rootDir: ho, outDir: path.join(hroot, 'x-wynik'), mode: 'folder' }, mk());
    assert(xa.ok && (await core.apply.inspect(xOut)).engine === 'xdelta3', 'xdelta3 nadal działa obok HDiffPatch (silnik rozpoznawany z manifestu)');

    // wydanie „hdiff”: osobny program tylko z HDiffPatch
    flavor.setFlavor('hdiff');
    try {
      assert(flavor.current().id === 'hdiff' && flavor.current().appName === 'HDiff Folder Patcher' && flavor.normEngine('xdelta3') === 'hdiffpatch', 'wydanie hdiff: nazwa i silnik wymuszony na HDiffPatch');
      const fb = await core.build.run({ modifiedDir: hm, originalDir: ho, outFile: path.join(hroot, 'f.xdp'), options: { engine: 'xdelta3' } }, mk());
      assert((await patchfileManifest(path.join(hroot, 'f.xdp'))).engine === 'hdiffpatch' && fb.ok, 'wydanie hdiff: żądanie xdelta3 i tak buduje patch HDiffPatch');
      const fi = await core.apply.inspect(xOut);
      assert(fi.engineSupported === false && /nie obsługuje/.test(fi.engineMessage), 'wydanie hdiff: inspect pokazuje, że patch xdelta3 jest nieobsługiwany');
      let rejected = '';
      try {
        await core.apply.run({ patchFile: xOut, rootDir: ho, outDir: path.join(hroot, 'x-odrzucony'), mode: 'folder' }, mk());
      } catch (e) {
        rejected = e.message;
      }
      assert(/xdelta3/.test(rejected) && /HDiff Folder Patcher/.test(rejected) && !fs.existsSync(path.join(hroot, 'x-odrzucony', 'data')), 'wydanie hdiff: stosowanie patcha xdelta3 odrzucone czytelnym błędem (nic nie zapisano)');
      const fa = await core.apply.run({ patchFile: hOut, rootDir: ho, outDir: path.join(hroot, 'f-wynik'), mode: 'folder' }, mk());
      assert(fa.ok, 'wydanie hdiff: patch HDiffPatch stosuje się normalnie');
    } finally {
      flavor.setFlavor(null);
    }
    assert(flavor.current().id === 'full' && flavor.current().engines.length === 2, 'wydanie pełne: oba silniki (xdelta3 + HDiffPatch)');

    // patch HDiffPatch w samodzielnym .exe (stopka XDPEXE01 bez zmian) – układ bajtów
    const stubFile = path.join(hroot, 'stub.exe');
    fs.writeFileSync(stubFile, Buffer.from('MZ' + 'x'.repeat(5000)));
    const hexe = path.join(hroot, 'h-patch.exe');
    await core.exe.makeExe({ patchFile: hOut, outFile: hexe, stub: stubFile });
    const hfoot = await core.exe.readFooter(hexe);
    assert(hfoot && hfoot.kind === 'patch' && (await core.apply.inspect(hexe)).engine === 'hdiffpatch', 'samodzielny .exe z patchem HDiffPatch: stopka XDPEXE01, silnik rozpoznany z wbudowanego patcha');
  }

  // ───────────────────────── 1.13.0: wybór silnika w Lite/Mini, surowe .hdiff, samoinstalacja HDiffPatch, skrypty budowy ─────────────────────────
  console.log('> 1.13.0: surowe .hdiff, hpatchz bez .xdp, instalator HDiffPatch, Lite z wyborem silnika, skrypty .bat/.ps1');
  {
    const rroot = path.join(tmp, 'raw');
    const oldF = path.join(rroot, 'stary.bin');
    const newF = path.join(rroot, 'nowy.bin');
    const ob = rnd(300000, 31);
    const nb = Buffer.from(ob);
    nb.fill(7, 1000, 1500);
    w(oldF, ob);
    w(newF, nb);
    const rOut = path.join(rroot, 'out', 'para.xdp');
    const rb = await core.build.run({ modifiedDir: newF, originalDir: oldF, outFile: rOut, options: { engine: 'hdiffpatch', rawHdiff: true } }, mk());
    const rawFile = path.join(rroot, 'out', 'para.hdiff');
    assert(rb.ok && rb.engine === 'hdiffpatch' && rb.rawHdiff === rawFile && fs.existsSync(rawFile), `para plików + rawHdiff: powstał surowy plik ${path.basename(rawFile)}`);
    const rawOut = path.join(rroot, 'wynik', 'z-raw.bin');
    const rr = await core.hdiffpatch.applyRaw({ oldFile: oldF, diffFile: rawFile, output: rawOut });
    assert(fs.readFileSync(rawOut).equals(nb) && /^[0-9a-f]{64}$/.test(rr.sha256), 'applyRaw: oryginał + .hdiff → wynik bajt-w-bajt (hpatchz bez .xdp)');
    let rawErr = '';
    try {
      await core.hdiffpatch.applyRaw({ oldFile: oldF, diffFile: rawFile, output: oldF });
    } catch (e) {
      rawErr = e.message;
    }
    assert(/nie może nadpisywać oryginału/.test(rawErr), 'applyRaw: odmowa nadpisania oryginału');
    // foldery: <patch>-hdiff/<ścieżka>.hdiff
    const ho = path.join(rroot, 'Gra');
    const hm = path.join(rroot, 'Moje', 'Gra');
    w(path.join(ho, 'data', 'a.bin'), ob);
    w(path.join(hm, 'data', 'a.bin'), nb);
    w(path.join(ho, 'readme.txt'), Buffer.from('hello world, to jest stary plik tekstowy'));
    w(path.join(hm, 'readme.txt'), Buffer.from('hello brave new world, to jest nowy plik tekstowy'));
    const fOut = path.join(rroot, 'out2', 'fold.xdp');
    const fb = await core.build.run({ modifiedDir: hm, originalDir: ho, outFile: fOut, options: { engine: 'hdiffpatch', rawHdiff: true } }, mk());
    const rawDir = path.join(rroot, 'out2', 'fold-hdiff');
    assert(fb.ok && fb.rawHdiff === rawDir && fs.existsSync(path.join(rawDir, 'data', 'a.bin.hdiff')) && fs.existsSync(path.join(rawDir, 'readme.txt.hdiff')), 'foldery + rawHdiff: <patch>-hdiff/<ścieżka>.hdiff dla każdej delty');
    const xb = await core.build.run({ modifiedDir: hm, originalDir: ho, outFile: path.join(rroot, 'out3', 'x.xdp'), options: { engine: 'xdelta3', rawHdiff: true } }, mk());
    assert(xb.ok && !xb.rawHdiff && xb.engine === 'xdelta3', 'rawHdiff działa tylko z silnikiem HDiffPatch (xdelta3 ignoruje opcję)');
    // instalator: pobiera hdiffz + hpatchz do wskazanego folderu (wymaga internetu – brak sieci nie jest błędem testu)
    const inst = path.join(rroot, 'inst-bin');
    try {
      await core.hdiffpatch.install(inst);
      const names = process.platform === 'win32' ? ['hdiffz.exe', 'hpatchz.exe'] : ['hdiffz', 'hpatchz'];
      assert(names.every((n) => fs.existsSync(path.join(inst, n)) && fs.statSync(path.join(inst, n)).size > 100000), 'install(): hdiffz + hpatchz pobrane do wskazanego folderu');
    } catch (e) {
      console.log('  (pominięto test pobierania – brak internetu: ' + e.message + ')');
    }
    core.hdiffpatch.resetInstallError();

    // Lite: wybór silnika w oknie „Buduj patch”, surowe .hdiff, osobne wydania
    assert(/ThemedRadio rbEngX, rbEngH/.test(cs) && /o\.DeltaEngine = SelectedHdiff\(\) \? "hdiffpatch" : "xdelta3"/.test(cs), 'XdpLite.cs: okno „Buduj patch” ma wybór silnika xdelta3 / HDiffPatch');
    assert(/bool useH = HdiffFlavor \|\| o\.DeltaEngine == "hdiffpatch"/.test(cs) && /SaveRawHdiff\(/.test(cs), 'XdpLite.cs: silnik wybierany w czasie działania (useH) + surowe .hdiff');
    assert(/'\/resource:bin\\hpatchz\.exe,hpatchz\.exe'|\/resource:bin\\hpatchz\.exe,hpatchz\.exe/.test(ps) && /\/resource:bin\\hdiffz\.exe,hdiffz\.exe/.test(ps), 'build-lite.ps1: osadza hpatchz.exe i hdiffz.exe (HDiffPatch)');
    assert(['lite', 'mini', 'both', 'hlite', 'hmini', 'hdiff', 'all', 'stub', 'hstub'].every((v) => ps.includes(`'${v}'`)), 'build-lite.ps1: warianty lite / mini / hlite / hmini / hdiff / all / stub / hstub');
    assert(/\/define:' \+ \(\$defs -join ';'\)/.test(ps) && /'HDIFF'/.test(ps) && /'APPLY_ONLY'/.test(ps), 'build-lite.ps1: /define:APPLY_ONLY;HDIFF dla wariantów Mini / HDiff');
    const yml = fs.readFileSync(path.join(rootDir, 'electron-builder.yml'), 'utf8');
    const ymlH = fs.readFileSync(path.join(rootDir, 'electron-builder-hdiff.yml'), 'utf8');
    assert(/hdiffz\.exe/.test(yml) && /hpatchz\.exe/.test(yml), 'electron-builder.yml: hdiffz.exe + hpatchz.exe w extraResources (spakowany program je znajduje)');
    assert(/xdpFlavor: hdiff/.test(ymlH) && /HdiffApply\.exe/.test(ymlH) && /hpatchz\.exe/.test(ymlH), 'electron-builder-hdiff.yml: wydanie hdiff (xdpFlavor, wzorce HdiffApply/HdiffLite, hdiffz + hpatchz)');
    const bb = fs.readFileSync(path.join(rootDir, 'build.bat'), 'latin1');
    assert(/get-hdiffpatch\.cjs/.test(bb) && /hfull/.test(bb) && /electron-builder-hdiff\.yml/.test(bb), 'build.bat: pobiera HDiffPatch, obsługuje hfull / hlite / all');
  }

  // ---------------------------------------------------------------------------------------------
  console.log('> 1.16.0: numer wersji (VERSION), wydanie HDiff bez „xdp”, przewijane okna Lite');
  {
    const rootDir = path.join(__dirname, '..');
    const rd = (f, enc = 'utf8') => fs.readFileSync(path.join(rootDir, f), enc);
    const ver = rd('VERSION').trim();
    assert(/^\d+\.\d+\.\d+$/.test(ver) && ver !== '0.0.0', 'VERSION: poprawny numer wersji (nie 0.0.0)');
    const V = require('../electron/core/version.cjs');
    assert(V.read() === ver, 'version.cjs czyta plik VERSION (nie package.json, który bywa nadpisany szablonem 0.0.0)');
    assert(V.clean('0.0.0') === '' && V.clean('v1.2.3-beta') === '1.2.3', 'version.cjs: 0.0.0 jest ignorowane');
    const ps = rd('scripts/build-lite.ps1');
    assert(/Test-Path 'VERSION'/.test(ps) && /-ne '0\.0\.0'/.test(ps), 'build-lite.ps1: wersja z pliku VERSION, 0.0.0 ignorowane');
    assert(!/[^\x00-\x7F]/.test(ps), 'build-lite.ps1: nadal czysty ASCII');
    const bb = rd('build.bat', 'latin1');
    assert(/XDP_VER/.test(bb) && /extraMetadata\.version=%XDP_VER%/.test(bb), 'build.bat: wersja z VERSION przekazana do electron-builder');
    assert(/VERSION/.test(rd('electron-builder.yml')) && /VERSION/.test(rd('electron-builder-hdiff.yml')), 'electron-builder*.yml: VERSION w paczce');
    assert(/core\.version\.read\(\)/.test(rd('electron/main.cjs')) && !/app\.getVersion\(\)/.test(rd('electron/main.cjs').replace(/\/\/.*$/gm, '')), 'main.cjs: wersja z VERSION');
    const cs = rd('lite/XdpLite.cs');
    assert(/static class Shell/.test(cs) && /AutoScroll = true/.test(cs) && /Dock = DockStyle\.Bottom/.test(cs), 'XdpLite.cs: przewijana część + stały dolny pasek (Shell)');
    assert(!/^\s+Controls\.Add\(t\);/m.test(cs) && (cs.match(/= Shell\.Attach\(this, t, bottom\)/g) || []).length === 2, 'XdpLite.cs: oba okna (główne i „Buduj patch”) używają Shell');
    assert(/public static string Ui\(string text\)/.test(cs) && /PatchExt = "\.hdp"/.test(cs) && /engRow\.Visible = false/.test(cs) && /secRow\.Visible = false/.test(cs), 'XdpLite.cs: wydanie HDiff – .hdp, bez wiersza xdelta3 i kompresji wtórnej');
    // Brand.Ui w wydaniu HDiff: zdania o xdelta znikają, .xdp → .hdp
    const ui = (t) => t.replace(/\s*[^.]*xdelta[^.]*\./gi, '').split('.xdp').join('.hdp');
    assert(ui('Poziom 9. Kompresja wtórna dotyczy tylko xdelta3 – tutaj nieaktywna.') === 'Poziom 9.', 'Ui: zdanie o xdelta usunięte');
    assert(ui('3. Plik patcha (.xdp)') === '3. Plik patcha (.hdp)', 'Ui: .xdp → .hdp');
    const fl = require('../electron/core/flavor.cjs');
    assert(fl.FLAVORS.hdiff.patchExt === 'hdp' && fl.FLAVORS.full.patchExt === 'xdp', 'flavor.cjs: rozszerzenie patcha zależne od wydania');
  }

  console.log('> 1.17.0: kopia zapasowa w obu trybach, przeciąganie na każdym polu (Lite/Mini + pełna wersja)');
  {
    const rootDir = path.join(__dirname, '..');
    const rd = (f) => fs.readFileSync(path.join(rootDir, f), 'utf8');
    const cs = rd('lite/XdpLite.cs');
    assert(/cbBackup\.Enabled = !busy;/.test(cs) && !/cbBackup\.Enabled = !busy && inplace/.test(cs), 'XdpLite.cs: pole „Kopia zapasowa” dostępne też w trybie „nowy folder”');
    assert(/CopyToBackup\(dest, backupRoot, outRel\)/.test(cs) && /SameContent\(tmp, dest\)/.test(cs) && /eng\.RawBackup = cbBackup\.Checked/.test(cs), 'XdpLite.cs: kopia zapasowa (nowy folder, bez kopiowania identycznych, surowe .hdiff)');
    assert(/"backup=" \+ \(cbBackup\.Checked/.test(cs) && /k == "backup"/.test(cs), 'XdpLite.cs: ustawienie kopii zapasowej zapamiętywane');
    assert(/static class DropHelper/.test(cs) && /DropHelper\.HookAll\(this, OnDragDrop\)/.test(cs) && /DropHelper\.HookAll\(this, OnDrop\)/.test(cs), 'XdpLite.cs: DropHelper – przeciąganie w całym oknie (główne i „Buduj patch”)');
    assert(/DropOnOriginal/.test(cs) && /DropOnPatch/.test(cs) && /DropOnOutput/.test(cs) && /DropOnMod/.test(cs) && /DropOnOrig\(/.test(cs), 'XdpLite.cs: osobny cel upuszczania dla pól Patch / Oryginał / Wyjście / Zmodyfikowane');
    const at = rd('src/tabs/ApplyTab.tsx');
    assert(/onTabDrop/.test(at) && /e\.stopPropagation\(\)/.test(rd('src/components/PathPicker.tsx')), 'ApplyTab: przeciąganie w całej zakładce, pole przejmuje własne upuszczenie');
  }

  console.log('> 1.18.0: Linux / macOS (skrypty .sh, electron-builder-unix*.yml, get-xdelta wieloplatformowy), tryb konsolowy (CLI), Android/Termux');
  {
    const cp = require('child_process');
    const zlib = require('zlib');
    const rootDir = path.join(__dirname, '..');
    const rd = (f, enc = 'utf8') => fs.readFileSync(path.join(rootDir, f), enc);
    for (const f of ['build.sh', 'build-hdiff.sh', 'run.sh', 'run-hdiff.sh', 'xdp', 'scripts/termux-setup.sh']) {
      const t = rd(f, 'latin1');
      assert(/^#!\/(usr\/bin\/env (bash|sh)|bin\/sh)\n/.test(t), `${f}: shebang`);
      assert(!t.includes('\r'), `${f}: końce linii LF (CRLF psuje skrypt w bash)`);
      assert(!/[^\x00-\x7f]/.test(t), `${f}: tylko znaki ASCII`);
      const sh = /env bash/.test(t.split('\n')[0]) ? 'bash' : 'sh';
      const r = cp.spawnSync(sh, ['-n', path.join(rootDir, f)], { encoding: 'utf8' });
      assert(r.status === 0, `${f}: poprawna składnia (${sh} -n)${r.status ? ' – ' + r.stderr : ''}`);
      if (process.platform !== 'win32') assert((fs.statSync(path.join(rootDir, f)).mode & 0o111) !== 0, `${f}: bit wykonywalności (chmod +x)`);
    }
    const cmd = rd('xdp.cmd', 'latin1');
    assert(/\r\n/.test(cmd) && !/[^\r]\n/.test(cmd) && !/[^\x00-\x7f]/.test(cmd), 'xdp.cmd: CRLF i ASCII');
    const bs = rd('build.sh');
    assert(/electron-builder-unix\.yml/.test(bs) && /electron-builder-unix-hdiff\.yml/.test(bs) && /get-xdelta\.cjs/.test(bs) && /get-hdiffpatch\.cjs/.test(bs), 'build.sh: oba pliki konfiguracji, pobieranie xdelta3 i HDiffPatch');
    assert(/extraMetadata\.version=\$\{XDP_VER\}/.test(bs) && /VERSION/.test(bs), 'build.sh: wersja z pliku VERSION przekazana do electron-builder');
    assert(!/"\$\{extra\[@\]\}"/.test(bs) || /\$\{extra\[@\]\+/.test(bs), 'build.sh: pusta tablica bezpieczna w bash 3.2 (macOS) przy set -u');
    assert(/Android/.test(bs) && /termux-setup\.sh/.test(bs) && /Darwin/.test(bs), 'build.sh: rozpoznaje Androida (Termux) i macOS');
    assert(/XDP_FLAVOR=hdiff/.test(rd('run-hdiff.sh')) && /node_modules\/\.bin\/electron/.test(rd('run.sh')), 'run-hdiff.sh ustawia XDP_FLAVOR=hdiff; run.sh uruchamia electron ze źródeł');
    for (const [f, hd] of [['electron-builder-unix.yml', false], ['electron-builder-unix-hdiff.yml', true]]) {
      const y = rd(f);
      assert(/^linux:/m.test(y) && /^mac:/m.test(y) && /AppImage/.test(y) && /dmg/.test(y), `${f}: cele Linux (AppImage, tar.gz) i macOS (dmg, zip)`);
      assert(/- hdiffz\n\s+- hpatchz/.test(y) && !/\.exe/.test(y.replace(/#.*$/gm, '')) && (hd ? !/- xdelta3\n/.test(y) : /- xdelta3\n/.test(y)), `${f}: extraResources = binarki bez .exe (${hd ? 'hdiffz, hpatchz' : 'xdelta3, hdiffz, hpatchz'})`);
      assert(/VERSION/.test(y) && (hd ? /xdpFlavor: hdiff/.test(y) : !/xdpFlavor/.test(y.replace(/#.*$/gm, ''))), `${f}: VERSION w paczce${hd ? ', xdpFlavor: hdiff' : ''}`);
    }
    // Windows – bez zmian
    assert(/xdelta3\.exe/.test(rd('electron-builder.yml')) && !/^linux:|^mac:/m.test(rd('electron-builder.yml')), 'electron-builder.yml (Windows) nietknięty');
    // czytnik tar.gz (xdelta3 dla Linux / macOS) – tar zbudowany w pamięci: plik w podfolderze + długa nazwa przez prefix
    const tarHeader = (name, size, prefix = '') => {
      const h = Buffer.alloc(512);
      h.write(name, 0);
      h.write('0000644\0', 100);
      h.write(size.toString(8).padStart(11, '0') + '\0', 124);
      h.write('0', 156);
      h.write('ustar\0', 257);
      h.write(prefix, 345);
      return h;
    };
    const pad = (b) => Buffer.concat([b, Buffer.alloc((512 - (b.length % 512)) % 512)]);
    const payload = Buffer.from('ELF-niby-xdelta3-' + 'x'.repeat(2000));
    const tgz = zlib.gzipSync(Buffer.concat([tarHeader('pkg/', 0), tarHeader('xdelta3', payload.length, 'xdelta3-3.3.0-linux-x86_64'), pad(payload), tarHeader('README.md', 3), pad(Buffer.from('abc')), Buffer.alloc(1024)]));
    const got = require('./dl-util.cjs').untarGzFiles(tgz, ['xdelta3']);
    assert(got.xdelta3 && got.xdelta3.equals(payload) && !got['README.md'], 'dl-util.untarGzFiles: wyciąga xdelta3 z .tar.gz (podfolder / prefix ustar)');
    const gx = rd('scripts/get-xdelta.cjs');
    assert(['linux-x86_64', 'linux-arm64', 'macos-x86_64', 'macos-arm64', 'windows-x86_64'].every((x) => gx.includes(x)) && /xdelta3\.unix\.version/.test(gx) && /--system/.test(gx), 'get-xdelta.cjs: Windows / Linux / macOS (x86_64, arm64) + opcja --system (Termux)');
    assert(/hostPlatform\(\)/.test(rd('scripts/get-hdiffpatch.cjs')) && /linux_arm64/.test(rd('scripts/get-hdiffpatch.cjs')), 'get-hdiffpatch.cjs: domyślna platforma = system, na którym działa skrypt');
    assert(/no-sandbox/.test(rd('electron/main.cjs')) && /APPIMAGE/.test(rd('electron/main.cjs')), 'main.cjs: Linux – AppImage / XDP_NO_SANDBOX wyłącza piaskownicę systemową');

    // CLI end-to-end (ten sam rdzeń co okno): build → check → apply → bajt-w-bajt; oba silniki, jeśli są dostępne
    const cli = path.join(rootDir, 'scripts', 'xdp-cli.cjs');
    const run = (...a) => cp.spawnSync(process.execPath, [cli, ...a], { encoding: 'utf8', env: { ...process.env, XDP_QUIET: '1' } });
    const cw = path.join(tmp, 'cli');
    w(path.join(cw, 'orig', 'a.bin'), rnd(120000, 31));
    w(path.join(cw, 'orig', 'sub', 't.txt'), Buffer.from('hello\n'));
    const mod = rnd(120000, 31);
    mod.write('ZMIANA', 5000);
    w(path.join(cw, 'mod', 'a.bin'), mod);
    w(path.join(cw, 'mod', 'sub', 't.txt'), Buffer.from('hello world\n'));
    w(path.join(cw, 'mod', 'nowy.txt'), Buffer.from('nowy\n'));
    w(path.join(cw, 'wrong', 'a.bin'), rnd(120000, 77)); // inna wersja pliku niż w patchu
    w(path.join(cw, 'wrong', 'sub', 't.txt'), Buffer.from('zupelnie inny\n'));
    assert(run('--help').stdout.includes('doctor') && run('version').stdout.trim() === rd('VERSION').trim(), 'xdp-cli: --help i version');
    assert(run('bogus').status === 2 && run('build', path.join(cw, 'mod')).status === 2, 'xdp-cli: zły sposób użycia → kod 2');
    const doc = JSON.parse(run('doctor', '--json').stdout);
    const engines = [doc.xdelta3 && doc.xdelta3.ok ? 'xdelta3' : null, doc.hdiffpatch && doc.hdiffpatch.ok ? 'hdiffpatch' : null].filter(Boolean);
    assert(engines.length > 0, `xdp-cli doctor: dostępne silniki: ${engines.join(', ')}`);
    for (const eng of engines) {
      const px = path.join(cw, `p-${eng}.xdp`);
      const out = path.join(cw, `out-${eng}`);
      const b = run('build', path.join(cw, 'mod'), path.join(cw, 'orig'), '-o', px, '--engine', eng, '--name', 'cli');
      assert(b.status === 0 && fs.existsSync(px), `xdp-cli build (${eng})${b.status ? ' – ' + b.stderr : ''}`);
      const info = JSON.parse(run('info', px, '--json').stdout);
      assert(info.engine === eng && info.fileCount === 3, `xdp-cli info (${eng}): silnik i liczba plików`);
      assert(run('check', px, path.join(cw, 'orig')).status === 0, `xdp-cli check (${eng}): oryginał zgodny`);
      assert(run('check', px, path.join(cw, 'wrong')).status !== 0, `xdp-cli check (${eng}): zły oryginał odrzucony (kod ≠ 0)`);
      const a = run('apply', px, path.join(cw, 'orig'), '-o', out);
      assert(a.status === 0, `xdp-cli apply (${eng})${a.status ? ' – ' + a.stderr : ''}`);
      assert(['a.bin', 'sub/t.txt', 'nowy.txt'].every((f) => sha(path.join(out, f)) === sha(path.join(cw, 'mod', f))), `xdp-cli apply (${eng}): wynik identyczny bajt-w-bajt z folderem zmodyfikowanym`);
      assert(sha(path.join(cw, 'orig', 'a.bin')) === crypto.createHash('sha256').update(rnd(120000, 31)).digest('hex'), 'xdp-cli: oryginał nietknięty');
    }
    const hs = JSON.parse(run('hash', path.join(cw, 'mod'), '--algo', 'sha256,crc32', '--json').stdout);
    assert(hs.length === 3 && hs.find((x) => x.path === 'nowy.txt').sha256 === crypto.createHash('sha256').update('nowy\n').digest('hex'), 'xdp-cli hash: sumy plików folderu');
    const tm = rd('scripts/termux-setup.sh');
    assert(/get-xdelta\.cjs --system/.test(tm) && /ELECTRON_SKIP_BINARY_DOWNLOAD=1/.test(tm) && /xdp-cli\.cjs doctor/.test(tm), 'termux-setup.sh: xdelta3 z systemu, bez Electrona, kontrola doctor');
  }

  fs.rmSync(tmp, { recursive: true, force: true });
  console.log('\nWSZYSTKIE TESTY OK');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
