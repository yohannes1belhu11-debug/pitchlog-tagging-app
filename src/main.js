const { app, BrowserWindow, ipcMain, dialog, powerMonitor, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const http = require('http');
const { pathToFileURL } = require('url');

let mainWindow;
let detachedVideoWindow = null;

// ===========================================================================
// QA FIX F1 (spec §11, V1.1): the renderer must be served from a REAL origin.
// YouTube's embed refuses the JS-API session from a file:// page — error 153,
// the catch-22 proven in the architect repro (renderer-only playerVars fixes
// all fail; see spec §11). The app therefore serves ITSELF from a LOOPBACK
// http origin (127.0.0.1 only — never a routable interface) and streams local
// video through the same origin with HTTP Range support (seeking depends on
// it). The DETACHED window keeps loadFile (§5.6 — local-only, file://).
// CSP: unchanged — under the new origin 'self' IS this server.
// ===========================================================================
let appServerPort = null; // bound once; reused when createWindow runs again

function startAppServerAndLoad(win) {
  if (appServerPort !== null) {
    // Already serving (activate re-created the window): just load.
    if (win && typeof win.loadURL === 'function') {
      win.loadURL('http://127.0.0.1:' + appServerPort + '/index.html');
    }
    return;
  }
  const MEDIA_EXT = /\.(mp4|webm|mkv|mov|m4v|avi|ogv)$/i;
  const MEDIA_MIME = {
    '.mp4': 'video/mp4', '.webm': 'video/webm', '.mkv': 'video/x-matroska',
    '.mov': 'video/quicktime', '.m4v': 'video/x-m4v', '.avi': 'video/x-msvideo',
    '.ogv': 'video/ogg'
  };
  const STATIC_MIME = {
    '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png',
    '.ico': 'image/x-icon', '.json': 'application/json'
  };

  const server = http.createServer((req, res) => {
    try {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.writeHead(405, { Allow: 'GET, HEAD' });
        res.end();
        return;
      }
      const url = new URL(req.url, 'http://127.0.0.1');
      if (url.pathname === '/local-media') {
        // §11: streams a local video the renderer already obtained through
        // the OS dialog. The extension whitelist + the is-file check bound
        // the route (accepted residual per §11: single-user local tool on a
        // loopback-only bind).
        const f = url.searchParams.get('f') || '';
        const ext = path.extname(f).toLowerCase();
        if (!f || !MEDIA_EXT.test(ext)) {
          res.writeHead(400, { 'Content-Type': 'text/plain' });
          res.end('local-media: missing or unsupported media extension');
          return;
        }
        fs.stat(f, (statErr, st) => {
          if (statErr || !st.isFile()) {
            res.writeHead(404, { 'Content-Type': 'text/plain' });
            res.end('local-media: file not found');
            return;
          }
          const size = st.size;
          const baseHeaders = {
            'Content-Type': MEDIA_MIME[ext] || 'application/octet-stream',
            'Accept-Ranges': 'bytes',
            'Cache-Control': 'no-store'
          };
          const m = req.headers.range ? /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range).trim()) : null;
          if (req.headers.range && !m) {
            res.writeHead(416, { 'Content-Range': 'bytes */' + size });
            res.end();
            return;
          }
          let start = 0;
          let end = size - 1;
          let partial = false;
          if (m) {
            if (m[1] === '' && m[2] === '') {
              res.writeHead(416, { 'Content-Range': 'bytes */' + size });
              res.end();
              return;
            }
            if (m[1] === '') {
              // suffix form: bytes=-S (final S bytes)
              const suffix = parseInt(m[2], 10);
              if (suffix <= 0) {
                res.writeHead(416, { 'Content-Range': 'bytes */' + size });
                res.end();
                return;
              }
              start = Math.max(0, size - suffix);
            } else {
              start = parseInt(m[1], 10);
              end = m[2] === '' ? size - 1 : Math.min(parseInt(m[2], 10), size - 1);
              if (start > end || start >= size) {
                res.writeHead(416, { 'Content-Range': 'bytes */' + size });
                res.end();
                return;
              }
            }
            partial = true;
          }
          const headers = Object.assign({}, baseHeaders);
          if (partial) {
            headers['Content-Range'] = 'bytes ' + start + '-' + end + '/' + size;
            headers['Content-Length'] = String(end - start + 1);
            res.writeHead(206, headers);
          } else {
            headers['Content-Length'] = String(size);
            res.writeHead(200, headers);
          }
          if (req.method === 'HEAD') {
            res.end();
            return;
          }
          const stream = fs.createReadStream(f, partial ? { start: start, end: end } : undefined);
          stream.on('error', () => { try { res.end(); } catch (e2) {} });
          stream.pipe(res);
        });
        return;
      }
      // Static service of the app directory — traversal refused.
      let rel = decodeURIComponent(url.pathname);
      if (rel === '/' || rel === '') rel = '/index.html';
      const abs = path.normalize(path.join(__dirname, rel));
      if (abs !== __dirname && !abs.startsWith(__dirname + path.sep)) {
        res.writeHead(403, { 'Content-Type': 'text/plain' });
        res.end('forbidden');
        return;
      }
      fs.readFile(abs, (readErr, data) => {
        if (readErr) {
          res.writeHead(404, { 'Content-Type': 'text/plain' });
          res.end('not found');
          return;
        }
        res.writeHead(200, { 'Content-Type': STATIC_MIME[path.extname(abs).toLowerCase()] || 'application/octet-stream' });
        res.end(req.method === 'HEAD' ? undefined : data);
      });
    } catch (e) {
      try {
        res.writeHead(500, { 'Content-Type': 'text/plain' });
        res.end('internal error');
      } catch (e2) {}
    }
  });

  // Ports 8931→8940 on EADDRINUSE. Exhaustion fails HONESTLY (dialog +
  // quit) — never a silent file:// fallback (that would reintroduce the
  // error-153 refusal this server exists to fix).
  let attempt = 0;
  const tryListen = () => {
    const port = 8931 + attempt;
    server.once('error', (err) => {
      if (err && err.code === 'EADDRINUSE' && attempt < 9) {
        attempt += 1;
        tryListen();
      } else {
        dialog.showErrorBox('ETHIO ELECTRIC', 'The app could not start its internal server (ports 8931-8940 busy). ' + (err && err.message ? err.message : ''));
        app.quit();
      }
    });
    server.listen(port, '127.0.0.1', () => {
      server.removeAllListeners('error');
      appServerPort = port;
      // unref: plain-Node harnesses that drive createWindow() must exit
      // cleanly; the real app stays alive through its windows.
      server.unref();
      if (win && typeof win.loadURL === 'function') {
        win.loadURL('http://127.0.0.1:' + port + '/index.html');
      }
    });
  };
  tryListen();
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 860,
    minWidth: 1000,
    minHeight: 640,
    backgroundColor: '#ffffff', /* P2: matches the default sunlight theme (no dark boot flash) */
    autoHideMenuBar: true,
    icon: path.join(__dirname, 'assets', 'icon.png'), /* P2: packaged with src/** (build/ is not packaged) — window + taskbar icon */
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  // QA FIX F1 (§11): the main window is served from the loopback origin
  // (startAppServerAndLoad above). The detached window keeps loadFile (§5.6).
  startAppServerAndLoad(mainWindow);

  // --- Safe-close protection ---
  // Intercept the OS close (X button, Alt+F4, taskbar close). Instead of
  // closing immediately, ask the renderer whether the session is dirty. The
  // renderer's 'close:requested' handler decides:
  //   - if the session is clean, close immediately
  //   - if the session is dirty, show the unsaved-changes modal; the user's
  //     choice (Save / Don't save / Cancel) is communicated back via
  //     'close:proceed' (force close) or no response (Cancel = stay open)
  //
  // A `forceClose` flag breaks the loop when the renderer explicitly tells
  // us to proceed (so we don't re-intercept the resulting close event).
  mainWindow.forceClose = false;

  mainWindow.on('close', (e) => {
    if (mainWindow.forceClose) return; // renderer already approved the close
    e.preventDefault();
    // Defer the IPC send out of the close event handler. Sending synchronously
    // during the event can cause issues in some Electron versions.
    setImmediate(() => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('close:requested');
      }
    });
  });

  mainWindow.on('closed', () => {
    if (detachedVideoWindow) {
      detachedVideoWindow.close();
    }
    mainWindow = null;
  });
}

