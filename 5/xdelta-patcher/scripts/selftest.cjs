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
  assert(info2.fileCount === 4 && info2.identicalCount === 1 && info2.rootFolder === 'Gra' && info2.version === 3, 'manifest v3: 4 pliki, 1 identical, rootFolder');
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
  assert((await core.apply.inspect(outV1)).version === 1, 'patch bez nowych opcji (keepLayout=false) pozostaje w formacie v1');
  assert(info.version === 3, 'domyślnie patch ma format v3 (outPath)');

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
  assert(gi.version === 3 && gi.hasLayout && gi.layoutTop.join(',') === 'exefs,romfs', `manifest v3, foldery: ${gi.layoutTop}`);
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
  assert(!gi3.hasLayout && gi3.version < 3, 'keepLayout=false → brak outPath');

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

  // ---- skrypty budowania (regresje z błędów zgłoszonych przez użytkowników) ----
  console.log('> skrypty .bat / .ps1');
  const rootDir = path.join(__dirname, '..');
  for (const f of ['build.bat', 'build-lite.bat', 'run.bat']) {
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

  fs.rmSync(tmp, { recursive: true, force: true });
  console.log('\nWSZYSTKIE TESTY OK');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
