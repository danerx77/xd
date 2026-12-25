'use strict';
/**
 * (1.18.0) Wspólne narzędzia skryptów pobierających silniki (get-xdelta.cjs) – bez nowych zależności:
 *   download(url)            → Buffer (https, przekierowania GitHuba)
 *   unzipFiles(buf, names)   → { nazwa: Buffer }   (.zip – yauzl, Windows / HDiffPatch)
 *   untarGzFiles(buf, names) → { nazwa: Buffer }   (.tar.gz – wbudowany zlib + prosty czytnik tar, Linux / macOS)
 * `names` to same nazwy plików (bez podfolderu); wynik zawiera tylko znalezione pliki.
 */
const https = require('https');
const zlib = require('zlib');

function download(url, redirects = 0) {
  return new Promise((resolve, reject) => {
    if (redirects > 8) return reject(new Error('Zbyt wiele przekierowań'));
    const req = https.get(url, { headers: { 'User-Agent': 'xdelta-folder-patcher' }, timeout: 60000 }, (res) => {
      if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location) {
        res.resume();
        return resolve(download(new URL(res.headers.location, url).toString(), redirects + 1));
      }
      if (res.statusCode !== 200) {
        res.resume();
        return reject(new Error(`HTTP ${res.statusCode}`));
      }
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve(Buffer.concat(chunks)));
      res.on('error', reject);
    });
    req.on('timeout', () => req.destroy(new Error('przekroczono czas oczekiwania')));
    req.on('error', reject);
  });
}

function unzipFiles(buffer, names) {
  const yauzl = require('yauzl');
  return new Promise((resolve, reject) => {
    const found = {};
    yauzl.fromBuffer(buffer, { lazyEntries: true }, (err, zf) => {
      if (err) return reject(err);
      zf.on('entry', (e) => {
        const base = e.fileName.split('/').pop();
        if (names.includes(base) && !found[base]) {
          zf.openReadStream(e, (er, rs) => {
            if (er) return reject(er);
            const chunks = [];
            rs.on('data', (c) => chunks.push(c));
            rs.on('error', reject);
            rs.on('end', () => {
              found[base] = Buffer.concat(chunks);
              zf.readEntry();
            });
          });
        } else zf.readEntry();
      });
      zf.on('end', () => resolve(found));
      zf.readEntry();
    });
  });
}

/** Minimalny czytnik tar (ustar/GNU): zwykłe pliki, nazwy dłuższe niż 100 znaków przez pole prefix / wpis 'L'. */
function untarGzFiles(buffer, names) {
  const tar = zlib.gunzipSync(buffer);
  const found = {};
  let off = 0;
  let longName = null;
  const str = (a, b) => {
    const s = tar.toString('utf8', a, b);
    const z = s.indexOf('\0');
    return z >= 0 ? s.slice(0, z) : s;
  };
  while (off + 512 <= tar.length) {
    if (tar[off] === 0) break; // blok zerowy = koniec archiwum
    let name = str(off, off + 100);
    const size = parseInt(str(off + 124, off + 136).trim() || '0', 8) || 0;
    const type = String.fromCharCode(tar[off + 156] || 48);
    const prefix = str(off + 345, off + 500);
    if (prefix) name = prefix + '/' + name;
    const dataStart = off + 512;
    if (type === 'L') {
      longName = str(dataStart, dataStart + size);
    } else {
      if (longName) {
        name = longName;
        longName = null;
      }
      const base = name.split('/').pop();
      if ((type === '0' || type === '\0') && names.includes(base) && !found[base]) found[base] = Buffer.from(tar.subarray(dataStart, dataStart + size));
    }
    off = dataStart + Math.ceil(size / 512) * 512;
  }
  return found;
}

module.exports = { download, unzipFiles, untarGzFiles };
