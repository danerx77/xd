#!/usr/bin/env node
'use strict';
/**
 * XDelta Folder Patcher – tryb konsolowy (CLI), dodany w 1.18.0.
 *
 * Używa DOKŁADNIE tego samego rdzenia (`electron/core/*`) co okno programu, więc patche `.xdp` / `.hdiff` są w obie strony zgodne
 * z wersją Windows (pełna, Lite, Mini), Linux i macOS. Nie wymaga Electrona – wystarczy Node.js ≥ 18, `xdelta3` i `hdiffz`/`hpatchz`
 * (folder bin/ albo PATH). To jedyna droga na **Androida** (Termux, patrz scripts/termux-setup.sh) oraz na serwery bez środowiska graficznego.
 *
 *   node scripts/xdp-cli.cjs doctor
 *   node scripts/xdp-cli.cjs info   <patch.xdp>
 *   node scripts/xdp-cli.cjs build  <folder-zmodyfikowany> <folder-oryginalu> -o <patch.xdp> [opcje]
 *   node scripts/xdp-cli.cjs apply  <patch.xdp> <folder-oryginalu> -o <folder-wyjsciowy> [opcje]
 *   node scripts/xdp-cli.cjs check  <patch.xdp> <folder-oryginalu>
 *   node scripts/xdp-cli.cjs hash   <plik|folder> [--algo sha256,md5,crc32]
 *   node scripts/xdp-cli.cjs raw    <oryginal> <delta.hdiff> -o <wynik>
 * (skrót: ./xdp <polecenie> … – patrz plik `xdp` w korzeniu projektu)
 */
const fs = require('fs');
const path = require('path');
const core = require('../electron/core/index.cjs');

// ── argumenty ───────────────────────────────────────────────────────────────
const FLAGS_WITH_VALUE = new Set(['o', 'out', 'engine', 'level', 'name', 'description', 'ignore', 'algo', 'secondary', 'format', 'mode']);
function parseArgs(argv) {
  const pos = [];
  const opt = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--') {
      pos.push(...argv.slice(i + 1));
      break;
    }
    const m = /^--?([A-Za-z][\w-]*)(?:=(.*))?$/.exec(a);
    if (!m) {
      pos.push(a);
      continue;
    }
    const key = m[1];
    if (m[2] !== undefined) opt[key] = m[2];
    else if (FLAGS_WITH_VALUE.has(key)) opt[key] = argv[++i];
    else opt[key] = true;
  }
  return { pos, opt };
}

// `xdp … | head` nie może kończyć się stosem błędu EPIPE
process.stdout.on('error', (e) => {
  if (e && e.code === 'EPIPE') process.exit(0);
  throw e;
});

const fmtSize = (n) => {
  if (!Number.isFinite(n)) return '?';
  const u = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  while (n >= 1024 && i < u.length - 1) {
    n /= 1024;
    i++;
  }
  return `${n.toFixed(i ? 1 : 0)} ${u[i]}`;
};

const quiet = () => process.env.XDP_QUIET === '1';
let lastLine = 0;
function makeCtx(verbose) {
  const tty = process.stderr.isTTY;
  return core.createContext({
    onProgress: (p) => {
      if (quiet() || !tty) return;
      const pct = Math.max(0, Math.min(100, Math.round((p.overall || 0) * 100)));
      const text = `[${String(pct).padStart(3)}%] ${p.label || p.stage || ''}${p.file ? ' – ' + p.file : ''}`.slice(0, 118);
      process.stderr.write('\r\x1b[2K' + text);
      lastLine = text.length;
    },
    onLog: (l) => {
      if (quiet()) return;
      if (l.level === 'debug' && !verbose) return;
      if (lastLine) process.stderr.write('\r\x1b[2K');
      lastLine = 0;
      const tag = { error: 'BŁĄD', warn: 'UWAGA', success: ' OK ', info: 'info', debug: 'dbg ' }[l.level] || l.level;
      console.error(`[${tag}] ${l.message}`);
    },
  });
}
const endProgress = () => {
  if (lastLine && process.stderr.isTTY) process.stderr.write('\r\x1b[2K');
  lastLine = 0;
};

