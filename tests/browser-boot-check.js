#!/usr/bin/env node
// PitchLog / MatchTag — B1 browser-boot shim verification harness
// =====================================================================
// GitHub Pages deployment (2026-12-17) serves the SAME src files to a
// PLAIN browser, where the Electron preload never runs. Before the B1
// shim the renderer crashed at boot there (window.matchtag undefined →
// renderer.js:1875, reproduced LIVE on the Pages origin in a headless
// browser). This harness boots the app with NO injected matchtag stub —
// the exact browser condition — and pins the shim's behavior:
//
//   BB-A  https-style origin (localStorage works): the shim installs the
//         full 23-method preload surface; the boot completes with zero
//         errors (the pre-shim crash is the counterfactual); autosave /
//         squad / tag-library round-trips are REAL localStorage
//         persistence (key-level assertions, not the in-memory fallback)
//   BB-B  opaque origin (file://, like every jsdom harness boot and the
//         Electron file protocol): the in-memory fallback keeps the boot
//         alive with session-only persistence; round-trips still work
//   BB-H  hygiene: no jsdom errors during either boot
//
// Surface-drift law: BB-A1 enumerates every window.matchtag.* method the
// renderer calls (grep `window\.matchtag\.[a-zA-Z]*` in src/renderer.js).
// When a future stage adds a preload API, extend BOTH the shim and this
// list in the same commit — the battery fails otherwise.
//
// HONEST SCOPE: jsdom does not run the real Electron preload; the shim is
// the browser contract and this harness verifies the contract, not the
// main-process behaviors behind it (video capture, native dialogs).
//
// Run:  node tests/browser-boot-check.js   (from the project root)
'use strict';

const path = require('path');
const fs = require('fs');

const jsdomDir = process.env.JSDOM_PATH
  ? process.env.JSDOM_PATH
  : path.join(__dirname, '.jsdom-scratch', 'node_modules');

let JSDOM, VirtualConsole;
try {
  const j = require(path.join(jsdomDir, 'jsdom'));
  JSDOM = j.JSDOM;
  VirtualConsole = j.VirtualConsole;
} catch (e) {
  console.error('jsdom not found in ' + jsdomDir);
  process.exit(2);
}

const srcDir = path.join(__dirname, '..', 'src');
const read = (f) => fs.readFileSync(path.join(srcDir, f), 'utf-8');

// index.html script order (§18 slot law): engines → projections → shim →
// renderer. The shim MUST precede renderer.js and follow every module.
const BOOT_ORDER = [
  'integrity.js', 'roster.js', 'tag-core.js', 'session-schema.js', 'analytics.js', 'analytics-view.js', 'player-season.js',
  'recent-form.js', 'pass-endlocation.js', 'touchline-endlocation.js',
  'season-csv.js', 'match-analysis.js', 'browser-shim.js', 'season-view.js', // W2-f.3 §19 delta: before renderer.js
  'renderer.js'
];

// The renderer's full preload surface (see the surface-drift law above).
const PRELOAD_SURFACE = [
  'autosaveDelete', 'autosaveFlushSync', 'autosaveRead', 'autosaveWrite',
  'closeProceed', 'detachVideo', 'exportClipPlaylist', 'exportCsv',
  'exportDashboardPdf', 'loadMultipleSessions', 'loadSession', 'loadSquad',
  'loadTagLibrary', 'onAutosaveFlushRequested', 'onCloseRequested',
  'onVideoClosed', 'onVideoState', 'openVideo', 'reattachVideo',
  'saveSession', 'saveSquad', 'saveTagLibrary', 'sendVideoCommand'
];

