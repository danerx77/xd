'use strict';
/**
 * Proces główny Electrona: okno, dialogi, IPC, uruchamianie zadań rdzenia.
 * Cała logika patchowania jest w electron/core/*.cjs.
 */
const { app, BrowserWindow, ipcMain, dialog, shell, Menu } = require('electron');
const path = require('path');
const fs = require('fs');
const core = require('./core/index.cjs');

// (1.18.0) Linux: AppImage (brak SUID-owego chrome-sandbox) i środowiska bez user namespaces (np. Ubuntu 24.04 z AppArmor, uruchomienie jako root)
// nie uruchomią Chromium z piaskownicą systemową – wtedy wyłączamy ją jawnie. Okno nadal ma contextIsolation + sandbox renderera (patrz niżej).
// Ręcznie: XDP_NO_SANDBOX=1 (run.sh ustawia to samo przy uruchomieniu jako root).
if (process.platform === 'linux' && (process.env.APPIMAGE || process.env.XDP_NO_SANDBOX === '1')) app.commandLine.appendSwitch('no-sandbox');

const FL = core.flavor.current(); // (1.12.0) wydanie: 'full' (xdelta3 + HDiffPatch) albo 'hdiff' (tylko HDiffPatch)
if (FL.id !== 'full') app.setPath('userData', path.join(app.getPath('appData'), FL.appName.replace(/\s+/g, '')));

let win = null;
let currentJob = null; // { ctx }

const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');
function readSettings() {
  try {
    return JSON.parse(fs.readFileSync(settingsFile(), 'utf8'));
  } catch {
    return {};
  }
}
function writeSettings(s) {
  try {
    fs.mkdirSync(path.dirname(settingsFile()), { recursive: true });
    fs.writeFileSync(settingsFile(), JSON.stringify(s, null, 2));
  } catch {
    /* ignore */
  }
}

// (1.14.1) ikona okna (build/icon.png) – bez niej okno miało domyślną ikonę Electrona; plik jest też pakowany (electron-builder*.yml → files)
const WIN_ICON = path.join(__dirname, '..', 'build', 'icon.png');