const HELP = `XDelta Folder Patcher ${core.version.read()} – tryb konsolowy (Linux / macOS / Windows / Android-Termux)

Użycie:  xdp <polecenie> [argumenty] [opcje]

  doctor                                         stan silników (xdelta3, HDiffPatch) i systemu
  info   <patch>                                 opis patcha (.xdp / .hdp / samodzielny .exe)
  build  <zmodyfikowane> <oryginał> -o <patch>   buduje patch (foldery albo para plików)
  apply  <patch> <oryginał> -o <folder>          stosuje patch (nowy folder) albo --inplace
  check  <patch> <oryginał>                      sprawdza, czy oryginał pasuje do patcha (SHA-256)
  hash   <plik|folder> [--algo sha256,md5]       sumy kontrolne (crc32, md5, sha1, sha256, sha512)
  raw    <oryginał> <delta.hdiff> -o <wynik>     stosuje surową deltę HDiffPatch (bez .xdp)

Opcje build:  --engine xdelta3|hdiffpatch  --level 0-9  --name <nazwa>  --description <tekst>  --ignore <wzorce>
              --standalone (patch bez oryginału: pełne kopie)  --identical (dołącz pliki bez zmian)  --no-layout  --root-folder
              --format xdp|both|hdiff (HDiffPatch: sam .xdp / .xdp + .hdiff / same .hdiff)
Opcje apply:  --inplace (zmień pliki oryginału; kopia w _xdp_backup)  --no-backup  --force  --no-verify
Ogólne:       -v (szczegółowy log)   XDP_QUIET=1 (bez komunikatów)   --json (wynik jako JSON, tylko info/doctor/check/hash)
Kody wyjścia: 0 = OK, 1 = błąd, 2 = zły sposób użycia.`;

const fail = (msg, code = 1) => {
  endProgress();
  console.error(`[BŁĄD] ${msg}`);
  process.exit(code);
};
const need = (v, what) => {
  if (!v) fail(`Brakuje argumentu: ${what}. Pomoc: xdp --help`, 2);
  return v;
};
const abs = (p) => path.resolve(String(p));

// ── polecenia ───────────────────────────────────────────────────────────────
async function cmdDoctor(opt) {
  const out = { version: core.version.read(), platform: process.platform, arch: process.arch, node: process.version, flavor: core.flavor.current().id };
  try {
    const x = await core.xdelta.locate(true);
    out.xdelta3 = { ok: true, version: x.version, path: x.path };
  } catch (e) {
    out.xdelta3 = { ok: false, error: e.message };
  }
  const h = await core.hdiffpatch.info(true);
  out.hdiffpatch = { ok: h.ok, version: h.version, diff: h.diff && h.diff.path, patch: h.patch && h.patch.path, error: h.errors.join(' ') || undefined };
  if (opt.json) return console.log(JSON.stringify(out, null, 2));
  console.log(`XDelta Folder Patcher ${out.version} · ${out.platform}/${out.arch} · Node ${out.node}`);
  console.log(out.xdelta3.ok ? `  xdelta3   OK  ${out.xdelta3.version}  (${out.xdelta3.path})` : `  xdelta3   BRAK  ${out.xdelta3.error}`);
  console.log(out.hdiffpatch.ok ? `  HDiffPatch OK  ${out.hdiffpatch.version}  (${out.hdiffpatch.diff})` : `  HDiffPatch BRAK  ${out.hdiffpatch.error || ''}`);
  if (!out.xdelta3.ok || !out.hdiffpatch.ok) {
    console.log('\nNaprawa: node scripts/get-xdelta.cjs && node scripts/get-hdiffpatch.cjs');
    console.log('         (Termux/Alpine: pkg install xdelta3 / apk add xdelta3 → node scripts/get-xdelta.cjs --system)');
  }
  process.exitCode = out.xdelta3.ok || out.hdiffpatch.ok ? 0 : 1;
}