// --- R2-C-4: power/suspend lifecycle flush (architect ruling F4) ---
// OS suspend/shutdown events are ADDITIONAL triggers for the EXISTING
// flush semantics — never a new, independent save architecture
// (save-flow specification, Part F ruling F4 / Part G.1 R2-C-4; shrinks
// risk B1's hard-kill window). The main process only ASKS the renderer
// to flush: a one-way 'autosave:flush-requested' message, the exact
// pattern the safe-close handshake already uses for 'close:requested'.
// The renderer then runs its existing flushAutosaveSync() (the
// beforeunload path), which sendSyncs the write — or the stale-delete —
// back through the existing 'autosave:flush-sync' handler below.
// Best-effort by design (B1's documented bounded residual): if the
// window is gone there is nothing to ask and this is a silent no-op.
// Explicitly OUT of scope (F4/G.2): no resume handling, no lock-screen
// handling, no new UI, no main-process independent autosave, no draining
// of in-flight async writes, no fsync, no change to any existing
// debounce/close/recovery behavior — a power event that never arrives
// changes nothing.
function requestRendererAutosaveFlush() {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('autosave:flush-requested');
  }
}

// --- R2-C-1: Single-instance protection (architect ruling F2) ---
// PitchLog is a single-instance application (save-flow specification,
// Part F ruling F2 / Part G.1). The first process to launch acquires the
// OS-level single-instance lock and owns the app — including the userData
// persistence files (autosave.json, squad.json). Any further launch fails
// to acquire the lock and exits below, before a window is ever created,
// so two processes can never write those files concurrently.
const gotTheLock = app.requestSingleInstanceLock();

if (!gotTheLock) {
  // Second instance: quit immediately. No window, no UI initialization,
  // no interference with the first instance (which holds the lock and
  // retains all persistence and renderer behavior).
  app.quit();
} else {
  // First instance: a second launch was attempted while we are running.
  // Electron delivers it here as 'second-instance' — restore our existing
  // window (un-minimizing it if needed) and focus it instead of ever
  // creating a second main window. The detached-video window belongs to
  // this instance's window lifecycle and is deliberately untouched.
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  // R2-C-4 (F4): register the power lifecycle listeners in the SAME,
  // single whenReady chain — never inside createWindow(), which the
  // 'activate' handler below can run again (duplicate listeners). They
  // are registered exactly once per process, after the app is ready
  // (powerMonitor is only usable then), and only in the lock-owning
  // first instance (the second launch quits above before reaching here).
  app.whenReady().then(() => {
    createWindow();
    powerMonitor.on('suspend', requestRendererAutosaveFlush);
    powerMonitor.on('shutdown', requestRendererAutosaveFlush);
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
}

// --- Schema versioning & migration (moved to src/session-schema.js, W2-a) ---
//
// The full ladder (v0→v1 … v4→v5) plus the W2-a v5→v6 step now lives in
// the shared pure module src/session-schema.js (window.SessionSchema /
// module.exports) so the ELECTRON and BROWSER persistence paths migrate
// with one authority (spec PitchLog-SESSION-SCHEMA-v1.0 §5.1–5.3: the
// web shim previously skipped every migration). The main process keeps
// the file-reading layer and delegates; CURRENT_SCHEMA_VERSION aliases
// the shared constant so save-stamping and the squad version check keep
// working unchanged.

const SessionSchema = require('./session-schema.js');
const CURRENT_SCHEMA_VERSION = SessionSchema.SESSION_SCHEMA_VERSION;

function migrateSessionData(data) {
  return SessionSchema.migrateSessionData(data);
}


// Migrate squad data. The original squad.json was a bare JSON array of
// player objects. The new format is a wrapper object:
//   { __schemaVersion: 1, players: [ ... ] }
// The loader accepts both formats transparently and always returns the
// current-version wrapper shape. The renderer's squad:load handler
// receives the players array (backward-compatible with the original
// expectation that squad:load returns an array).
function migrateSquadData(data) {
  // v0: bare array
  if (Array.isArray(data)) {
    const players = data.map((p) => {
      if (!p || typeof p !== 'object' || Array.isArray(p)) return null;
      return {
        id: (typeof p.id === 'string') ? p.id : ('player_' + Math.random().toString(36).slice(2, 10)),
        number: (typeof p.number === 'string') ? p.number : String(p.number ?? ''),
        name: (typeof p.name === 'string') ? p.name : 'Unknown'
      };
    }).filter(Boolean);
    return { __schemaVersion: 1, players };
  }

  // v1+: wrapped object
  if (data && typeof data === 'object' && !Array.isArray(data)) {
    const fileVersion = (typeof data.__schemaVersion === 'number') ? data.__schemaVersion : 0;
    if (fileVersion > CURRENT_SCHEMA_VERSION) {
      throw new Error(
        'The squad file was saved by a newer version of ETHIO ELECTRIC ' +
        '(schema v' + fileVersion + '). Please update ETHIO ELECTRIC.'
      );
    }
    if (fileVersion === CURRENT_SCHEMA_VERSION) {
      return data;
    }
    // v0 wrapped object (shouldn't happen, but handle defensively)
    const players = Array.isArray(data.players) ? data.players : [];
    return { __schemaVersion: 1, players };
  }

  // Neither array nor object — empty squad
  return { __schemaVersion: 1, players: [] };
}

// --- File operations, invoked from the renderer via preload.js ---

// Let the user pick a video file from disk. Returns the local file path
// (renderer loads it directly via a file:// URL).
ipcMain.handle('dialog:openVideo', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Open match video',
    properties: ['openFile'],
    filters: [
      { name: 'Video files', extensions: ['mp4', 'mov', 'mkv', 'avi', 'webm'] }
    ]
  });
  if (result.canceled || result.filePaths.length === 0) return null;
  const filePath = result.filePaths[0];
  return { path: filePath, url: pathToFileURL(filePath).toString() };
});

