'use strict';
/**
 * Samodzielny patcher .exe (od 1.4.0).
 *
 * Idea: plik wykonawczy = „stub” (XDelta Patcher Lite .exe) + dopisany na końcu plik .xdp + stopka:
 *
 *   [ bajty XDelta-Patcher-Lite.exe ][ bajty patcha .xdp ][ int64 LE: długość .xdp ][ 8 bajtów ASCII: "XDPEXE01" ]
 *
 * Lite przy starcie czyta ostatnie 16 bajtów własnego pliku. Jeśli widzi znacznik, czyta patch BEZPOŚREDNIO z własnego pliku
 * (okno [stubLen, stubLen+payloadLen) – nic nie jest wypakowywane do %TEMP%) i otwiera się w trybie „samodzielnego patchera”
 * (użytkownik wskazuje tylko folder główny i miejsce zapisu wyniku). Jawne wypakowanie patcha do .xdp: `extractPayload` / przycisk w UI.
 * Format stopki jest zgodny z lite/XdpLite.cs (Engine.ReadFooter / Engine.MakeSelfExtractor). Zmiana = zmiana w obu miejscach.
 */
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');

const MAGIC = 'XDPEXE01';
const FOOTER = 16;

/** Czyta stopkę pliku. Zwraca { stubLen, payloadLen } albo null, gdy plik nie ma dopisanego patcha. */
async function readFooter(file) {
  const fh = await fsp.open(file, 'r');
  try {
    const st = await fh.stat();
    if (st.size < FOOTER + 4) return null;
    const buf = Buffer.alloc(FOOTER);
    await fh.read(buf, 0, FOOTER, st.size - FOOTER);
    if (buf.toString('ascii', 8, 16) !== MAGIC) return null;
    const payloadLen = Number(buf.readBigUInt64LE(0));
    if (payloadLen <= 0 || payloadLen > st.size - FOOTER) return null;
    return { stubLen: st.size - FOOTER - payloadLen, payloadLen };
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
    'Nie znaleziono wzorca samodzielnego patchera. Zbuduj wersję Lite (build-lite.bat, opcja 2 „LITE MINI” albo 3 „obie”) – plik zostanie skopiowany do bin\\XdpApply.exe (Mini) i bin\\XdpLite.exe (Lite) – ' +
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

/**
 * Tworzy samodzielny .exe: kopiuje stub (bez ewentualnego wcześniejszego patcha), dopisuje patch i stopkę.
 * Zapis idzie do pliku *.tmp, potem zmiana nazwy.
 */
async function makeExe({ patchFile, outFile, stub, ctx, onBytes }) {
  const stubPath = stub || findStub();
  const pst0 = await fsp.stat(patchFile);
  if (!pst0.isFile() || pst0.size === 0) throw new Error(`Plik patcha jest pusty lub nie istnieje: ${patchFile}`);
  // źródłem patcha może być też inny samodzielny .exe – wtedy bierzemy tylko jego wbudowany patch
  const pfoot = /\.exe$/i.test(patchFile) ? await readFooter(patchFile) : null;
  const pStart = pfoot ? pfoot.stubLen : 0;
  const pst = { size: pfoot ? pfoot.payloadLen : pst0.size };
  if (path.resolve(stubPath).toLowerCase() === path.resolve(outFile).toLowerCase()) throw new Error('Plik wyjściowy nie może być wzorcem (stubem).');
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
  return { outFile, size: stubLen + pst.size + FOOTER, stub: stubPath, stubSize: stubLen, patchSize: pst.size };
}

/** Wypakowuje dopisany patch z .exe do zwykłego pliku .xdp (odwrotność makeExe). */
async function extractPayload(exeFile, outFile) {
  const foot = await readFooter(exeFile);
  if (!foot) throw new Error('Ten plik nie zawiera wbudowanego patcha.');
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

module.exports = { MAGIC, FOOTER, readFooter, findStub, stubCandidates, makeExe, extractPayload };
