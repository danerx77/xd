'use strict';
/**
 * Samodzielny patcher .exe (od 1.4.0) i KLUCZ uruchomienia patcha (od 1.8.0).
 *
 * Dwa rodzaje pliku wykonawczego, oba o tym samym układzie stopki (16 bajtów):
 *
 *   [ bajty XDelta-Patcher-Lite.exe ][ payload ][ int64 LE: długość payloadu ][ 8 bajtów ASCII: znacznik ]
 *
 *   1. SAMODZIELNY PATCHER – znacznik "XDPEXE01", payload = plik .xdp (patch jest WEWNĄTRZ .exe):
 *        [ stub ][ bajty .xdp ][ len ][ "XDPEXE01" ]
 *   2. KLUCZ (3. rodzaj patcha) – znacznik "XDPEXE02", payload = TYLKO opis JSON (kilka set bajtów):
 *        [ stub ][ descriptor JSON ][ len ][ "XDPEXE02" ]
 *      Klucz NIE zawiera żadnych danych patcha (0 bajtów plików do wyciągnięcia) – to wyłącznie
 *      „klucz do uruchomienia patcha”: nazwa + rozmiar + SHA-256 wskazanego pliku .xdp, który musi
 *      leżeć w tym samym folderze co klucz. Sam .exe jest „nie mający nic wspólnego z plikami
 *      zmodyfikowanymi” – zachowuje się jak oryginał + zmodyfikowane pliki, bo po prostu uruchamia
 *      ten sam patch (.xdp), tyle że osobno.
 *
 * Lite przy starcie czyta ostatnie 16 bajtów własnego pliku. Widząc "XDPEXE01" czyta patch
 * BEZPOŚREDNIO z własnego pliku (bez %TEMP%); widząc "XDPEXE02" odszukuje .xdp obok siebie,
 * weryfikuje sumę i pracuje na nim dokładnie tak, jakby był to zwykły plik patcha.
 * Format stopki jest zgodny z lite/XdpLite.cs (Engine.ReadFooter / ReadKeyFooter / MakeSelfExtractor /
 * MakeKey). Zmiana = zmiana w obu miejscach (+ test --selfcheck w scripts/litetest).
 */
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const C = require('./checksum.cjs');

const MAGIC = 'XDPEXE01';
const MAGIC_KEY = 'XDPEXE02';
const FOOTER = 16;
/** Rodzaj payloadu w opisie klucza. */
const KEY_KIND = 'xdp-key';

/** Czyta stopkę pliku. Zwraca { stubLen, payloadLen, kind: 'patch'|'key' } albo null. */
async function readFooter(file) {
  const fh = await fsp.open(file, 'r');
  try {
    const st = await fh.stat();
    if (st.size < FOOTER + 4) return null;
    const buf = Buffer.alloc(FOOTER);
    await fh.read(buf, 0, FOOTER, st.size - FOOTER);
    const magic = buf.toString('ascii', 8, 16);
    if (magic !== MAGIC && magic !== MAGIC_KEY) return null;
    const payloadLen = Number(buf.readBigUInt64LE(0));
    if (payloadLen <= 0 || payloadLen > st.size - FOOTER) return null;
    return { stubLen: st.size - FOOTER - payloadLen, payloadLen, kind: magic === MAGIC_KEY ? 'key' : 'patch', magic };
  } finally {
    await fh.close();
  }
}

/**
 * Czyta opis klucza (payload JSON ze znacznikiem XDPEXE02). Zwraca { stubLen, payloadLen, descriptor }
 * albo null, gdy plik nie jest kluczem. W payloadzie NIE ma żadnych danych patcha – tylko referencja.
 */
