#!/usr/bin/env node
// =============================================================================
// One-Click Session Archive — UI wiring check (jsdom) (fresh-menu item 4,
// "session archive"). RED-first then green. Spec:
// docs/session-archive-specification.md (PitchLog-SESSION-ARCHIVE-v1.0).
//
// Boots the REAL index.html with the engine chain (session-archive.js in the
// standard slot, after data-quality.js) and a stubbed window.matchtag, then
// pins the Season view surface:
//
//   - the script slot law + the button markup (hidden from the markup — a
//     plain web boot shows nothing, no renderer code needed);
//   - static pins on preload.js (the archiveSessions bridge) and main.js
//     (the sessions:archive handler: the copyFile bytes law, the module
//     require, the directory dialog, the folder-open law);
//   - the payload law: the click sends the loaded sessions' source files in
//     LOADED order, deduped (the loader's own dedupe holds);
//   - the cancel-silent law + the all-copied / partial / bridge-throw toast
//     sentences (counts only, plain data);
//   - remove-a-match shrinks the payload; remove-all re-hides the button;
//   - K1 twice: the DQ-era stub (no archiveSessions on the bridge) keeps the
//     button hidden with the Season view fully working; the module-absent
//     sub-boot (bridge present, session-archive.js omitted) keeps the button
//     hidden with the rest of the view byte-identical (rows + Report buttons
//     + remove).
//
// The honest-RED law (DM-2b / MD-3 / DQU): on the unhooked app every
// interactive check carries a RED gate (the button / module / renderer-hook
// presence), so the RED run is an honest 0/N — the K1 boots are gated on
// the HOOKED app, never allowed to pass vacuously on RED.
// =============================================================================

'use strict';

const path = require('path');
const fs = require('fs');

const jsdomDir = process.env.JSDOM_PATH
  ? process.env.JSDOM_PATH
  : path.join(__dirname, '.jsdom-scratch', 'node_modules');
let JSDOM;
try {
  JSDOM = require(path.join(jsdomDir, 'jsdom')).JSDOM;
} catch (e) {
  console.error('jsdom not found in ' + jsdomDir);
  console.error('Install it with:  cd tests/.jsdom-scratch && npm install jsdom');
  process.exit(2);
}

const srcDir = path.join(__dirname, '..', 'src');
const html = fs.readFileSync(path.join(srcDir, 'index.html'), 'utf-8');
const rendererSrc = fs.readFileSync(path.join(srcDir, 'renderer.js'), 'utf-8');
const preloadSrc = fs.readFileSync(path.join(srcDir, 'preload.js'), 'utf-8');
const mainSrc = fs.readFileSync(path.join(srcDir, 'main.js'), 'utf-8');
const readSrc = (f) => {
  // Honest RED: the module not built yet — a missing file loads nothing
  // (exactly the K1 absent-engine case the harness must survive).
  try { return fs.readFileSync(path.join(srcDir, f), 'utf-8'); }
  catch (e) { return ''; }
};
// The DQ chain list (proven boot order) + session-archive.js in its
// index.html slot — after data-quality.js.
const sources = ['integrity.js', 'roster.js', 'analytics.js', 'player-season.js', 'recent-form.js',
  'pass-endlocation.js', 'line-break.js', 'duel-metrics.js', 'season-csv.js', 'season-report.js',
  'match-day-report.js', 'event-link.js', 'shot-map.js', 'opponent-scout.js', 'player-profile.js',
  'data-quality.js', 'session-archive.js', 'tag-core.js', 'analytics-view.js', 'season-view.js', // W2-f.3 §19 delta: before renderer.js
  'renderer.js'];

let pass = 0, fail = 0, failures = [];
function ok(name, cond, detail) {
  if (cond) { pass++; } else { fail++; failures.push(name + (detail ? ' — ' + detail : '')); }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function clickOn(win, el) { el.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true })); }

// The RED gates (the honest-RED law): these are false until the hooks land,
// and every interactive check below ANDs into its gate so the RED run fails
// every check rather than skipping any.
const rendererHooked =
  rendererSrc.indexOf('btnArchiveSessions') !== -1 &&
  rendererSrc.indexOf('archiveSessions') !== -1;