// --- R2-C-2: save-over .bak backup (architect ruling F3) ---
// Before a manual session save overwrites an existing destination, the
// existing file is preserved as <destination>.bak — exactly one backup
// generation holding the immediately previous successful saved version
// (save-flow specification, Part F ruling F3 / Part G.1 R2-C-2; closes
// risk B6). A brand-new destination gets NO .bak. The backup is
// fail-closed: if the copy cannot be completed, the error propagates and
// the save aborts BEFORE the atomic overwrite, so a destination is never
// replaced by a save whose backup failed. The .bak is plain session JSON
// at the same schema version — recoverable via "Load session" with zero
// new read-path code (C.3/INC-3). copyFile's default mode overwrites an
// existing .bak, which is exactly the single-generation ruling (no
// rotation, no .bak.bak chains).
async function backupExistingSessionFile(dstPath) {
  try {
    await fs.promises.access(dstPath);
  } catch (err) {
    // ENOENT = the destination does not exist yet: a brand-new session
    // file gets no backup (F3). Any other error means existence could not
    // be determined — fail closed rather than overwrite unbacked-up data.
    if (err && err.code === 'ENOENT') return;
    throw err;
  }
  await fs.promises.copyFile(dstPath, dstPath + '.bak');
}

// Save the current tag session (event log) to a JSON file chosen by the user.
// Stamps __schemaVersion and __savedAt so the file is self-describing and
// can be migrated by future versions of MatchTag.
// Uses fs.promises (async) so the main process doesn't block during I/O.
ipcMain.handle('file:saveSession', async (_event, sessionData) => {
  const result = await dialog.showSaveDialog(mainWindow, {
    title: 'Save tagging session',
    defaultPath: 'match-session.json',
    filters: [{ name: 'JSON', extensions: ['json'] }]
  });
  if (result.canceled || !result.filePath) return { canceled: true };

  const stamped = Object.assign({}, sessionData, {
    __schemaVersion: CURRENT_SCHEMA_VERSION,
    __savedAt: new Date().toISOString()
  });
  // Atomic write (same strategy as the autosave/squad writers): write the
  // new content to a temp file in the same directory, then rename it over
  // the destination. If the write or rename fails, the existing session
  // file is left untouched and the temp file is cleaned up.
  try {
    // R2-C-2 (F3): back up the existing destination to <name>.bak BEFORE
    // the overwrite. Runs first and fail-closed — if the backup copy
    // fails, the catch below surfaces the native error and the atomic
    // overwrite never runs (the destination stays intact).
    await backupExistingSessionFile(result.filePath);
    await writeFileAtomic(result.filePath + '.tmp', result.filePath, JSON.stringify(stamped, null, 2));
    return { canceled: false, filePath: result.filePath };
  } catch (err) {
    dialog.showErrorBox('Save failed', err && err.message ? err.message : 'Could not write the session file.');
    // The renderer treats this exactly like the pre-fix failure result
    // (canceled => session stays dirty, autosave stays intact). The extra
    // `error` field makes an actual write failure distinguishable from a
    // user cancel without changing any renderer behavior.
    return { canceled: true, error: err && err.message ? err.message : 'Could not write the session file.' };
  }
});