async function cmdInfo(pos, opt) {
  const r = await core.apply.inspect(abs(need(pos[0], '<patch>')));
  if (opt.json) return console.log(JSON.stringify(r, null, 2));
  console.log(`Patch:       ${r.name || path.basename(pos[0])}`);
  if (r.description) console.log(`Opis:        ${r.description}`);
  console.log(`Silnik:      ${r.engineLabel || r.engine}`);
  console.log(`Utworzony:   ${r.createdAt || '?'}${r.createdWith ? ' (' + r.createdWith + ')' : ''}`);
  for (const k of Object.keys(r)) {
    if (['name', 'description', 'createdAt', 'createdWith', 'engine', 'engineLabel', 'xdelta', 'files', 'hashes'].includes(k)) continue;
    const v = r[k];
    if (v === null || v === undefined || typeof v === 'object') continue;
    console.log(`${k.padEnd(12)} ${typeof v === 'number' && /size|bytes/i.test(k) ? fmtSize(v) : v}`);
  }
  if (Array.isArray(r.files)) {
    console.log(`Pliki (${r.files.length}):`);
    for (const f of r.files.slice(0, 50)) console.log(`  ${f.path || f.name || JSON.stringify(f)}`);
    if (r.files.length > 50) console.log(`  … i ${r.files.length - 50} kolejnych`);
  }
}

async function cmdBuild(pos, opt) {
  const modifiedDir = abs(need(pos[0], '<zmodyfikowane>'));
  const originalDir = pos[1] ? abs(pos[1]) : '';
  let outFile = opt.o || opt.out;
  if (!outFile) fail('Podaj plik wynikowy: -o <patch.xdp>', 2);
  outFile = abs(outFile);
  const ext = core.flavor.current().patchExt;
  if (!/\.(xdp|hdp)$/i.test(outFile) && opt.format !== 'hdiff') outFile += '.' + ext;
  const standalone = !!opt.standalone;
  if (!standalone && !originalDir) fail('Podaj folder oryginału (albo użyj --standalone – patch z pełnymi kopiami, bez oryginału).', 2);
  const options = {
    engine: opt.engine,
    level: opt.level !== undefined ? parseInt(opt.level, 10) : undefined,
    standalone,
    includeIdentical: !!opt.identical,
    includeRootFolder: !!opt['root-folder'],
    keepLayout: !opt['no-layout'],
    output: opt.format,
  };
  if (opt.ignore) options.ignore = String(opt.ignore);
  if (opt.secondary) options.secondary = String(opt.secondary);
  for (const k of Object.keys(options)) if (options[k] === undefined) delete options[k];
  const ctx = makeCtx(!!opt.v);
  const r = await core.build.run({ modifiedDir, originalDir, outFile, name: opt.name, description: opt.description, options, appVersion: core.version.read() }, ctx);
  endProgress();
  const c = r.counts || {};
  console.log(`Gotowe: ${r.outFile || outFile}${r.patchSize ? ` (${fmtSize(r.patchSize)})` : ''}`);
  if (r.counts) console.log(`  delty: ${c.delta || 0} · nowe: ${c.added || 0} · bez zmian: ${c.identical || 0}${r.engine ? ' · silnik: ' + r.engine : ''}`);
  if (r.rawHdiff) console.log(`  surowe delty .hdiff: ${r.rawHdiff}`);
  if (r.message) console.log('  ' + r.message);
}

async function cmdApply(pos, opt) {
  const patchFile = abs(need(pos[0], '<patch>'));
  const rootDir = pos[1] ? abs(pos[1]) : '';
  const inplace = !!opt.inplace;
  const outDir = opt.o || opt.out ? abs(opt.o || opt.out) : '';
  if (!inplace && !outDir) fail('Podaj folder wyjściowy: -o <folder> (albo --inplace, aby zmienić pliki oryginału).', 2);
  const ctx = makeCtx(!!opt.v);
  const r = await core.apply.run(
    { patchFile, rootDir, mode: inplace ? 'inplace' : 'folder', outDir, backup: !opt['no-backup'], force: !!opt.force, useRootFolder: true, useLayout: true, verifyWritten: !opt['no-verify'] },
    ctx
  );
  endProgress();
  const c = r.counts;
  console.log(`${r.ok ? 'Gotowe' : 'Zakończono z błędami'}: ${r.outDir}`);
  console.log(`  załatane: ${c.patched} · dodane: ${c.added} · już OK: ${c.already} · brak źródła: ${c.missing} · niezgodne: ${c.mismatch} · błędy: ${c.failed}`);
  if (r.backupDir) console.log(`  kopia zapasowa: ${r.backupDir}`);
  if (r.verifiedWritten) console.log('  wynik sprawdzony sumami SHA-256 z patcha');
  if (!r.ok) process.exitCode = 1;
}