function baseStub(overrides) {
  return Object.assign({
    openVideo: async () => null,
    saveSession: async () => ({ canceled: true }),
    exportCsv: async () => ({ canceled: true }),
    exportReportHtml: async () => ({ canceled: true }),
    exportClipPlaylist: async () => ({ canceled: true }),
    loadSession: async () => null,
    loadMultipleSessions: async () => [],
    loadSquad: async () => [],
    saveSquad: async () => true,
    detachVideo: async () => true,
    reattachVideo: async () => true,
    sendVideoCommand: () => {},
    onVideoState: () => {},
    onVideoClosed: () => {},
    autosaveRead: async () => null,
    autosaveWrite: async () => ({ ok: true }),
    autosaveDelete: async () => ({ ok: true }),
    autosaveFlushSync: () => ({ ok: true }),
    onCloseRequested: () => {},
    onAutosaveFlushRequested: () => {},
    closeProceed: () => {}
    // NOTE: no archiveSessions here — this stub IS the K1 bridge-absent
    // case (exactly what a DQ-era boot looks like; the button must stay
    // hidden under it).
  }, overrides || {});
}

// The archive-bridge stub: captures every call, answers with whatever the
// scenario wants (result | { throw: Error }).
let archiveCalls = [];
let archiveMode = { result: { canceled: true } };
function archiveStub(payload) {
  archiveCalls.push(JSON.parse(JSON.stringify(payload)));
  if (archiveMode.throw) throw archiveMode.throw;
  return archiveMode.result;
}

async function boot(loadMultiple, opts) {
  archiveCalls = [];
  archiveMode = { result: { canceled: true } };
  const omit = (opts && opts.omitSource) || null;
  const bridge = (opts && opts.bridge) !== undefined ? opts.bridge : true;
  const dom = new JSDOM(html, { runScripts: 'dangerously', url: 'https://pitchlog.test/' });
  const win = dom.window;
  const stub = baseStub({
    loadMultipleSessions: async () => loadMultiple ? JSON.parse(JSON.stringify(loadMultiple)) : []
  });
  if (bridge) stub.archiveSessions = archiveStub;
  win.matchtag = stub;
  sources.filter((f) => f !== omit).forEach((f) => win.eval(readSrc(f)));
  await sleep(250);
  return { dom, win, doc: win.document };
}

async function openSeason(win, doc) {
  clickOn(win, doc.getElementById('btnSeasonView'));
  await sleep(50);
  clickOn(win, doc.getElementById('btnAddSeasonMatches'));
  await sleep(300);
}

function dismissToast(win, doc) {
  const btn = doc.getElementById('autosaveToastClose');
  if (btn) clickOn(win, btn);
}

function toastState(doc) {
  const toast = doc.getElementById('autosaveToast');
  const text = doc.getElementById('autosaveToastText');
  return {
    visible: !!toast && toast.style.display !== 'none',
    text: text ? String(text.textContent) : ''
  };
}

// ---- fixtures (the DQ UI-check conventions) ------------------------------------

const SQUAD = [
  { id: 'p8', number: '8', name: 'M. Ahmed' },
  { id: 'p9', number: '9', name: 'S. Bekele' }
];
const XI = [
  { position: 'ST', playerId: 'p8' },
  { position: 'RW', playerId: 'p9' }
];

function ev(spec) {
  return {
    id: spec.id, time: spec.time, videoTime: spec.time, matchTime: spec.time,
    matchSeconds: spec.time, officialMinute: Math.ceil(spec.time / 60),
    second: Math.floor(spec.time) % 60, period: spec.period || '1H',
    label: spec.label, subtype: spec.subtype || null,
    qualifiers: spec.qualifiers || {}, location: spec.location || null,
    playerId: spec.playerId || null, playerOffId: null, playerOnId: null,
    side: spec.team === 'our' ? 'for' : (spec.team === 'opponent' ? 'against' : null),
    team: spec.team || null, sequenceId: null,
    scoreForBefore: 0, scoreAgainstBefore: 0, scoreForAfter: null, scoreAgainstAfter: null,
    isInterval: false, startTime: null, endTime: null, outcome: null,
    relatedEventId: spec.relatedEventId !== undefined ? spec.relatedEventId : null,
    endLocation: spec.endLocation !== undefined ? spec.endLocation : null
  };
}

function mkSession(opts) {
  return {
    sourceFile: opts.sourceFile,
    __savedAt: opts.date + 'T20:00:00Z',
    __schemaVersion: 9,
    videoPath: null,
    tags: [],
    events: opts.events,
    squad: opts.squad,
    matchInfo: {
      competition: 'League', date: opts.date, opponent: opts.opponent, venue: 'V',
      homeAway: 'home', ourScore: '1', opponentScore: '0', formation: '4-3-3', startingXI: XI
    },
    matchClock: {
      clockStartedAt: null, clockBaseSeconds: 5400, clockRunning: false,
      period: 'FT', scoreFor: 1, scoreAgainst: 0, videoSyncOffset: 0,
      selectedTeam: 'our', selectedPlayerId: null, activeSequenceId: null, nextSequenceNumber: 1
    }
  };
}