// R2-A: sanitize a renderer-suggested default file name for the save dialog.
// Defense in depth only — the renderer already sanitizes. Keeps just the
// base name (any smuggled path is dropped), strips Windows-invalid
// characters, and falls back to the legacy default.
function sanitizeCsvDefaultName(name, fallback) {
  const fb = (typeof fallback === 'string' && fallback) ? fallback : 'match-events.csv';
  if (typeof name !== 'string') return fb;
  const base = name.split(/[\\/]/).pop() || '';
  const cleaned = base
    .replace(/[<>:"/\\|?*\x00-\x1f]+/g, '_')
    .replace(/_{2,}/g, '_')
    .replace(/^[\s._]+/, '')
    .replace(/[\s._]+$/, '')
    .slice(0, 80);
  return cleaned || fb;
}

// Export the event log as CSV for use elsewhere (spreadsheets, other tools).
// Uses fs.promises (async) so the main process doesn't block during I/O.
// R2-A export hygiene:
//   - The renderer passes a suggested default file NAME (export kind + match
//     metadata) so every export type gets a deterministic, distinguishable
//     suggestion; it is sanitized again here (never trust the renderer with
//     a path — only the base name survives) and falls back to the legacy
//     'match-events.csv'.
//   - The file is written UTF-8 WITH BOM — an encoding marker only. The CSV
//     string, its escaping, and every column/row semantic are untouched
//     (the BOM never enters any CSV string the engines/renderer produce).
//   - A write failure now also returns { canceled: true, error } (the same
//     pattern file:saveSession already uses) so the renderer can toast the
//     failure with the original message; the native error box is unchanged.
ipcMain.handle('file:exportCsv', async (_event, csvString, defaultName) => {
  const result = await dialog.showSaveDialog(mainWindow, {
    title: 'Export events as CSV',
    defaultPath: sanitizeCsvDefaultName(defaultName),
    filters: [{ name: 'CSV', extensions: ['csv'] }]
  });
  if (result.canceled || !result.filePath) return { canceled: true };

  try {
    // BOM only for real string payloads — anything else keeps failing
    // inside writeFile exactly like before (no silent 'undefined' file).
    const payload = (typeof csvString === 'string') ? '\ufeff' + csvString : csvString;
    await fs.promises.writeFile(result.filePath, payload, 'utf-8');
    return { canceled: false, filePath: result.filePath };
  } catch (err) {
    dialog.showErrorBox('Export failed', err && err.message ? err.message : 'Could not write the CSV file.');
    return { canceled: true, error: err && err.message ? err.message : 'Could not write the CSV file.' };
  }
});

// Season coach report (register P3 item 4d, phase 2 — PR #28): save dialog →
// fs.promises write of the self-contained report HTML → open in the system
// browser (the browser IS the preview, and the report's @page A4 print CSS
// makes Ctrl+P the PDF step — the exportDashboardPdf convention). Canceled ⇒
// { canceled: true }; failures follow the exportCsv convention (error box +
// { canceled: true, error }). The suggested name is sanitized again here with
// its own fallback (R2-A defense in depth — never trust the renderer with a
// path; only the base name survives).
ipcMain.handle('file:exportReportHtml', async (_event, htmlString, defaultName) => {
  const result = await dialog.showSaveDialog(mainWindow, {
    title: 'Export coach report',
    defaultPath: sanitizeCsvDefaultName(defaultName, 'season-coach-report.html'),
    filters: [{ name: 'HTML', extensions: ['html'] }]
  });
  if (result.canceled || !result.filePath) return { canceled: true };

  try {
    await fs.promises.writeFile(result.filePath, (typeof htmlString === 'string') ? htmlString : '', 'utf-8');
    await shell.openPath(result.filePath);
    return { canceled: false, filePath: result.filePath };
  } catch (err) {
    dialog.showErrorBox('Export failed', err && err.message ? err.message : 'Could not write the report file.');
    return { canceled: true, error: err && err.message ? err.message : 'Could not write the report file.' };
  }
});

// M4 (spec §17.2): Export the OPEN dashboard as a PDF — save dialog →
// printToPDF of the sender (the §15 print CSS applies as-is: printToPDF
// renders print-media styles, and the renderer holds the print-mode class
// across the round-trip) → fs.promises write → open in the system viewer
// (the viewer IS the preview — the §15.1 print-dialog defect fix).
// displayHeaderFooter stays FALSE: the §15.3 print header is the document
// header, and no browser URL/date stamps may appear. Canceled ⇒
// { ok: false, canceled: true }; failures follow the exportCsv convention
// (error box + { ok: false }). The suggested name is sanitized again here
// with its own fallback (R2-A defense in depth — never trust the renderer
// with a path; only the base name survives).
ipcMain.handle('file:exportDashboardPdf', async (event, payload) => {
  const suggested = (payload && typeof payload.suggestedName === 'string') ? payload.suggestedName : '';
  const result = await dialog.showSaveDialog(mainWindow, {
    title: 'Export dashboard as PDF',
    defaultPath: sanitizeCsvDefaultName(suggested, 'pitchlog-dashboard.pdf'),
    filters: [{ name: 'PDF', extensions: ['pdf'] }]
  });
  if (result.canceled || !result.filePath) return { ok: false, canceled: true };

  try {
    const data = await event.sender.printToPDF({
      printBackground: true,
      pageSize: 'A4',
      margins: { top: 0.4, bottom: 0.4, left: 0.4, right: 0.4 }
    });
    await fs.promises.writeFile(result.filePath, data);
    await shell.openPath(result.filePath);
    return { ok: true, filePath: result.filePath };
  } catch (err) {
    dialog.showErrorBox('Export failed', err && err.message ? err.message : 'Could not write the PDF file.');
    return { ok: false };
  }
});

// Export a clip playlist: writes a CSV reference and an ffmpeg .bat script
// into a folder the user picks, so they don't have to save two files separately.
// Uses fs.promises (async) so the main process doesn't block during I/O.
// R2-B export-hygiene follow-up: clip_playlist.csv now gets the same UTF-8
// BOM treatment as the other CSV exports (an encoding marker only — the CSV
// string, its escaping, and every cell stay byte-identical), so Excel reads
// Amharic labels correctly. The companion cut_clips.bat stays STRICTLY
// BOM-free: cmd.exe fails on a BOM in front of '@echo off'.
ipcMain.handle('file:exportClipPlaylist', async (_event, { csv, script }) => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Choose a folder to save the clip playlist',
    properties: ['openDirectory', 'createDirectory']
  });
  if (result.canceled || result.filePaths.length === 0) return { canceled: true };

  const dir = result.filePaths[0];
  try {
    // BOM only for a real string payload — same guard as file:exportCsv.
    const csvPayload = (typeof csv === 'string') ? '\ufeff' + csv : csv;
    await fs.promises.writeFile(path.join(dir, 'clip_playlist.csv'), csvPayload, 'utf-8');
    await fs.promises.writeFile(path.join(dir, 'cut_clips.bat'), script, 'utf-8');
    return { canceled: false, dir };
  } catch (err) {
    dialog.showErrorBox('Export failed', err && err.message ? err.message : 'Could not write the clip playlist files.');
    return { canceled: true };
  }
});