async function readKey(file) {
  const foot = await readFooter(file);
  if (!foot || foot.kind !== 'key') return null;
  const fh = await fsp.open(file, 'r');
  try {
    const buf = Buffer.alloc(foot.payloadLen);
    await fh.read(buf, 0, foot.payloadLen, foot.stubLen);
    let descriptor;
    try {
      descriptor = JSON.parse(buf.toString('utf8'));
    } catch (e) {
      throw new Error(`Klucz .exe ma uszkodzony opis (niepoprawny JSON): ${e.message}`);
    }
    if (!descriptor || descriptor.kind !== KEY_KIND) throw new Error('To nie jest klucz uruchomienia patcha (brak pola „kind”: „xdp-key”).');
    return { stubLen: foot.stubLen, payloadLen: foot.payloadLen, descriptor };
  } finally {
    await fh.close();
  }
}

/**
 * Kandydaci na plik „stub” (program z dopisanym patchem). Preferowany jest najmniejszy: LITE MINI „tylko stosowanie”
 * (bin\\XdpApply.exe / release\\XDelta-Patcher-Mini-*.exe), dopiero potem LITE „budowa + stosowanie” (bin\\XdpLite.exe).
 */
function stubCandidates() {
  const list = [];
  if (process.env.XDP_LITE_STUB) list.push(process.env.XDP_LITE_STUB);
  const names = ['XdpApply.exe', 'XdpLite.exe'];
  const bases = [];
  if (process.resourcesPath) bases.push(path.join(process.resourcesPath, 'bin'));
  const root = path.join(__dirname, '..', '..');
  bases.push(path.join(root, 'bin'), path.join(process.cwd(), 'bin'));
  for (const b of bases) for (const n of names) list.push(path.join(b, n));
  try {
    const rel = path.join(root, 'release');
    const all = fs.readdirSync(rel);
    for (const re of [/^XDelta-Patcher-Mini-\d.*\.exe$/i, /^XDelta-Patcher-LiteApply-.*\.exe$/i, /^XDelta-Patcher-Lite-\d.*\.exe$/i]) {
      for (const n of all.filter((x) => re.test(x)).sort().reverse()) list.push(path.join(rel, n));
    }
  } catch {
    /* brak folderu release */
  }
  return list;
}

/** Zwraca ścieżkę stuba albo rzuca czytelny błąd. */
function findStub() {
  for (const p of stubCandidates()) {
    try {
      if (fs.statSync(p).isFile()) return p;
    } catch {
      /* próbuj dalej */
    }
  }
  throw new Error(
    'Nie znaleziono wzorca samodzielnego patchera. Zbuduj wersję Lite (build-lite.bat, opcja 2 „LITE MINI” albo 3 „obie”) – plik zostanie skopiowany do bin\\\\XdpApply.exe (Mini) i bin\\\\XdpLite.exe (Lite) – ' +
      'albo ustaw zmienną XDP_LITE_STUB.'
  );
}

function copyRange(ws, file, start, endExclusive, ctx, onBytes) {
  return new Promise((resolve, reject) => {
    if (endExclusive <= start) return resolve();
    const rs = fs.createReadStream(file, { start, end: endExclusive - 1, highWaterMark: 4 * 1024 * 1024 });
    rs.on('data', (c) => {
      if (onBytes) onBytes(c.length);
      if (ctx && ctx.cancelled) rs.destroy(Object.assign(new Error('Anulowano'), { cancelled: true }));
    });
    rs.on('error', reject);
    rs.on('end', resolve);
    rs.pipe(ws, { end: false });
  });
}

async function writeWithFooter({ stubPath, payload, outFile, magic, ctx, onBytes }) {
  const foot = await readFooter(stubPath);
  const sst = await fsp.stat(stubPath);
  const stubLen = foot ? foot.stubLen : sst.size;
  await fsp.mkdir(path.dirname(outFile), { recursive: true });
  const tmp = `${outFile}.tmp`;
  const ws = fs.createWriteStream(tmp);
  const done = new Promise((resolve, reject) => {
    ws.on('finish', resolve);
    ws.on('error', reject);
  });
  try {
    await copyRange(ws, stubPath, 0, stubLen, ctx, onBytes);
    if (payload.length) {
      if (onBytes) onBytes(payload.length);
      ws.write(payload);
    }
    const footer = Buffer.alloc(FOOTER);
    footer.writeBigUInt64LE(BigInt(payload.length), 0);
    footer.write(magic, 8, 'ascii');
    ws.end(footer);
    await done;
    await fsp.rm(outFile, { force: true });
    await fsp.rename(tmp, outFile);
  } catch (e) {
    ws.destroy();
    await fsp.rm(tmp, { force: true }).catch(() => {});
    throw e;
  }
  return { stubLen, size: stubLen + payload.length + FOOTER };
}

