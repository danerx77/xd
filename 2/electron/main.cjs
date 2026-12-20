'use strict';
/**
 * Proces główny Electrona: okno, dialogi, IPC, uruchamianie zadań rdzenia.
 * Cała logika patchowania jest w electron/core/*.cjs.
 */
const { app, BrowserWindow, ipcMain, dialog, shell, Menu } = require('electron');
const path = require('path');
const fs = require('fs');
const core = require('./core/index.cjs');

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

function createWindow() {
  win = new BrowserWindow({
    width: 1240,
    height: 820,
    minWidth: 980,
    minHeight: 640,
    backgroundColor: '#070b17',
    title: 'XDelta Folder Patcher',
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
    version: app.getVersion(),
    platform: process.platform,
    userData: app.getPath('userData'),
  }));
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
      title: 'Wybierz plik patcha',
      defaultPath: defaultPath || undefined,
      properties: ['openFile'],
      filters: [{ name: 'Patch XDelta (*.xdp)', extensions: ['xdp'] }, { name: 'Wszystkie pliki', extensions: ['*'] }],
    });
    return r.canceled ? null : r.filePaths[0];
  });
  handle('dialog:savePatch', async ({ defaultPath }) => {
    const r = await dialog.showSaveDialog(win, {
      title: 'Zapisz patch jako…',
      defaultPath: defaultPath || 'patch.xdp',
      filters: [{ name: 'Patch XDelta (*.xdp)', extensions: ['xdp'] }],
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
    runJob((ctx) => core.build.run({ ...req, appVersion: app.getVersion() }, ctx))
  );
  handle('apply:inspect', ({ patchFile }) => core.apply.inspect(patchFile));
  handle('apply:analyze', (req) => runJob((ctx) => core.apply.analyze(req, ctx)));
  handle('apply:run', (req) => runJob((ctx) => core.apply.run(req, ctx)));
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