// One-click session archive (fresh-menu item 4, register SA, spec
// docs/session-archive-specification.md — PitchLog-SESSION-ARCHIVE-v1.0):
// a dated backup of every loaded session file in one action. The renderer
// sends the loaded sessions' source paths (the stamps THIS process wrote on
// load — trust in origin, never in content; every entry is still validated
// through the shared module's planArchive). Flow: ONE directory picker (the
// exportClipPlaylist precedent) → a dated archive folder (the module's
// archiveFolderName law; -2, -3 … when today's folder already exists) →
// every file copied VERBATIM with fs.promises.copyFile (a byte-for-byte
// backup of the file as saved — NEVER a re-serialization: recoverable via
// "Load session" with zero new read-path code, the R2-C-2 .bak
// recoverability law) → a manifest (the module's buildArchiveManifest
// shape) mapping every archived name to its source path → the folder opens
// in the file manager when at least one file copied (the exportReportHtml
// artifact-opens precedent). Per-file failures never abort the batch (the
// loadMultipleSessions skip law) and are always reported; nothing the
// renderer sent is silently dropped. Canceled ⇒ { canceled: true } (silent
// on the renderer side by law).
ipcMain.handle('sessions:archive', async (_event, payload) => {
  // One implementation, two consumers (the session-schema.js precedent):
  // main requires the SAME pure module the renderer loads.
  const SessionArchive = require('./session-archive.js');

  const plan = SessionArchive.planArchive(
    (payload && Array.isArray(payload.files)) ? payload.files : []);
  if (plan.entries.length === 0) return { canceled: true }; // nothing to archive (the renderer guards; defensive)

  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Choose where to save the session archive',
    properties: ['openDirectory', 'createDirectory']
  });
  if (result.canceled || result.filePaths.length === 0) return { canceled: true };

  const parent = result.filePaths[0];
  const now = new Date();
  // The dated folder: the module's naming law; -2, -3 … when today's
  // folder already exists (bounded; a file squatting on the name counts).
  let archiveDir = null;
  for (let attempt = 1; attempt <= 99 && !archiveDir; attempt++) {
    const candidate = path.join(parent, SessionArchive.archiveFolderName(now, attempt));
    try {
      await fs.promises.access(candidate); // exists (file or folder) → try the next suffix
    } catch (e) {
      archiveDir = candidate; // free — take it
    }
  }
  if (!archiveDir) {
    const msg = 'Could not find a free archive folder name in ' + parent + '.';
    dialog.showErrorBox('Session archive failed', msg);
    return { canceled: true, error: msg };
  }
  try {
    await fs.promises.mkdir(archiveDir, { recursive: false });
  } catch (err) {
    const msg = err && err.message ? err.message : 'Could not create the archive folder.';
    dialog.showErrorBox('Session archive failed', msg);
    return { canceled: true, error: msg };
  }

  const archived = [];
  const failed = [];
  // Skipped entries (never happens from the real renderer — defensive
  // honesty): nothing sent is silently dropped; every skip is reported.
  plan.skipped.forEach((s) => {
    failed.push({
      sourcePath: (typeof s.sourcePath === 'string') ? s.sourcePath : String(s.value),
      reason: s.reason
    });
  });
  for (const entry of plan.entries) {
    try {
      await fs.promises.copyFile(entry.sourcePath, path.join(archiveDir, entry.name));
      archived.push({ sourcePath: entry.sourcePath, name: entry.name });
    } catch (err) {
      const reason = (err && err.code === 'ENOENT') ? 'source file not found' : (err && err.message ? err.message : 'could not copy the file');
      failed.push({ sourcePath: entry.sourcePath, reason });
    }
  }

  // The manifest is written AFTER the copies (it records the outcome,
  // including failures); a write failure never removes the copied files —
  // it becomes manifestError on the result and the renderer's toast says so.
  let manifestError = null;
  try {
    const manifest = SessionArchive.buildArchiveManifest({ now, archived, failed });
    await fs.promises.writeFile(path.join(archiveDir, plan.manifestName), JSON.stringify(manifest, null, 2), 'utf-8');
  } catch (err) {
    manifestError = err && err.message ? err.message : String(err);
  }

  if (archived.length > 0) {
    try { await shell.openPath(archiveDir); } catch (e) { /* best effort — the toast already says where */ }
  }
  const out = { canceled: false, dir: archiveDir, archived: archived, failed: failed };
  if (manifestError) out.manifestError = manifestError;
  return out;
});

// Load a previously saved session back in. Runs migrateSessionData() so the
// renderer always receives data at the current schema version, regardless
// of which version of MatchTag (or the original unversioned app) saved the file.
ipcMain.handle('file:loadSession', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Load tagging session',
    properties: ['openFile'],
    filters: [{ name: 'JSON', extensions: ['json'] }]
  });
  if (result.canceled || result.filePaths.length === 0) return null;

  try {
    const raw = await fs.promises.readFile(result.filePaths[0], 'utf-8');
    const parsed = JSON.parse(raw);
    const migrated = migrateSessionData(parsed);
    if (migrated.videoPath) {
      try {
        migrated.videoUrl = pathToFileURL(migrated.videoPath).toString();
      } catch (e) {
        migrated.videoUrl = null;
      }
      try {
        await fs.promises.access(migrated.videoPath);
        migrated.__videoExists = true;
      } catch (e) {
        migrated.__videoExists = false;
      }
    } else {
      migrated.__videoExists = false;
    }
    return migrated;
  } catch (err) {
    dialog.showErrorBox('Load failed', err && err.message ? err.message : 'That file is not a valid ETHIO ELECTRIC session.');
    return null;
  }
});

// Load several sessions at once for the season view - only the tagged data
// (events/tags/matchInfo) is needed here, not the video itself.
ipcMain.handle('file:loadMultipleSessions', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Load match sessions for season view',
    properties: ['openFile', 'multiSelections'],
    filters: [{ name: 'JSON', extensions: ['json'] }]
  });
  if (result.canceled || result.filePaths.length === 0) return [];

  const sessions = [];
  for (const filePath of result.filePaths) {
    try {
      const raw = await fs.promises.readFile(filePath, 'utf-8');
      const parsed = JSON.parse(raw);
      const migrated = migrateSessionData(parsed);
      migrated.sourceFile = filePath;
      sessions.push(migrated);
    } catch (err) {
      // Skip files that aren't valid MatchTag sessions rather than failing the whole batch.
    }
  }
  return sessions;
});

// --- Squad roster: persisted separately from any one match session, so the
// same player list carries over automatically next time the app opens. ---
//
// File format: { __schemaVersion: 1, players: [ ... ] }
// The original (pre-Phase-1C) format was a bare JSON array; migrateSquadData()
// handles both transparently. squad:load returns the players array directly
// (backward-compatible with the renderer's existing expectation).

function squadFilePath() {
  return path.join(app.getPath('userData'), 'squad.json');
}

// squadTempPath and writeSquadAsync provide atomic writes for squad.json
// (temp + rename, same pattern as autosave). Prevents corruption if the
// process is killed mid-write.
function squadTempPath() {
  return path.join(app.getPath('userData'), 'squad.json.tmp');
}

// writeFileAtomic(tmpPath, dstPath, content): the single shared atomic-write
// helper (write temp file, then rename over the destination). Used by the
// manual session save, squad persistence, and the async autosave writer —
// previously each of those carried its own inline copy of this pattern.
// If the temp write fails, the destination is untouched (nothing was
// renamed). If the rename fails, the destination is untouched and the temp
// file is removed (best effort) so no stale .tmp files accumulate.
// Note: exactly like the original writers, it awaits writeFile (data handed
// to the OS) but does not fsync — same durability guarantees as before;
// the existing autosave/squad behavior is neither weakened nor strengthened.
async function writeFileAtomic(tmpPath, dstPath, content) {
  await fs.promises.writeFile(tmpPath, content, 'utf-8');
  try {
    await fs.promises.rename(tmpPath, dstPath);
  } catch (renameErr) {
    try { await fs.promises.unlink(tmpPath); } catch (e) { /* best effort */ }
    throw renameErr;
  }
}

ipcMain.handle('squad:load', async () => {
  try {
    const raw = await fs.promises.readFile(squadFilePath(), 'utf-8');
    const parsed = JSON.parse(raw);
    const migrated = migrateSquadData(parsed);
    return migrated.players;
  } catch (err) {
    return [];
  }
});

