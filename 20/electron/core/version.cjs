'use strict';
/**
 * Wersja programu (1.16.0) – jedno źródło prawdy: plik `VERSION` w korzeniu projektu.
 *
 * Dlaczego nie `package.json`? W środowiskach, które nadpisują `package.json` szablonem (pole `version` = "0.0.0"),
 * numer wersji programu i nazwy plików `.exe` zamieniały się w „0.0.0”. `VERSION` jest odporny na takie nadpisanie.
 * Kolejność: zmienna `XDP_VERSION` → plik `VERSION` (obok `electron/`, w paczce asar też) → `package.json` (tylko gdy ≠ 0.0.0) → '1.0.0'.
 */
const fs = require('fs');
const path = require('path');

const FALLBACK = '1.0.0';

function clean(text) {
  const m = /\d+\.\d+\.\d+/.exec(String(text || ''));
  return m && m[0] !== '0.0.0' ? m[0] : '';
}

function read() {
  const env = clean(process.env.XDP_VERSION);
  if (env) return env;
  const root = path.join(__dirname, '..', '..');
  try {
    const v = clean(fs.readFileSync(path.join(root, 'VERSION'), 'utf8'));
    if (v) return v;
  } catch {
    /* brak pliku VERSION – próbujemy package.json */
  }
  try {
    const v = clean(JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version);
    if (v) return v;
  } catch {
    /* brak package.json */
  }
  return FALLBACK;
}

module.exports = { read, clean, FALLBACK };