function createWindow() {
  win = new BrowserWindow({
    width: 1240,
    height: 820,
    minWidth: 980,
    minHeight: 640,
    backgroundColor: '#070b17',
    title: FL.appName,
    icon: fs.existsSync(WIN_ICON) ? WIN_ICON : undefined,
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  win.once('ready-to-show', () => win.show());
  // upuszczenie pliku na okno nie może nawigować poza aplikację
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

  if (process.env.XDP_DEV_URL) win.loadURL(process.env.XDP_DEV_URL);
  else win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  win.on('closed', () => (win = null));
}

const send = (channel, data) => {
  if (win && !win.isDestroyed()) win.webContents.send(channel, data);
};

/** Rejestruje handler zwracający kopertę { ok, data | error }. */
function handle(channel, fn) {
  ipcMain.handle(channel, async (_e, payload) => {
    try {
      return { ok: true, data: await fn(payload || {}) };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : String(err), cancelled: !!(err && err.cancelled) };
    }
  });
}

/**
 * Patch może być zwykłym .xdp albo samodzielnym .exe (program + dopisany patch). Rdzeń czyta patch z .exe bezpośrednio
 * (okno w pliku) – NIC nie jest wypakowywane do %TEMP%. Funkcja zostaje jako punkt rozszerzeń (zwraca żądanie bez zmian).
 */
async function resolvePatch(req) {
  return req;
}

/** Uruchamia zadanie (tylko jedno naraz) z raportowaniem postępu do okna. */
async function runJob(fn) {
  if (currentJob) throw new Error('Inne zadanie jest jeszcze w toku.');
  const ctx = core.createContext({
    onProgress: (p) => send('job:progress', p),
    onLog: (l) => send('job:log', l),
  });
  currentJob = { ctx };
  try {
    return await fn(ctx);
  } finally {
    currentJob = null;
  }
}

function registerIpc() {
  handle('app:info', () => ({
    version: core.version.read(), // (1.16.0) z pliku VERSION, nie z package.json (tam bywa 0.0.0)
    platform: process.platform,
    userData: app.getPath('userData'),
    flavor: FL.id,
    patchExt: FL.patchExt,
    appName: FL.appName,
    engines: FL.engines,
    defaultEngine: FL.defaultEngine,
  }));
  // (1.12.0) stan silników: xdelta3 (xdelta3.exe) i HDiffPatch (hdiffz.exe + hpatchz.exe); wydanie „hdiff” nie pokazuje xdelta
  // (1.13.0) stan silników jest wyliczany w jednej funkcji – korzystają z niej engine:info i engine:install
  const engineInfo = async () => {
    const out = { flavor: FL.id, engines: FL.engines, defaultEngine: FL.defaultEngine };
    if (FL.engines.includes('xdelta3')) {
      try {
        const x = await core.xdelta.locate(true);
        out.xdelta3 = { ok: true, path: x.path, version: x.version };
      } catch (e) {
        out.xdelta3 = { ok: false, error: e.message };
      }
    }
    if (FL.engines.includes('hdiffpatch')) {
      const h = await core.hdiffpatch.info(true);
      out.hdiffpatch = {
        ok: h.ok,
        version: h.version,
        diffPath: h.diff && h.diff.path,
        patchPath: h.patch && h.patch.path,
        installing: h.installing,
        error: h.errors.join(' ') || undefined,
      };
    }
    return out;
  };
  handle('engine:info', engineInfo);
  // (1.13.0) pobranie HDiffPatch (hdiffz + hpatchz) do folderu danych użytkownika – gdy nie ma ich w bin/ ani w paczce
  handle('engine:install', async () => {
    core.hdiffpatch.resetInstallError();
    await core.hdiffpatch.install();
    return engineInfo();
  });
  // (1.13.0) surowa delta .hdiff (bez patcha .xdp): oryginał + .hdiff → wynik (hpatchz)
  // (1.14.0) oryginał może być też FOLDEREM (delta folderów HDIFF19), a wynik – folderem; wynik zawiera { isDir, files, kind }
  handle('hdiff:applyRaw', (req) =>
    runJob(async (ctx) => {
      // (1.15.0) delta z kluczem oryginału (3. rodzaj patcha jako same .hdiff): najpierw sprawdzamy oryginał, potem stosujemy bez oryginału
      const key = await core.rawhdiff.checkKey({ deltaPath: req.diffFile, originalPath: req.oldFile, ctx });
      return core.hdiffpatch.applyRaw({ oldFile: key ? '' : req.oldFile, diffFile: req.diffFile, output: req.output, ctx });
    }));
  // (1.14.0) folder z wieloma plikami .hdiff (wynik budowy „<nazwa>-hdiff”) + oryginał (folder/plik) → folder wynikowy
  handle('hdiff:applyFolder', (req) => runJob((ctx) => core.rawhdiff.applyFolder({ deltaDir: req.deltaDir, originalDir: req.originalDir, output: req.output, ctx })));
  // (1.14.0) opis pliku .hdiff (hpatchz -info) albo folderu z plikami .hdiff
  handle('hdiff:inspect', (req) => core.rawhdiff.inspectAny(req.path));
  handle('dialog:openHdiff', async ({ defaultPath }) => {
    const r = await dialog.showOpenDialog(win, {
      title: 'Wybierz plik delty HDiffPatch (.hdiff)',
      defaultPath: defaultPath || undefined,
      properties: ['openFile'],
      filters: [{ name: 'Delta HDiffPatch (*.hdiff, *.hpatch, *.diff)', extensions: ['hdiff', 'hpatch', 'diff'] }, { name: 'Wszystkie pliki', extensions: ['*'] }],
    });
    return r.canceled ? null : r.filePaths[0];
  });
  handle('dialog:saveAny', async ({ defaultPath, title }) => {
    const r = await dialog.showSaveDialog(win, { title: title || 'Zapisz wynik jako…', defaultPath: defaultPath || undefined });
    return r.canceled ? null : r.filePath;
  });
  handle('xdelta:info', async () => {
    try {
      const x = await core.xdelta.locate(true);
      return { ok: true, path: x.path, version: x.version };
    } catch (e) {
      return { ok: false, error: e.message };
    }
  });

  handle('settings:get', () => readSettings());
  handle('settings:set', (s) => {
    const merged = { ...readSettings(), ...s };
    writeSettings(merged);
    return merged;
  });

  handle('dialog:folder', async ({ title, defaultPath, createOk }) => {
    const r = await dialog.showOpenDialog(win, {
      title: title || 'Wybierz folder',
      defaultPath: defaultPath || undefined,
      properties: ['openDirectory', ...(createOk ? ['createDirectory'] : [])],
    });
    return r.canceled ? null : r.filePaths[0];
  });
  handle('dialog:openPatch', async ({ defaultPath }) => {
    const r = await dialog.showOpenDialog(win, {
      title: `Wybierz plik patcha (.${FL.patchExt} albo .hdiff)`,
      defaultPath: defaultPath || undefined,
      properties: ['openFile'],
      filters: [
        { name: 'Patch (*.xdp), delta HDiffPatch (*.hdiff) lub patcher (*.exe)', extensions: ['xdp', 'hdp', 'hdiff', 'hpatch', 'exe'] },
        { name: `Patch (*.${FL.patchExt}) lub samodzielny patcher (*.exe)`, extensions: [FL.patchExt, 'xdp', 'hdp', 'exe'] },
        { name: 'Wszystkie pliki', extensions: ['*'] },
      ],
    });
    return r.canceled ? null : r.filePaths[0];
  });
  // dowolny plik (tryb pary plików: np. 1.txt → 1.jpg)
  handle('dialog:file', async ({ title, defaultPath }) => {
    const r = await dialog.showOpenDialog(win, {
      title: title || 'Wybierz plik',
      defaultPath: defaultPath || undefined,
      properties: ['openFile'],
      filters: [{ name: 'Wszystkie pliki', extensions: ['*'] }],
    });
    return r.canceled ? null : r.filePaths[0];
  });
  handle('dialog:saveExe', async ({ defaultPath }) => {
    const r = await dialog.showSaveDialog(win, {
      title: 'Zapisz samodzielny patcher jako…',
      defaultPath: defaultPath || 'patcher.exe',
      filters: [{ name: 'Program (*.exe)', extensions: ['exe'] }],
    });
    return r.canceled ? null : r.filePath;
  });
  handle('dialog:savePatch', async ({ defaultPath }) => {
    const r = await dialog.showSaveDialog(win, {
      title: 'Zapisz patch jako…',
      defaultPath: defaultPath || `patch.${FL.patchExt}`,
      filters: [{ name: `Patch (*.${FL.patchExt})`, extensions: [FL.patchExt] }],
    });
    return r.canceled ? null : r.filePath;
  });

  handle('fs:stat', async ({ path: p }) => {
    try {
      const st = await fs.promises.stat(p);
      return { exists: true, isDir: st.isDirectory(), isFile: st.isFile(), size: st.size };
    } catch {
      return { exists: false, isDir: false, isFile: false, size: 0 };
    }
  });
  handle('shell:open', async ({ path: p }) => {
    const err = await shell.openPath(p);
    if (err) throw new Error(err);
    return true;
  });
  handle('shell:show', ({ path: p }) => {
    shell.showItemInFolder(p);
    return true;
  });

  handle('build:analyze', (req) => runJob((ctx) => core.build.analyze(req, ctx)));
  handle('build:run', (req) =>
    runJob((ctx) => core.build.run({ ...req, appVersion: core.version.read() }, ctx))
  );
  handle('apply:inspect', async (req) => core.apply.inspect((await resolvePatch(req)).patchFile));
  handle('apply:analyze', async (req) => {
    const r = await resolvePatch(req);
    return runJob((ctx) => core.apply.analyze(r, ctx));
  });
  handle('apply:run', async (req) => {
    const r = await resolvePatch(req);
    return runJob((ctx) => core.apply.run(r, ctx));
  });
  // (1.10.0) zgodność wskazanego oryginału z patchem – pokazywana pod polem „Oryginał” (opis oryginału z patcha albo sumy SHA-256 delt)
  handle('apply:verifyOriginal', async (req) => {
    const r = await resolvePatch(req);
    return runJob((ctx) => core.apply.verifyOriginal(r, ctx));
  });
  // samodzielny patcher .exe (Lite + wbudowany patch)
  handle('exe:stub', () => {
    try {
      return { ok: true, path: core.exe.findStub() };
    } catch (e) {
      return { ok: false, error: e.message };
    }
  });
  handle('patch:makeExe', async ({ patchFile, outFile }) => {
    if (!patchFile || !outFile) throw new Error('Wskaż plik patcha i miejsce zapisu .exe.');
    const r = await resolvePatch({ patchFile });
    return core.exe.makeExe({ patchFile: r.patchFile, outFile });
  });
  // sumy kontrolne (od 1.5.0)
  handle('checksum:compute', (req) => runJob((ctx) => core.checksum.compute(req, ctx)));
  handle('checksum:verify', (req) => runJob((ctx) => core.checksum.verifyOne(req, ctx)));
  handle('checksum:verifyList', (req) => runJob((ctx) => core.checksum.verifyList(req, ctx)));
  handle('checksum:saveList', (req) => core.checksum.saveList(req));
  handle('checksum:detect', ({ value }) => ({ algo: core.checksum.detectAlgo(value), hex: core.checksum.normHex(value) }));
  handle('patch:verify', (req) => runJob((ctx) => core.apply.verifyPatch(req, ctx)));
  handle('patch:hashes', (req) => runJob((ctx) => core.apply.patchHashes(req, ctx)));
  handle('patch:extract', async ({ patchFile, outFile }) => {
    if (!patchFile || !outFile) throw new Error('Wskaż samodzielny .exe oraz miejsce zapisu patcha.');
    return core.exe.extractPayload(patchFile, outFile);
  });
  handle('dialog:saveXdp', async ({ defaultPath }) => {
    const r = await dialog.showSaveDialog(win, {
      title: 'Wypakuj patch do…',
      defaultPath: defaultPath || `patch.${FL.patchExt}`,
      filters: [{ name: `Patch (*.${FL.patchExt})`, extensions: [FL.patchExt] }],
    });
    return r.canceled ? null : r.filePath;
  });
  handle('dialog:saveList', async ({ defaultPath, format }) => {
    const ext = format === 'sfv' ? 'sfv' : format === 'bsd' ? 'txt' : 'sha256';
    const r = await dialog.showSaveDialog(win, {
      title: 'Zapisz listę sum jako…',
      defaultPath: defaultPath || `sumy.${ext}`,
      filters: [{ name: 'Lista sum', extensions: [ext, 'txt', 'md5', 'sha1', 'sha256', 'sfv'] }, { name: 'Wszystkie pliki', extensions: ['*'] }],
    });
    return r.canceled ? null : r.filePath;
  });
  handle('dialog:openList', async ({ defaultPath }) => {
    const r = await dialog.showOpenDialog(win, {
      title: 'Wybierz plik z listą sum',
      defaultPath: defaultPath || undefined,
      properties: ['openFile'],
      filters: [{ name: 'Lista sum (*.sha256, *.md5, *.sha1, *.sfv, *.txt)', extensions: ['sha256', 'sha512', 'sha1', 'md5', 'sfv', 'txt'] }, { name: 'Wszystkie pliki', extensions: ['*'] }],
    });
    return r.canceled ? null : r.filePaths[0];
  });
  handle('job:cancel', () => {
    if (currentJob) currentJob.ctx.cancel();
    return true;
  });
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });
  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    core.hdiffpatch.setUserDir(path.join(app.getPath('userData'), 'bin')); // (1.13.0) tu trafia automatycznie pobrany HDiffPatch
    registerIpc();
    createWindow();
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });
  app.on('window-all-closed', () => {
    if (currentJob) currentJob.ctx.cancel();
    if (process.platform !== 'darwin') app.quit();
  });
}