async function writeSquadAsync(squad) {
  const wrapped = {
    __schemaVersion: CURRENT_SCHEMA_VERSION,
    players: Array.isArray(squad) ? squad : []
  };
  await writeFileAtomic(squadTempPath(), squadFilePath(), JSON.stringify(wrapped, null, 2));
}

ipcMain.handle('squad:save', async (_event, squad) => {
  try {
    await writeSquadAsync(squad);
    return true;
  } catch (err) {
    return false;
  }
});

// --- R2-E Phase 3: persistent global tag library (tags.json) ---
//
// The app-scoped TAG LIBRARY — the durable home for the analyst's tag set
// (default tags with their customizations + custom tags), so tag
// configuration survives a normal app close + reopen. Before Phase 3 tag
// customizations were SESSION-scoped only (autosave + manual session files):
// every normal-close resolution deliberately deletes the autosave and the
// next startup rebuilt the tag set from the hardcoded defaults — the
// documented NAT-4 persistence defect.
//
// File format (its OWN schema — session files stay at v4, untouched):
//   { __schemaVersion: 1, __savedAt: <ISO>, tags: [ ...tag objects ] }
// The tags array holds the SAME per-tag objects session files embed
// (label, key, mods, subtypes, qualifierGroups, interval, substitution,
// color, size, active) — no new tag shape, no tag IDs.
//
// Scope rules (architect rulings, R2-E Phase 3):
//   - tags.json is the PERSISTENT GLOBAL LIBRARY. Creating / editing /
//     deleting / reactivating / configuring a tag persists here regardless
//     of which session is currently loaded (the renderer decides what to
//     write; main only stores).
//   - Loading a session or recovering an autosave NEVER writes tags.json
//     (a session's embedded tag definitions stay authoritative for that
//     session's historical data).
//   - autosave.json keeps its strict crash-recovery role; nothing here
//     changes its delete-on-normal-close behavior.
//
// Write path: 'tags:save' — atomic (temp + rename via the shared
// writeFileAtomic helper), serialized through a small promise queue so
// rapid successive saves (create → edit → delete) can never interleave
// their temp-file writes/renames (same pattern as the autosave queue).
// Read path: 'tags:load' — null when the file is missing (fresh install:
// the renderer keeps the default set and nothing is written back until the
// first tag change); { tags } on success; { corrupt: true, path } when the
// file exists but cannot be read / parsed / migrated (truncated JSON,
// non-object JSON, missing tags array, or a newer unsupported schema
// version). A corrupt file is PRESERVED for manual inspection as
// tags.json.corrupt (single generation — an existing .corrupt is replaced;
// best-effort rename, never a delete) so the living store is unblocked:
// the next tags:save can write a fresh library without destroying the old
// bytes. This mirrors the R2-C-3 corrupt-autosave philosophy (never
// silently destroy possibly-rescuable data) while keeping the library
// usable.

// The tag library schema version — deliberately SEPARATE from the session
// schema version (ruling: preserve session schema v4). Bump ONLY on a
// breaking change to the tags.json wrapper shape.
const TAG_LIBRARY_SCHEMA_VERSION = 1;

function tagLibraryFilePath() {
  return path.join(app.getPath('userData'), 'tags.json');
}

function tagLibraryTempPath() {
  return path.join(app.getPath('userData'), 'tags.json.tmp');
}

function tagLibraryCorruptPath() {
  return path.join(app.getPath('userData'), 'tags.json.corrupt');
}

// Migrate/validate tag-library data. Accepts:
//   - the v1 wrapper { __schemaVersion: 1, tags: [...] }
//   - a v0-style BARE ARRAY of tag objects (defensive: a hand-edited file)
//   - a v0-style wrapper without a version field (tolerated)
// Throws on anything else (non-object JSON, missing/non-array tags, or a
// newer unsupported __schemaVersion) — the handler reports that as corrupt.
// Per-tag ENTRY semantics (label validity, color/size/active coercion,
// shortcut no-mutation) belong to the renderer's tag layer
// (normalizeTagFields); this function only validates the wrapper shape,
// exactly like migrateSquadData does for the roster.
function migrateTagLibraryData(data) {
  if (Array.isArray(data)) {
    return { __schemaVersion: TAG_LIBRARY_SCHEMA_VERSION, tags: data };
  }
  if (data && typeof data === 'object') {
    const fileVersion = (typeof data.__schemaVersion === 'number') ? data.__schemaVersion : 0;
    if (fileVersion > TAG_LIBRARY_SCHEMA_VERSION) {
      throw new Error(
        'The tag library was saved by a newer version of ETHIO ELECTRIC ' +
        '(schema v' + fileVersion + '). Please update ETHIO ELECTRIC.'
      );
    }
    if (fileVersion === TAG_LIBRARY_SCHEMA_VERSION) {
      if (!Array.isArray(data.tags)) {
        throw new Error('Invalid tag library: "tags" must be an array.');
      }
      return data;
    }
    // v0-style wrapper (no version field): tolerate if the tags array exists.
    if (Array.isArray(data.tags)) {
      return { __schemaVersion: TAG_LIBRARY_SCHEMA_VERSION, tags: data.tags };
    }
    throw new Error('Invalid tag library: "tags" must be an array.');
  }
  throw new Error('Invalid tag library: expected a JSON object with a "tags" array.');
}

// Serialize the tag-library fs operations in arrival order (same pattern
// as enqueueAutosaveOp): ipcMain.handle starts handlers in IPC arrival
// order, but async handlers interleave at their await points — two rapid
// tags:save calls could otherwise interleave their writeFile/rename on the
// SAME temp path (the later write's rename would fail on the vanished
// temp file, surfacing a spurious error).
let tagLibraryWriteQueue = Promise.resolve();
function enqueueTagLibraryOp(op) {
  const run = tagLibraryWriteQueue.then(op, op);
  tagLibraryWriteQueue = run.then(() => {}, () => {});
  return run;
}

async function writeTagLibraryAsync(tagsList) {
  const wrapped = {
    __schemaVersion: TAG_LIBRARY_SCHEMA_VERSION,
    __savedAt: new Date().toISOString(),
    tags: Array.isArray(tagsList) ? tagsList : []
  };
  await writeFileAtomic(tagLibraryTempPath(), tagLibraryFilePath(), JSON.stringify(wrapped, null, 2));
}

