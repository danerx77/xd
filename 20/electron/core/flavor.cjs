'use strict';
/**
 * Wydania programu (1.12.0) – ten sam kod, dwa programy:
 *   - `full`  – „XDelta Folder Patcher”: silnik xdelta3 ORAZ HDiffPatch (wybór w zakładce „Buduj”, stosowanie rozpoznaje silnik z patcha),
 *   - `hdiff` – „HDiff Folder Patcher”: osobny program, który zamiast xdelta używa WYŁĄCZNIE HDiffPatch (hdiffz / hpatchz).
 * Wydanie wybiera (kolejno): `setFlavor()` (testy) → zmienna `XDP_FLAVOR` → pole `xdpFlavor` w package.json
 * (electron-builder wstrzykuje je przez `extraMetadata` w electron-builder-hdiff.yml) → `full`.
 */
const fs = require('fs');
const path = require('path');

const FLAVORS = {
  full: {
    id: 'full',
    appName: 'XDelta Folder Patcher',
    shortName: 'XDelta Patcher',
    engines: ['xdelta3', 'hdiffpatch'],
    defaultEngine: 'xdelta3',
    settingsDir: 'xdelta-folder-patcher',
    patchExt: 'xdp',
    backupDir: '_xdp_backup',
  },
  hdiff: {
    id: 'hdiff',
    appName: 'HDiff Folder Patcher',
    shortName: 'HDiff Patcher',
    engines: ['hdiffpatch'],
    defaultEngine: 'hdiffpatch',
    settingsDir: 'hdiff-folder-patcher',
    // (1.16.0) wydanie HDiff nie pokazuje „xdp”: kontener patcha ma rozszerzenie .hdp (ten sam format), kopie zapasowe w _hdiff_backup
    patchExt: 'hdp',
    backupDir: '_hdiff_backup',
  },
};

let forced = null;
let fromPkg;

function readPkgFlavor() {
  if (fromPkg !== undefined) return fromPkg;
  fromPkg = '';
  try {
    const p = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'package.json'), 'utf8'));
    if (p && typeof p.xdpFlavor === 'string') fromPkg = p.xdpFlavor;
  } catch {
    /* brak package.json obok – wydanie domyślne */
  }
  return fromPkg;
}

function setFlavor(id) {
  forced = id && FLAVORS[id] ? id : null;
}

function current() {
  const id = forced || process.env.XDP_FLAVOR || readPkgFlavor() || 'full';
  return FLAVORS[id] || FLAVORS.full;
}

/** Wymusza zgodność silnika z wydaniem: wydanie „hdiff” nigdy nie użyje xdelta3 i odwrotnie (dla `engines`). */
function normEngine(requested) {
  const f = current();
  if (requested && f.engines.includes(requested)) return requested;
  return f.defaultEngine;
}

function assertAllowed(engine, what) {
  const f = current();
  if (!f.engines.includes(engine)) {
    const label = engine === 'hdiffpatch' ? 'HDiffPatch' : 'xdelta3';
    const other = engine === 'hdiffpatch' ? 'XDelta Folder Patcher (wydanie pełne)' : 'HDiff Folder Patcher';
    throw new Error(`${what || 'Ten patch'} używa silnika ${label}, którego ${f.appName} nie obsługuje. Otwórz go w programie: ${other}.`);
  }
}

module.exports = { FLAVORS, current, setFlavor, normEngine, assertAllowed };