const results = [];
let SECTION = '(pre)';
function section(name) { SECTION = name; console.log('\n===== ' + name + ' ====='); }
function ok(name, cond, detail) {
  results.push({ section: SECTION, name, pass: !!cond, detail: detail === undefined ? '' : String(detail) });
  console.log('  ' + (cond ? 'PASS' : 'FAIL') + ': ' + name + (cond ? '' : '  | ' + (detail === undefined ? '' : String(detail))));
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function clone(x) { return x == null ? x : JSON.parse(JSON.stringify(x)); }

function bootScripts(win) {
  for (const f of BOOT_ORDER) win.eval(read(f)); // renderer.js LAST — the tag-order law
}

async function bootHttps() {
  const vc = new VirtualConsole();
  const errors = [];
  vc.on('jsdomError', (e) => { errors.push(String(e.message || e)); });
  vc.on('error', (msg) => { errors.push('console.error: ' + String(msg)); });
  // An https origin → jsdom provides REAL localStorage (opaque origins
  // throw — that path is BB-B's subject).
  const dom = new JSDOM(read('index.html'), { runScripts: 'outside-only', url: 'https://matchtag.test/src/index.html', virtualConsole: vc });
  const win = dom.window;
  const fakeNow = 1766000000000;
  win.Date.now = () => fakeNow;
  bootScripts(win);
  await sleep(40); // async boot tail: loadTagLibraryAtStartup → checkForRecoverableAutosave
  return { win, doc: win.document, errors };
}

async function bootOpaque() {
  const vc = new VirtualConsole();
  const errors = [];
  vc.on('jsdomError', (e) => { errors.push(String(e.message || e)); });
  vc.on('error', (msg) => { errors.push('console.error: ' + String(msg)); });
  const dom = new JSDOM(read('index.html'), { runScripts: 'outside-only', url: 'file://' + path.join(srcDir, 'index.html'), virtualConsole: vc });
  const win = dom.window;
  win.Date.now = () => 1766000000000;
  bootScripts(win);
  await sleep(40);
  return { win, doc: win.document, errors };
}

(async () => {
  section('BB-A — browser origin (https): shim installs, boot completes, real persistence');
  let boot;
  try { boot = await bootHttps(); } catch (e) {
    ok('BB-A0 boot completes without throwing', false, e && e.message);
    boot = null;
  }
  if (boot) {
    const { win, doc, errors } = boot;
    ok('BB-A1 shim installs the full preload surface (22 of 23 methods; exportDashboardPdf deliberately absent — the renderer guards it and takes its own fallback path)',
      PRELOAD_SURFACE.filter((m) => m !== 'exportDashboardPdf').every((m) => typeof win.matchtag[m] === 'function')
      && typeof win.matchtag.exportDashboardPdf === 'undefined',
      'missing: ' + PRELOAD_SURFACE.filter((m) => m !== 'exportDashboardPdf' && typeof win.matchtag[m] !== 'function').join(', '));
    ok('BB-A2 boot completes with ZERO errors (pre-shim: renderer.js:1875 TypeError)', errors.length === 0,
      errors.slice(0, 2).join(' | '));
    ok('BB-A3 renderer finished booting (workspace DOM live)', !!doc.getElementById('btnTouchlineToggle'));
    // Autosave round-trip — REAL localStorage (not the in-memory fallback).
    const payload = { version: 3, probe: 'b1', events: [{ id: 'ev1', label: 'Cross' }] };
    const w = await win.matchtag.autosaveWrite(clone(payload));
    ok('BB-A4 autosaveWrite acknowledges { ok: true }', w && w.ok === true);
    const raw = win.localStorage.getItem('matchtag.browser.autosave');
    ok('BB-A5 autosave lands in REAL localStorage (key-level proof)', typeof raw === 'string' && raw.includes('"probe":"b1"'));
    const r = await win.matchtag.autosaveRead();
    ok('BB-A6 autosaveRead round-trips the payload (stamped at the shared schema version — W2-a spec §5.3)',
      JSON.stringify(r) === JSON.stringify(Object.assign({}, payload, { __schemaVersion: win.SessionSchema.SESSION_SCHEMA_VERSION })));
    const d = await win.matchtag.autosaveDelete();
    ok('BB-A7 autosaveDelete clears the key (read → null)', d.ok === true && (await win.matchtag.autosaveRead()) === null);
    // Squad + tag library round-trips.
    const squad = [{ name: 'QA Player', number: 7 }];
    ok('BB-A8 saveSquad → loadSquad round-trips', JSON.stringify(await win.matchtag.loadSquad()) === '[]'
      && await win.matchtag.saveSquad(squad) === true
      && JSON.stringify(await win.matchtag.loadSquad()) === JSON.stringify(squad));
    ok('BB-A9 loadTagLibrary defaults to null (renderer keeps defaults) before any save',
      (await win.matchtag.loadTagLibrary()) === null);
    const lib = [{ label: 'Cross', key: '' }];
    await win.matchtag.saveTagLibrary(lib);
    ok('BB-A10 saveTagLibrary → loadTagLibrary round-trips', JSON.stringify(await win.matchtag.loadTagLibrary()) === JSON.stringify(lib));
    ok('BB-A11 no native session restore in a browser (loadSession null, multi [])',
      (await win.matchtag.loadSession()) === null && JSON.stringify(await win.matchtag.loadMultipleSessions()) === '[]');
  }

  section('BB-B — opaque origin (file://): in-memory fallback keeps the boot alive');
  let opq;
  try { opq = await bootOpaque(); } catch (e) {
    ok('BB-B0 file:// boot completes without throwing', false, e && e.message);
    opq = null;
  }
  if (opq) {
    const { win, errors } = opq;
    ok('BB-B1 shim installs on file:// (22-method surface, exportDashboardPdf absent by design)',
      PRELOAD_SURFACE.filter((m) => m !== 'exportDashboardPdf').every((m) => typeof win.matchtag[m] === 'function'));
    ok('BB-B2 file:// boot completes with ZERO errors', errors.length === 0, errors.slice(0, 2).join(' | '));
    const payload = { probe: 'opaque', version: 3 };
    await win.matchtag.autosaveWrite(clone(payload));
    ok('BB-B3 session-only autosave round-trip works on the fallback backend (stamped — W2-a spec §5.3)',
      JSON.stringify(await win.matchtag.autosaveRead()) === JSON.stringify(Object.assign({}, payload, { __schemaVersion: win.SessionSchema.SESSION_SCHEMA_VERSION })));
    let threw = false;
    try { win.localStorage.getItem('x'); } catch (e) { threw = true; }
    ok('BB-B4 the origin is genuinely opaque (localStorage throws — fallback is load-bearing)', threw);
  }

  section('BB-H — hygiene');
  ok('BB-H1 no jsdom errors during either boot',
    (!boot || boot.errors.length === 0) && (!opq || opq.errors.length === 0));

  const failed = results.filter((r) => !r.pass).length;
  console.log('\n---- browser boot check: ' + (results.length - failed) + ' passed, ' + failed + ' failed ----');
  process.exit(failed === 0 ? 0 : 1);
})().catch((e) => { console.error('harness crashed: ' + (e && e.stack || e)); process.exit(1); });