const sess1 = mkSession({
  sourceFile: '/sa-a.json', date: '2026-08-01', opponent: 'Rovers',
  events: [
    ev({ id: 1, time: 60, label: 'Shot', team: 'our', playerId: 'p8', location: { x: 0.7, y: 0.5 } }),
    ev({ id: 2, time: 120, label: 'Pass', team: 'our', playerId: 'p9',
      location: { x: 0.3, y: 0.5 }, endLocation: { x: 0.6, y: 0.5 } })
  ]
});
const sess2 = mkSession({
  sourceFile: '/sa-b.json', date: '2026-08-08', opponent: 'Wanderers',
  events: [
    ev({ id: 1, time: 90, label: 'Shot', team: 'our', playerId: 'p9', location: { x: 0.8, y: 0.2 } })
  ]
});

(async () => {
  console.log('== Session Archive — Season view UI wiring check ==\n');

  // --- SAU-1: the script slot law ------------------------------------------------
  const posDQ = html.indexOf('<script src="data-quality.js"></script>');
  const posSA = html.indexOf('<script src="session-archive.js"></script>');
  const posMA = html.indexOf('<script src="match-analysis.js"></script>');
  ok('SAU-1a session-archive.js has a script tag',
    posSA !== -1, 'index.html script slot missing');
  ok('SAU-1b the slot is AFTER data-quality.js (the season-view projection family)',
    posSA > posDQ && posDQ !== -1, 'dq=' + posDQ + ' sa=' + posSA);
  ok('SAU-1c the slot is BEFORE match-analysis.js/renderer.js (the consumers)',
    posSA !== -1 && posMA !== -1 && posSA < posMA, 'sa=' + posSA + ' ma=' + posMA);

  // --- SAU-2: the button markup --------------------------------------------------
  const btnIdx = html.indexOf('id="btnArchiveSessions"');
  ok('SAU-2a the Archive sessions button exists in the Loaded matches header',
    btnIdx !== -1 && html.lastIndexOf('season-section-header', btnIdx) !== -1);
  ok('SAU-2b the button ships hidden FROM THE MARKUP (plain-web K1, no code needed)',
    /<button id="btnArchiveSessions"[^>]*\bhidden\b/.test(html));
  ok('SAU-2c the label and the backup tooltip',
    /<button id="btnArchiveSessions"[^>]*title="[^"]*backup[^"]*"[^>]*>\s*Archive sessions\s*</.test(html));

  // --- SAU-3: the preload bridge -------------------------------------------------
  ok('SAU-3 preload exposes archiveSessions over sessions:archive (the saveSession payload convention)',
    preloadSrc.indexOf("archiveSessions: (payload) => ipcRenderer.invoke('sessions:archive', payload)") !== -1);

  // --- SAU-4: main-process static pins (main cannot boot in jsdom) ----------------
  const hIdx = mainSrc.indexOf("ipcMain.handle('sessions:archive'");
  ok('SAU-4a the sessions:archive handler is registered',
    hIdx !== -1);
  const handlerSrc = hIdx === -1 ? '' : mainSrc.slice(hIdx, hIdx + 6000);
  ok('SAU-4b the module is required (one implementation, two consumers)',
    /require\('\.\/session-archive\.js'\)/.test(mainSrc));
  ok('SAU-4c the bytes law: files copied with fs.promises.copyFile (never re-serialized)',
    handlerSrc.indexOf('copyFile') !== -1);
  ok('SAU-4d ONE directory picker with openDirectory + createDirectory (the clip-playlist precedent)',
    handlerSrc.indexOf('showOpenDialog') !== -1 &&
    handlerSrc.indexOf("'openDirectory'") !== -1 &&
    handlerSrc.indexOf("'createDirectory'") !== -1);
  ok('SAU-4e the dated folder + manifest come from the shared module',
    handlerSrc.indexOf('archiveFolderName') !== -1 &&
    handlerSrc.indexOf('buildArchiveManifest') !== -1 &&
    handlerSrc.indexOf('planArchive') !== -1);
  ok('SAU-4f the folder opens in the file manager when something copied (the artifact-opens precedent)',
    handlerSrc.indexOf('openPath') !== -1);

  // --- SAU-5..14: the behavioral boot (bridge + module present) -------------------
  const A = await boot([sess1, sess2]);
  const win = A.win, doc = A.doc;
  const moduleUp = !!(win.SessionArchive &&
    typeof win.SessionArchive.collectSessionFiles === 'function' &&
    typeof win.SessionArchive.summarizeOutcome === 'function');
  ok('SAU-5 the module boots as window.SessionArchive (moduleUp gate)',
    moduleUp,
    moduleUp ? '' : 'window.SessionArchive not exposed — the honest RED gate');

  // Fresh boot: no matches loaded yet.
  const btn0 = doc.getElementById('btnArchiveSessions');
  ok('SAU-6 zero matches loaded: the button stays hidden (nothing to archive)',
    moduleUp && !!btn0 && btn0.hidden === true);

  // Open the season view and load the two sessions.
  clickOn(win, doc.getElementById('btnSeasonView'));
  await sleep(50);
  clickOn(win, doc.getElementById('btnAddSeasonMatches'));
  await sleep(300);
  const rows = doc.querySelectorAll('#seasonMatchList .season-match-row');
  if (rows.length !== 2) {
    console.error('boot broken: expected 2 loaded match rows, got ' + rows.length);
    A.win.close();
    process.exit(2);
  }

  const btn = doc.getElementById('btnArchiveSessions');
  ok('SAU-7 matches loaded: the button becomes visible',
    moduleUp && !!btn && btn.hidden === false);

  dismissToast(win, doc);

  // Cancel-silent.
  archiveMode = { result: { canceled: true } };
  if (btn) { clickOn(win, btn); await sleep(80); }
  ok('SAU-8 a canceled directory dialog is SILENT (no toast)',
    moduleUp && !!btn && toastState(doc).visible === false);

  // The payload law.
  ok('SAU-9 the click sends the loaded sessions in LOADED order (one call, exact shape)',
    moduleUp && !!btn && archiveCalls.length === 1 &&
    JSON.stringify(archiveCalls[0]) === JSON.stringify({ files: ['/sa-a.json', '/sa-b.json'] }),
    'calls=' + JSON.stringify(archiveCalls));

  // All-copied toast.
  archiveMode = { result: {
    canceled: false,
    dir: '/backups/pitchlog-archive-2027-01-01',
    archived: [
      { sourcePath: '/sa-a.json', name: 'sa-a.json' },
      { sourcePath: '/sa-b.json', name: 'sa-b.json' }
    ],
    failed: []
  } };
  if (btn) { clickOn(win, btn); await sleep(80); }
  ok('SAU-10 all-copied toast: exact sentence, counts only',
    moduleUp && !!btn && toastState(doc).visible &&
    toastState(doc).text === 'Session archive: 2 session files copied to /backups/pitchlog-archive-2027-01-01.',
    'text="' + toastState(doc).text + '"');
  dismissToast(win, doc);

  // Partial toast.
  archiveMode = { result: {
    canceled: false,
    dir: '/backups/x',
    archived: [{ sourcePath: '/sa-a.json', name: 'sa-a.json' }],
    failed: [{ sourcePath: '/sa-b.json', reason: 'source file not found' }]
  } };
  if (btn) { clickOn(win, btn); await sleep(80); }
  ok('SAU-11 partial-failure toast: N of M + the first reason',
    moduleUp && !!btn && toastState(doc).visible &&
    toastState(doc).text === 'Session archive: 1 of 2 session files copied to /backups/x — 1 could not be copied (first: source file not found).',
    'text="' + toastState(doc).text + '"');
  dismissToast(win, doc);

  // Bridge throw.
  archiveMode = { throw: new Error('disk locked') };
  if (btn) { clickOn(win, btn); await sleep(80); }
  ok('SAU-12 a bridge throw toasts the original message',
    moduleUp && !!btn && toastState(doc).visible &&
    toastState(doc).text === 'Session archive failed: disk locked.',
    'text="' + toastState(doc).text + '"');
  dismissToast(win, doc);

  // Re-loading the same files changes nothing (the loader's dedupe holds).
  archiveMode = { result: { canceled: true } };
  clickOn(win, doc.getElementById('btnAddSeasonMatches'));
  await sleep(300);
  const rows2 = doc.querySelectorAll('#seasonMatchList .season-match-row');
  ok('SAU-13 re-adding the same files keeps the list deduped (no double archive)',
    moduleUp && rows2.length === 2, 'rows=' + rows2.length);
  archiveCalls = [];
  if (btn) { clickOn(win, btn); await sleep(80); }
  ok('SAU-14 the payload stays the two distinct files',
    moduleUp && !!btn && archiveCalls.length === 1 &&
    JSON.stringify(archiveCalls[0]) === JSON.stringify({ files: ['/sa-a.json', '/sa-b.json'] }),
    'calls=' + JSON.stringify(archiveCalls));

  // Remove a match: the payload follows.
  const remove1 = doc.querySelector('#seasonMatchList .season-match-row .season-match-remove');
  if (remove1) { clickOn(win, remove1); await sleep(120); }
  archiveCalls = [];
  if (btn) { clickOn(win, btn); await sleep(80); }
  ok('SAU-15 remove-a-match: the payload shrinks to the survivor',
    moduleUp && !!btn && archiveCalls.length === 1 &&
    JSON.stringify(archiveCalls[0]) === JSON.stringify({ files: ['/sa-b.json'] }),
    'calls=' + JSON.stringify(archiveCalls));

  // Remove everything: the button hides again.
  const remove2 = doc.querySelector('#seasonMatchList .season-match-row .season-match-remove');
  if (remove2) { clickOn(win, remove2); await sleep(120); }
  ok('SAU-16 remove-all: the button hides again',
    moduleUp && !!btn && btn.hidden === true);
  A.win.close();

  // --- SAU-17: K1, bridge absent (the DQ-era stub — no archiveSessions) -----------
  const B = await boot([sess1, sess2], { bridge: false });
  const bwin = B.win, bdoc = B.doc;
  const bModuleUp = !!(bwin.SessionArchive &&
    typeof bwin.SessionArchive.collectSessionFiles === 'function');
  // The module may load under a bridge-absent boot (it is pure wiring-free
  // code); the BUTTON is what must not appear. bModuleUp only feeds the
  // honest-RED gate below.
  clickOn(bwin, bdoc.getElementById('btnSeasonView'));
  await sleep(50);
  clickOn(bwin, bdoc.getElementById('btnAddSeasonMatches'));
  await sleep(300);
  const brows = bdoc.querySelectorAll('#seasonMatchList .season-match-row');
  const bbtn = bdoc.getElementById('btnArchiveSessions');
  ok('SAU-17a K1 bridge-absent: the season view fully works (rows render)',
    rendererHooked && bModuleUp && brows.length === 2, 'rows=' + brows.length);
  ok('SAU-17b K1 bridge-absent: the button stays hidden',
    rendererHooked && bModuleUp && !!bbtn && bbtn.hidden === true);
  const bRemove = bdoc.querySelector('#seasonMatchList .season-match-row .season-match-remove');
  if (bRemove) { clickOn(bwin, bRemove); await sleep(120); }
  ok('SAU-17c K1 bridge-absent: remove still works',
    rendererHooked && bModuleUp &&
    bdoc.querySelectorAll('#seasonMatchList .season-match-row').length === 1);
  B.win.close();

  // --- SAU-18: K1, module absent (bridge present) --------------------------------
  const C = await boot([sess1, sess2], { omitSource: 'session-archive.js' });
  const cwin = C.win, cdoc = C.doc;
  clickOn(cwin, cdoc.getElementById('btnSeasonView'));
  await sleep(50);
  clickOn(cwin, cdoc.getElementById('btnAddSeasonMatches'));
  await sleep(300);
  const crows = cdoc.querySelectorAll('#seasonMatchList .season-match-row');
  const creport = cdoc.querySelectorAll('#seasonMatchList .season-match-report');
  const cbtn = cdoc.getElementById('btnArchiveSessions');
  ok('SAU-18a K1 module-absent: the app boots, rows render (byte-identical view)',
    rendererHooked && crows.length === 2, 'rows=' + crows.length);
  ok('SAU-18b K1 module-absent: the button stays hidden',
    rendererHooked && !!cbtn && cbtn.hidden === true);
  ok('SAU-18c K1 module-absent: the MD Report buttons still render (the family is intact)',
    rendererHooked && creport.length === 2, 'report buttons=' + creport.length);
  const cRemove = cdoc.querySelector('#seasonMatchList .season-match-row .season-match-remove');
  if (cRemove) { clickOn(cwin, cRemove); await sleep(120); }
  ok('SAU-18d K1 module-absent: remove still works',
    rendererHooked &&
    cdoc.querySelectorAll('#seasonMatchList .season-match-row').length === 1);
  C.win.close();

  // ---- summary -------------------------------------------------------------------
  console.log('\n== session-archive UI check: ' + pass + ' passed, ' + fail + ' failed, ' + (pass + fail) + ' total ==');
  if (fail > 0) {
    failures.forEach((f) => console.log('  FAIL ' + f));
    process.exit(1);
  }
  process.exit(0);
})();