ipcMain.handle('tags:load', async () => {
  const dst = tagLibraryFilePath();
  try {
    await fs.promises.access(dst);
  } catch (e) {
    // No library file yet (fresh install / first run after upgrading to
    // Phase 3): the renderer keeps the default tag set. Nothing is written
    // back here — tags.json is only created by an actual tag change.
    return null;
  }
  try {
    const raw = await fs.promises.readFile(dst, 'utf-8');
    const parsed = JSON.parse(raw);
    const migrated = migrateTagLibraryData(parsed);
    return { tags: migrated.tags };
  } catch (err) {
    // Corrupt / unreadable / newer-version library. PRESERVE the bytes for
    // manual inspection as tags.json.corrupt (single generation, best
    // effort) so the next tags:save can write a fresh library without
    // destroying the old file, and report the corruption — the renderer
    // falls back to the default set and tells the analyst where the old
    // file was preserved.
    const corruptDst = tagLibraryCorruptPath();
    try { await fs.promises.unlink(corruptDst); } catch (e) { /* best effort */ }
    try { await fs.promises.rename(dst, corruptDst); } catch (e) { /* best effort */ }
    return { corrupt: true, path: dst };
  }
});

ipcMain.handle('tags:save', async (_event, tagsList) => {
  try {
    await enqueueTagLibraryOp(async () => {
      await writeTagLibraryAsync(tagsList);
    });
    return { ok: true, path: tagLibraryFilePath() };
  } catch (err) {
    return { ok: false, error: err && err.message ? err.message : String(err) };
  }
});

// --- Autosave: a safety-net copy of the current working session, kept at
// userData/autosave.json. Written atomically (temp file + rename) so a
// crash mid-write never corrupts the previous valid autosave. Read on
// startup to offer recovery; cleared after a successful manual save or
// load so it never clobbers a deliberately-saved session.
//
// The autosave file uses the SAME shape as a normal session JSON
// ({ videoPath, tags, events, squad, matchInfo }) plus a single extra
// __savedAt ISO timestamp field so the recovery modal can show when the
// work was last preserved. The manual "Save session" format is unchanged.
//
// Two write paths:
//   - 'autosave:write' (async invoke) — used by the debounced autosave
//     in the renderer. Returns { ok, path?, error? }.
//   - 'autosave:flush-sync' (sync sendSync) — used by the renderer's
//     beforeunload handler so the write completes before the window is
//     torn down. If data is null, the autosave is deleted.

function autosaveFilePath() {
  return path.join(app.getPath('userData'), 'autosave.json');
}

function autosaveTempPath() {
  return path.join(app.getPath('userData'), 'autosave.json.tmp');
}

// F1.3: the synchronous flush uses its OWN temp file so a flush can never
// collide on the same temp path with an async autosave write that is still
// in flight in the process (both rename onto the same destination — the
// later rename, i.e. the flush with the freshest state, wins).
function autosaveFlushTempPath() {
  return path.join(app.getPath('userData'), 'autosave.json.flush.tmp');
}

// F1.3: serialize the ASYNC autosave file operations (write, delete) in
// arrival order. ipcMain.handle starts handlers in IPC arrival order, but
// async handlers interleave at their await points — a delete handler could
// run its unlink between an older write's writeFile and rename, letting the
// write's rename "resurrect" the autosave file after the delete removed it
// (stale data offered for recovery on next startup). Routing every async op
// through this queue guarantees each op's fs work completes before the next
// begins. The sync flush handler cannot use the queue (sendSync must set
// event.returnValue synchronously); it is safe instead because the renderer
// drains in-flight async writes before clearing (renderer F1.3 epoch/drain
// guards) and uses its own temp file, so it can only interleave with an
// async write of the SAME still-dirty session (benign staleness ≤ the
// debounce window, never a different session's data).
let autosaveAsyncOpQueue = Promise.resolve();
function enqueueAutosaveOp(op) {
  const run = autosaveAsyncOpQueue.then(op, op);
  // Keep the queue alive regardless of the op's outcome so a failure can
  // never wedge later autosaves.
  autosaveAsyncOpQueue = run.then(() => {}, () => {});
  return run;
}

// Atomic write: write to temp, then rename. If the write or rename fails,
// the previous autosave.json (if any) is left untouched. Stamps the current
// schema version so the autosave is always self-describing.
// Two variants: sync (for flush-sync handler) and async (for autosave:write)
function writeAutosaveSync(data) {
  const tmp = autosaveFlushTempPath();
  const dst = autosaveFilePath();
  const stamped = Object.assign({}, data, {
    __schemaVersion: CURRENT_SCHEMA_VERSION,
    __savedAt: new Date().toISOString()
  });
  fs.writeFileSync(tmp, JSON.stringify(stamped, null, 2), 'utf-8');
  fs.renameSync(tmp, dst);
}

async function writeAutosaveAsync(data) {
  const stamped = Object.assign({}, data, {
    __schemaVersion: CURRENT_SCHEMA_VERSION,
    __savedAt: new Date().toISOString()
  });
  await writeFileAtomic(autosaveTempPath(), autosaveFilePath(), JSON.stringify(stamped, null, 2));
}

function deleteAutosaveSync() {
  const dst = autosaveFilePath();
  const tmp = autosaveTempPath();
  const flushTmp = autosaveFlushTempPath();
  try { if (fs.existsSync(dst)) fs.unlinkSync(dst); } catch (e) { /* best effort */ }
  try { if (fs.existsSync(tmp)) fs.unlinkSync(tmp); } catch (e) { /* best effort */ }
  try { if (fs.existsSync(flushTmp)) fs.unlinkSync(flushTmp); } catch (e) { /* best effort */ }
}

// Read the autosave file. Returns null if the file doesn't exist. If the
// file exists but cannot be read, parsed, or migrated (truncated/invalid
// JSON, non-object JSON such as an array or a bare string, or a newer
// unsupported schema version), returns { corrupt: true, path } instead —
// R2-C-3 (F5/B5): a corrupt or unreadable autosave must be distinguishable
// from a missing one. The corrupt file is left untouched on disk so the
// analyst can manually inspect, rescue, or delete it.
// Runs migrateSessionData() so the renderer always receives current-version
// data, regardless of which app version wrote the autosave. If the
// autosave has a videoPath, the videoUrl is recomputed and __videoExists is
// set based on whether the file is still present on disk, so the recovery
// modal can warn the analyst.
ipcMain.handle('autosave:read', async () => {
  try {
    const dst = autosaveFilePath();
    try {
      await fs.promises.access(dst);
    } catch (e) {
      return null;
    }
    const raw = await fs.promises.readFile(dst, 'utf-8');
    const parsed = JSON.parse(raw);
    const migrated = migrateSessionData(parsed);
    if (migrated.videoPath) {
      try {
        migrated.videoUrl = pathToFileURL(migrated.videoPath).toString();
      } catch (e) {
        migrated.videoUrl = null;
      }
      try {
        await fs.promises.access(migrated.videoPath);
        migrated.__videoExists = true;
      } catch (e) {
        migrated.__videoExists = false;
      }
    } else {
      migrated.__videoExists = false;
    }
    return migrated;
  } catch (err) {
    // Corrupt or unreadable autosave (read / parse / migration failure).
    // R2-C-3 (F5/B5): report it as corrupt with the exact path instead of
    // masquerading as "no autosave". The file itself is never deleted,
    // renamed, rewritten, or quarantined here — it stays exactly as it is
    // on disk for manual inspection.
    return { corrupt: true, path: autosaveFilePath() };
  }
});