/**
 * Tworzy samodzielny .exe: kopiuje stub (bez ewentualnego wcześniejszego patcha), dopisuje patch i stopkę XDPEXE01.
 * Zapis idzie do pliku *.tmp, potem zmiana nazwy.
 */
async function makeExe({ patchFile, outFile, stub, ctx, onBytes }) {
  const stubPath = stub || findStub();
  const pst0 = await fsp.stat(patchFile);
  if (!pst0.isFile() || pst0.size === 0) throw new Error(`Plik patcha jest pusty lub nie istnieje: ${patchFile}`);
  // źródłem patcha może być też inny samodzielny .exe – wtedy bierzemy tylko jego wbudowany patch
  const pfoot = /\.exe$/i.test(patchFile) ? await readFooter(patchFile) : null;
  if (pfoot && pfoot.kind === 'key') throw new Error('Źródłem nie może być klucz .exe (nie zawiera danych patcha) – wskaż plik .xdp.');
  const pStart = pfoot ? pfoot.stubLen : 0;
  const pst = { size: pfoot ? pfoot.payloadLen : pst0.size };
  if (path.resolve(stubPath).toLowerCase() === path.resolve(outFile).toLowerCase()) throw new Error('Plik wyjściowy nie może być wzorcem (stubem).');
  await fsp.mkdir(path.dirname(outFile), { recursive: true });
  const tmp = `${outFile}.tmp`;
  const ws = fs.createWriteStream(tmp);
  const done = new Promise((resolve, reject) => {
    ws.on('finish', resolve);
    ws.on('error', reject);
  });
  try {
    await copyRange(ws, stubPath, 0, await stubLength(stubPath), ctx, onBytes);
    await copyRange(ws, patchFile, pStart, pStart + pst.size, ctx, onBytes);
    const footer = Buffer.alloc(FOOTER);
    footer.writeBigUInt64LE(BigInt(pst.size), 0);
    footer.write(MAGIC, 8, 'ascii');
    ws.end(footer);
    await done;
    await fsp.rm(outFile, { force: true });
    await fsp.rename(tmp, outFile);
  } catch (e) {
    ws.destroy();
    await fsp.rm(tmp, { force: true }).catch(() => {});
    throw e;
  }
  return { outFile, size: (await stubLength(stubPath)) + pst.size + FOOTER, stub: stubPath, stubSize: await stubLength(stubPath), patchSize: pst.size };
}

async function stubLength(stubPath) {
  const foot = await readFooter(stubPath);
  if (foot) return foot.stubLen;
  const st = await fsp.stat(stubPath);
  return st.size;
}

/**
 * Tworzy KLUCZ uruchomienia patcha (3. rodzaj patcha, od 1.8.0):
 *   [ stub ][ opis JSON ][ len ][ "XDPEXE02" ]
 * Opis zawiera wyłącznie nazwę/rozmiar/SHA-256 wskazanego pliku .xdp – ZERO danych patcha,
 * więc „nie ma czego wyciągać”. Klucz musi trafić do tego samego folderu, co .xdp.
 */