async function cmdCheck(pos, opt) {
  const patchFile = abs(need(pos[0], '<patch>'));
  const rootDir = abs(need(pos[1], '<oryginał>'));
  const ctx = makeCtx(!!opt.v);
  const r = await core.apply.verifyOriginal({ patchFile, rootDir }, ctx);
  endProgress();
  if (opt.json) console.log(JSON.stringify(r, null, 2));
  else console.log(`${r.ok ? 'ZGODNY' : 'NIEZGODNY'} – ${r.message}`);
  if (!r.ok) process.exitCode = 1;
}

async function cmdHash(pos, opt) {
  const target = abs(need(pos[0], '<plik|folder>'));
  const algos = core.checksum.normAlgos ? core.checksum.normAlgos(String(opt.algo || 'sha256').split(',')) : String(opt.algo || 'sha256').split(',');
  const st = await fs.promises.stat(target).catch(() => null);
  if (!st) fail(`Nie istnieje: ${target}`);
  const files = [];
  if (st.isFile()) files.push({ abs: target, rel: path.basename(target) });
  else {
    const walk = async (dir) => {
      for (const e of (await fs.promises.readdir(dir, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) await walk(p);
        else if (e.isFile()) files.push({ abs: p, rel: path.relative(target, p).split(path.sep).join('/') });
      }
    };
    await walk(target);
  }
  const res = [];
  for (const f of files) {
    const h = await core.checksum.hashFile(f.abs, algos);
    res.push({ path: f.rel, ...h });
    if (!opt.json) for (const a of algos) console.log(`${h[a]}  ${a}  ${f.rel}`);
  }
  if (opt.json) console.log(JSON.stringify(res, null, 2));
}

async function cmdRaw(pos, opt) {
  const oldFile = pos[0] === '-' ? '' : abs(need(pos[0], '<oryginał>'));
  const diffFile = abs(need(pos[1], '<delta.hdiff>'));
  const output = opt.o || opt.out ? abs(opt.o || opt.out) : '';
  if (!output) fail('Podaj wynik: -o <plik|folder>', 2);
  const ctx = makeCtx(!!opt.v);
  const isDir = (await fs.promises.stat(diffFile).catch(() => null))?.isDirectory();
  // folder z plikami .hdiff (wynik budowy „--format hdiff”) → delta folderów; pojedynczy plik .hdiff → hpatchz
  const r = isDir
    ? await core.rawhdiff.applyFolder({ deltaDir: diffFile, originalDir: oldFile, output, ctx })
    : await core.hdiffpatch.applyRaw({ oldFile, diffFile, output, ctx });
  endProgress();
  console.log(`Gotowe: ${r.output || r.outDir || output}${r.size ? ` (${fmtSize(r.size)})` : ''}`);
}

(async () => {
  const { pos, opt } = parseArgs(process.argv.slice(2));
  const cmd = (pos.shift() || '').toLowerCase();
  if (!cmd || opt.h || opt.help || cmd === 'help') return console.log(HELP);
  if (cmd === 'version' || opt.version) return console.log(core.version.read());
  const table = { doctor: cmdDoctor, info: cmdInfo, build: cmdBuild, apply: cmdApply, check: cmdCheck, hash: cmdHash, raw: cmdRaw };
  const fn = table[cmd];
  if (!fn) fail(`Nieznane polecenie „${cmd}”. Pomoc: xdp --help`, 2);
  if (cmd === 'doctor') await fn(opt);
  else await fn(pos, opt);
})().catch((e) => {
  endProgress();
  console.error(`[BŁĄD] ${e && e.message ? e.message : e}`);
  process.exit(e && e.cancelled ? 130 : 1);
});