// Async write (used by the debounced autosave in the renderer).
// F1.3: the fs work runs through enqueueAutosaveOp so it is strictly
// serialized with autosave:delete (arrival order) — no interleave window.
ipcMain.handle('autosave:write', async (_event, data) => {
  try {
    await enqueueAutosaveOp(async () => {
      await writeAutosaveAsync(data);
    });
    return { ok: true, path: autosaveFilePath() };
  } catch (err) {
    return { ok: false, error: err && err.message ? err.message : String(err) };
  }
});

// Async delete (used after manual save/load to clear the autosave so it
// never clobbers a deliberately-saved session).
// F1.3: serialized with autosave:write through the same queue.
ipcMain.handle('autosave:delete', async () => {
  try {
    await enqueueAutosaveOp(async () => {
      const dst = autosaveFilePath();
      const tmp = autosaveTempPath();
      const flushTmp = autosaveFlushTempPath();
      try { await fs.promises.unlink(dst); } catch (e) { /* best effort */ }
      try { await fs.promises.unlink(tmp); } catch (e) { /* best effort */ }
      try { await fs.promises.unlink(flushTmp); } catch (e) { /* best effort */ }
    });
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err && err.message ? err.message : String(err) };
  }
});

// Synchronous flush used by the renderer's beforeunload handler. The
// renderer process is about to be torn down, so the write must complete
// before this call returns. If data is null, the autosave is deleted.
//
// F1.3: a flush failure is no longer silent. The renderer is mid-teardown
// and cannot reliably show UI, so THIS process shows a native modal error
// dialog (dialog.showErrorBox) before returning {ok:false} — the analyst
// is told that unsaved tagging work may be lost (write case) or that a
// stale autosave may resurface as a recovery prompt (delete case). The
// dialog is shown before event.returnValue is set so the window stays on
// screen behind it while it is acknowledged.
ipcMain.on('autosave:flush-sync', (event, data) => {
  try {
    if (data === null) {
      deleteAutosaveSync();
    } else {
      writeAutosaveSync(data);
    }
    event.returnValue = { ok: true };
  } catch (err) {
    const message = err && err.message ? err.message : String(err);
    try {
      if (data === null) {
        dialog.showErrorBox(
          'MatchTag — autosave cleanup failed on close',
          'The stale autosave file could not be removed on close.\n' +
          'You may be offered a recovery prompt the next time the app starts.\n\n' +
          'Error: ' + message
        );
      } else {
        dialog.showErrorBox(
          'MatchTag — autosave failed on close',
          'Unsaved tagging work could not be written to the autosave file on close.\n' +
          'Recent tags made since the last autosave may be LOST.\n\n' +
          'Error: ' + message + '\n\n' +
          'If the video and match files are still available, the last successful\n' +
          'autosave (if any) can be recovered the next time the app starts.'
        );
      }
    } catch (dialogErr) { /* never let a dialog failure mask the return value */ }
    event.returnValue = { ok: false, error: message };
  }
});

// --- Safe-close: renderer tells main to proceed with the close after the
// user approved it (either the session was clean, or they clicked "Save"
// or "Don't save" in the unsaved-changes modal). Sets forceClose so the
// 'close' handler doesn't re-intercept, then calls close() again. ---
ipcMain.on('close:proceed', () => {
  if (mainWindow) {
    mainWindow.forceClose = true;
    mainWindow.close();
  }
});

// --- Detachable video window: a genuine separate OS window (not just a
// resizable panel) so it can be dragged to a second monitor. The actual
// <video> element only ever decodes in ONE place at a time - main.js relays
// play/pause/seek/rate commands one way and live position/duration state
// the other way, so the main window's tagging logic always has an accurate
// current time to stamp events with, even while the video itself lives in
// the other window. ---

ipcMain.handle('video:detach', async (_event, state) => {
  if (detachedVideoWindow) {
    detachedVideoWindow.focus();
    return true;
  }

  detachedVideoWindow = new BrowserWindow({
    width: 960,
    height: 540,
    minWidth: 320,
    minHeight: 200,
    title: 'MatchTag — Video',
    backgroundColor: '#000000',
    autoHideMenuBar: true,
    icon: path.join(__dirname, 'assets', 'icon.png'), /* P2: packaged with src/** (build/ is not packaged) — window + taskbar icon */
    webPreferences: {
      preload: path.join(__dirname, 'detached-preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  detachedVideoWindow.loadFile(path.join(__dirname, 'detached-video.html'));
  detachedVideoWindow.webContents.once('did-finish-load', () => {
    if (detachedVideoWindow) detachedVideoWindow.webContents.send('detach-video:load', state);
  });

  detachedVideoWindow.on('closed', () => {
    detachedVideoWindow = null;
    if (mainWindow) mainWindow.webContents.send('detach-video:closed');
  });

  return true;
});

ipcMain.handle('video:reattach', async () => {
  if (detachedVideoWindow) {
    detachedVideoWindow.close(); // triggers the 'closed' handler above, which notifies the main window
  }
  return true;
});

// One-way relay: main window's transport controls -> detached window's video.
ipcMain.on('video:command', (_event, cmd) => {
  if (detachedVideoWindow) {
    detachedVideoWindow.webContents.send('detach-video:command', cmd);
  }
});

// One-way relay: detached window's live video state -> main window (for the
// remote transport bar display and, critically, for tagging timestamps).
ipcMain.on('detach-video:state', (_event, state) => {
  if (mainWindow) {
    mainWindow.webContents.send('detach-video:state', state);
  }
});

// Exposed for the focused integrity test harness (tests/integrity-harness.js).
// Electron ignores module.exports when main.js is loaded as the app entry
// point; this block only enables plain-Node testing of the migration and
// atomic-write logic without launching Electron.
if (typeof module === 'object' && module.exports) {
  module.exports = {
    CURRENT_SCHEMA_VERSION,
    migrateSessionData,
    migrateSquadData,
    // R2-E Phase 3: the tags.json store (plain-Node test hook — see
    // tests/tag-library-main-check.js).
    TAG_LIBRARY_SCHEMA_VERSION,
    migrateTagLibraryData
  };
}
