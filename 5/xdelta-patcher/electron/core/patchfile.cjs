'use strict';
/**
 * Format pliku patcha (*.xdp):
 *   to zwykły ZIP (bez kompresji danych – xdelta już kompresuje), zawierający:
 *     manifest.json          – opis patcha (lista plików, sumy SHA-256, opcje xdelta)
 *     d/<id>.xdelta          – delta VCDIFF dla pliku zmodyfikowanego
 *     a/<id>.bin             – pełna kopia pliku (nowego albo – z flagą identical – bez zmian względem oryginału)
 * ZIP64 jest włączany automatycznie przy >4 GB.
 */
const fs = require('fs');
const yazl = require('yazl');
const yauzl = require('yauzl');
const { Transform } = require('stream');
const { pipeline } = require('stream/promises');
const { CancelError } = require('./util.cjs');

const FORMAT = 'xdelta-folder-patch';
const VERSION = 3; // 2: wpisy `identical` (pliki bez zmian jako pełne kopie) oraz `rootFolder`; 3: `outPath` (struktura folderu zmodyfikowanego)

function writePatch({ outFile, manifest, items, ctx, onBytes }) {
  return new Promise((resolve, reject) => {
    const zip = new yazl.ZipFile();
    zip.addBuffer(Buffer.from(JSON.stringify(manifest, null, 2), 'utf8'), 'manifest.json', { compress: true });
    for (const it of items) zip.addFile(it.file, it.entry, { compress: false });
    zip.end();
    const tmp = outFile + '.tmp';
    const ws = fs.createWriteStream(tmp, { highWaterMark: 4 * 1024 * 1024 });
    let done = false;
    const fail = (e) => {
      if (done) return;
      done = true;
      ws.destroy();
      fs.unlink(tmp, () => reject(e));
    };
    zip.outputStream.on('data', (c) => {
      if (ctx && ctx.cancelled) return fail(new CancelError());
      if (onBytes) onBytes(c.length);
    });
    zip.outputStream.on('error', fail);
    ws.on('error', fail);
    ws.on('finish', () => {
      if (done) return;
      done = true;
      fs.rename(tmp, outFile, (err) => {
        if (err) {
          // rename może paść na istniejącym pliku w Windows – spróbuj usunąć i powtórzyć
          fs.unlink(outFile, () => fs.rename(tmp, outFile, (e2) => (e2 ? reject(e2) : resolve())));
        } else resolve();
      });
    });
    zip.outputStream.pipe(ws);
  });
}

function openZip(file) {
  return new Promise((resolve, reject) => {
    yauzl.open(file, { lazyEntries: true, autoClose: false, validateEntrySizes: true }, (err, zf) => {
      if (err) return reject(new Error(`Nie można otworzyć patcha (to nie jest poprawny plik .xdp): ${err.message}`));
      const entries = new Map();
      zf.on('entry', (e) => {
        entries.set(e.fileName, e);
        zf.readEntry();
      });
      zf.on('end', () => resolve({ zf, entries }));
      zf.on('error', reject);
      zf.readEntry();
    });
  });
}

async function openPatch(file) {
  const { zf, entries } = await openZip(file);

  const openStream = (name) =>
    new Promise((resolve, reject) => {
      const e = entries.get(name);
      if (!e) return reject(new Error(`Brak wpisu "${name}" w patchu (uszkodzony plik?)`));
      zf.openReadStream(e, (err, rs) => (err ? reject(err) : resolve(rs)));
    });

  const readBuffer = async (name) => {
    const rs = await openStream(name);
    const chunks = [];
    for await (const c of rs) chunks.push(c);
    return Buffer.concat(chunks);
  };

  let manifest;
  try {
    manifest = JSON.parse((await readBuffer('manifest.json')).toString('utf8'));
  } catch (e) {
    zf.close();
    throw new Error(`Uszkodzony manifest patcha: ${e.message}`);
  }
  if (manifest.format !== FORMAT) {
    zf.close();
    throw new Error('To nie jest patch w formacie XDelta Folder Patcher.');
  }
  if (manifest.version > VERSION) {
    zf.close();
    throw new Error(`Patch utworzono nowszą wersją programu (format v${manifest.version}). Zaktualizuj program.`);
  }

  return {
    manifest,
    openStream,
    /** Zapisuje wpis do pliku, licząc bajty. */
    async extractTo(name, dest, onBytes, ctx) {
      const rs = await openStream(name);
      const counter = new Transform({
        transform(chunk, _e, cb) {
          if (ctx && ctx.cancelled) return cb(new CancelError());
          if (onBytes) onBytes(chunk.length);
          cb(null, chunk);
        },
      });
      await pipeline(rs, counter, fs.createWriteStream(dest));
    },
    close() {
      try {
        zf.close();
      } catch {
        /* ignore */
      }
    },
  };
}

module.exports = { FORMAT, VERSION, writePatch, openPatch };