async function makeKey({ patchFile, outFile, stub, ctx, onBytes, createdWith }) {
  const stubPath = stub || findStub();
  if (/\.exe$/i.test(patchFile)) throw new Error('Klucz tworzy się dla pliku .xdp (nie dla .exe z wbudowanym patchem).');
  const st = await fsp.stat(patchFile);
  if (!st.isFile() || st.size === 0) throw new Error(`Plik patcha jest pusty lub nie istnieje: ${patchFile}`);
  if (path.resolve(stubPath).toLowerCase() === path.resolve(outFile).toLowerCase()) throw new Error('Plik wyjściowy nie może być wzorcem (stubem).');
  const h = await C.hashFile(patchFile, ['sha256']);
  const descriptor = {
    kind: KEY_KIND,
    keyVersion: 1,
    patch: path.basename(patchFile),
    patchSize: st.size,
    patchSha256: h.sha256,
    patchName: path.basename(patchFile, path.extname(patchFile)),
    createdAt: new Date().toISOString(),
    createdWith: createdWith || 'XDelta Folder Patcher',
  };
  const payload = Buffer.from(JSON.stringify(descriptor), 'utf8');
  const r = await writeWithFooter({ stubPath, payload, outFile, magic: MAGIC_KEY, ctx, onBytes });
  return { outFile, size: r.size, stub: stubPath, stubSize: r.stubLen, keySize: payload.length, descriptor };
}

/**
 * Odnajduje plik .xdp wskazany przez klucz: ta sama nazwa w tym samym folderze (docelowo),
 * a w zapasie dokładnie jeden plik *.xdp obok klucza. Weryfikuje rozmiar i SHA-256 –
 * niedopasowany plik = odrzucony (klucz jest „kluczem”, nie kopią patcha).
 */
async function resolveKey(exeFile) {
  const k = await readKey(exeFile);
  if (!k) throw new Error('Ten plik nie jest kluczem uruchomienia patcha.');
  const dir = path.dirname(path.resolve(exeFile));
  const want = path.basename(k.descriptor.patch || '');
  const isFile = async (p) => {
    try {
      return (await fsp.stat(p)).isFile();
    } catch {
      return false;
    }
  };
  let patchFile = want ? path.join(dir, want) : '';
  let fallback = false;
  if (!patchFile || !(await isFile(patchFile))) {
    let only = [];
    try {
      only = (await fsp.readdir(dir)).filter((n) => /\.xdp$/i.test(n));
    } catch {
      /* brak folderu */
    }
    if (only.length === 1) {
      patchFile = path.join(dir, only[0]);
      fallback = true;
    } else {
      throw new Error(
        `Klucz nie odnalazł pliku patcha${want ? ` „${want}”` : ''}. Umieść plik .xdp w tym samym folderze, w którym leży ten klucz .exe.`
      );
    }
  }
  const st = await fsp.stat(patchFile);
  if (k.descriptor.patchSize && st.size !== k.descriptor.patchSize) {
    throw new Error(`Plik patcha „${path.basename(patchFile)}” nie pasuje do klucza (rozmiar ${st.size} B zamiast ${k.descriptor.patchSize} B).`);
  }
  const h = await C.hashFile(patchFile, ['sha256']);
  if (k.descriptor.patchSha256 && h.sha256 !== k.descriptor.patchSha256) {
    throw new Error(`Plik patcha „${path.basename(patchFile)}” nie pasuje do klucza (inna zawartość – inna suma SHA-256).`);
  }
  return { patchFile, descriptor: k.descriptor, fallback };
}

/** Wypakowuje dopisany patch z .exe do zwykłego pliku .xdp (odwrotność makeExe). Klucz nie ma czego wypakować. */
async function extractPayload(exeFile, outFile) {
  const foot = await readFooter(exeFile);
  if (!foot) throw new Error('Ten plik nie zawiera wbudowanego patcha.');
  if (foot.kind === 'key') throw new Error('To jest klucz .exe – nie zawiera danych patcha (tylko wskazanie pliku .xdp obok).');
  await fsp.mkdir(path.dirname(outFile), { recursive: true });
  const ws = fs.createWriteStream(outFile);
  const done = new Promise((resolve, reject) => {
    ws.on('finish', resolve);
    ws.on('error', reject);
  });
  await copyRange(ws, exeFile, foot.stubLen, foot.stubLen + foot.payloadLen);
  ws.end();
  await done;
  return { outFile, size: foot.payloadLen };
}

module.exports = { MAGIC, MAGIC_KEY, KEY_KIND, FOOTER, readFooter, readKey, findStub, stubCandidates, makeExe, makeKey, resolveKey, extractPayload };
