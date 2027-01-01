#!/usr/bin/env node
// =============================================================================
// Player Profile — UI wiring check (jsdom) (fresh-menu item 1, "player profile
// drill-down"). RED-first then green. Spec:
// docs/player-profile-specification.md (PitchLog-PLAYER-PROFILE-v1.0).
//
// Boots the REAL index.html with the engine chain (player-profile.js in the
// standard slot, after opponent-scout.js) and a stubbed window.matchtag, then
// pins the Season view surface:
//
//   - script slot law + the profile modal markup in index.html;
//   - the player season table renders clickable player names (sn-player-link)
//     when the engine is present;
//   - clicking a player opens the profile modal with the real sections
//     (identity, participation, match-by-match, the shot map, data quality);
//   - all three close paths (Close button, overlay click, Escape) work and
//     the season modal stays stacked beneath;
//   - self-disabling (the K1 law): without player-profile.js the table
//     renders plain names, nothing crashes, no modal opens;
//   - hostile-name escaping; deterministic re-open.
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
const readSrc = (f) => fs.readFileSync(path.join(srcDir, f), 'utf-8');
const sources = ['integrity.js', 'roster.js', 'analytics.js', 'player-season.js', 'recent-form.js',
  'pass-endlocation.js', 'duel-metrics.js', 'season-csv.js', 'season-report.js', 'shot-map.js',
  'opponent-scout.js', 'player-profile.js', 'tag-core.js', 'analytics-view.js', 'season-view.js', // W2-f.3 §19 delta: before renderer.js
  'renderer.js'];

let pass = 0, fail = 0, failures = [];
function ok(name, cond, detail) {
  if (cond) { pass++; } else { fail++; failures.push(name + (detail ? ' — ' + detail : '')); }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function clickOn(win, el) { el.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true })); }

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
  }, overrides || {});
}

async function boot(loadMultiple, omitSource, stubOverrides) {
  const dom = new JSDOM(html, { runScripts: 'dangerously', url: 'https://pitchlog.test/' });
  const win = dom.window;
  win.matchtag = baseStub(Object.assign({
    loadMultipleSessions: async () => loadMultiple ? JSON.parse(JSON.stringify(loadMultiple)) : []
  }, stubOverrides || {}));
  sources.filter((f) => f !== omitSource).forEach((f) => win.eval(readSrc(f)));
  await sleep(250);
  return { dom, win, doc: win.document };
}

// ---- fixtures (conventions mirrored from tests/shot-map-ui-check.js) -----------

const SQUAD_1 = [
  { id: 'p8', number: '8', name: 'M. Ahmed' },
  { id: 'p9', number: '9', name: 'S. Bekele' }
];
const XI_1 = [
  { position: 'ST', playerId: 'p8' },
  { position: 'RW', playerId: 'p9' }
];
const SQUAD_2 = [
  { id: 'p8', number: '8', name: 'M. Ahmed' },
  { id: 'p9', number: '9', name: 'S. Bekele' },
  { id: 'p2', number: '2', name: '<b>&"X' }   // hostile name (user data)
];
const XI_2 = [
  { position: 'ST', playerId: 'p8' },
  { position: 'LB', playerId: 'p2' }
];

let eventSeq = 1;
function ev(spec) {
  return {
    id: eventSeq++,
    time: spec.time, videoTime: spec.time, matchTime: spec.time, matchSeconds: spec.time,
    officialMinute: Math.ceil(spec.time / 60), second: Math.floor(spec.time) % 60,
    period: spec.period || '1H',
    label: spec.label, subtype: spec.subtype || null,
    qualifiers: spec.qualifiers || {},
    location: spec.location || null,
    playerId: spec.playerId || null, playerOffId: spec.playerOffId || null, playerOnId: spec.playerOnId || null,
    side: spec.team === 'our' ? 'for' : (spec.team === 'opponent' ? 'against' : null),
    team: spec.team || null, sequenceId: null,
    scoreForBefore: spec.sfb || 0, scoreAgainstBefore: spec.sab || 0,
    scoreForAfter: (spec.sfa === undefined ? null : spec.sfa),
    scoreAgainstAfter: (spec.saa === undefined ? null : spec.saa),
    isInterval: false, startTime: null, endTime: null, outcome: null
  };
}
function shot(id, time, team, playerId, subtype, location, situation) {
  return Object.assign(ev({ time, label: 'Shot', team, playerId, subtype, location }), { id });
}
function mkSession(opts) {
  return {
    sourceFile: opts.sourceFile,
    __savedAt: opts.date + 'T20:00:00Z',
    __schemaVersion: 3,
    videoPath: null,
    tags: [],
    events: opts.events,
    squad: opts.squad,
    matchInfo: {
      competition: 'League', date: opts.date, opponent: opts.opponent, venue: 'V',
      homeAway: 'home', ourScore: '', opponentScore: '', formation: '4-3-3', startingXI: opts.xi
    },
    matchClock: {
      clockStartedAt: null, clockBaseSeconds: 5400, clockRunning: false,
      period: 'FT', scoreFor: 0, scoreAgainst: 0, videoSyncOffset: 0,
      selectedTeam: 'our', selectedPlayerId: null, activeSequenceId: null, nextSequenceNumber: 1
    }
  };
}

const sess1 = mkSession({
  sourceFile: '/pp-a.json', date: '2026-01-10', opponent: 'Riverside FC',
  squad: SQUAD_1, xi: XI_1,
  events: [
    shot(1, 600, 'our', 'p8', 'On target', { x: 0.85, y: 0.5 }),
    { ...ev({ time: 1800, label: 'Goal', team: 'our', playerId: 'p8' }), id: 2, location: { x: 0.92, y: 0.48 } }
  ]
});
const sess2 = mkSession({
  sourceFile: '/pp-b.json', date: '2026-01-17', opponent: '',   // (no opponent) bucket
  squad: SQUAD_2, xi: XI_2,
  events: [
    shot(3, 700, 'our', 'p8', 'Blocked', { x: 0.6, y: 0.4 }),
    { ...ev({ time: 800, label: 'Pass', team: 'our', playerId: 'p8', subtype: 'Successful' }), id: 4 },
    { ...ev({ time: 2700, label: 'Sub', team: 'our', playerOnId: 'p9', playerOffId: 'p2' }), id: 5 }
  ]
});

// =============================================================================
(async () => {
  console.log('== Player Profile — Season view UI wiring check ==\n');

  // --- PUI-1: script slot law (same-slot as the other engines) -----------------
  const posScout = html.indexOf('<script src="opponent-scout.js"></script>');
  const posPP = html.indexOf('<script src="player-profile.js"></script>');
  const posMA = html.indexOf('<script src="match-analysis.js"></script>');
  ok('PUI-1a player-profile.js script tag exists', posPP !== -1);
  ok('PUI-1b after opponent-scout.js, before match-analysis.js',
    posScout !== -1 && posMA !== -1 && posScout < posPP && posPP < posMA,
    'scout=' + posScout + ' pp=' + posPP + ' ma=' + posMA);

  // --- PUI-2: the profile modal markup ------------------------------------------
  ok('PUI-2a playerProfileModal exists',
    html.indexOf('id="playerProfileModal"') !== -1);
  ok('PUI-2b body + close button exist',
    html.indexOf('id="playerProfileBody"') !== -1 &&
    html.indexOf('id="btnClosePlayerProfile"') !== -1);

  // --- PUI-13: the Escape cascade (mirror of MS-W4, the W3-a precedent) --------
  ok('PUI-13 BOTH Escape cascade branches carry closePlayerProfileModal()',
    (rendererSrc.match(/closeSeasonModal\(\);\s*closePlayerProfileModal\(\);[\s\S]{0,400}?settleTagConfirm\(false\)/g) || []).length === 2);

  // --- PUI-3..PUI-9: happy path ---------------------------------------------------
  const { win, doc } = await boot([sess1, sess2]);

  // Precondition (not a hooks check): the boot harness must expose the module.
  if (typeof win.PlayerProfileEngine !== 'object' ||
      typeof win.PlayerProfileEngine.computePlayerProfile !== 'function') {
    console.error('boot broken: window.PlayerProfileEngine not exposed (sources list / module)');
    process.exit(2);
  }

  clickOn(win, doc.getElementById('btnSeasonView'));
  await sleep(50);
  clickOn(win, doc.getElementById('btnAddSeasonMatches'));
  await sleep(300);

  const content = doc.getElementById('seasonStatsContent');
  const links = content.querySelectorAll('.sn-player-link');
  ok('PUI-4a player names render as profile buttons (3 players)',
    links.length === 3, 'links=' + links.length);
  ok('PUI-4b every button carries its data-player-id',
    ['p8', 'p9', 'p2'].every((pid) =>
      Array.from(links).some((b) => b.dataset.playerId === pid)));

  const p8Btn = Array.from(links).find((b) => b.dataset.playerId === 'p8');
  ok('PUI-4c the p8 button is labelled with the escaped name + number',
    !!p8Btn && /M\. Ahmed \(8\)/.test(p8Btn.textContent));

  // open the profile (RED gate: without the hooks there is no button — the
  // interactive checks below fail honestly instead of crashing)
  const modal = doc.getElementById('playerProfileModal');
  const body = doc.getElementById('playerProfileBody');
  if (!p8Btn) {
    ok('PUI-5a clicking a player opens the profile modal', false, 'no p8 button (RED)');
  } else {
  clickOn(win, p8Btn);
  await sleep(50);
  ok('PUI-5a clicking a player opens the profile modal',
    modal.style.display === 'flex');
  ok('PUI-5b the season modal stays open beneath (stacked overlays)',
    doc.getElementById('seasonModal').style.display === 'flex');

  const t = body.textContent;
  const h = body.innerHTML;
  ok('PUI-5c identity header (name + number + playerId)',
    /M\. Ahmed/.test(t) && /\(8\)/.test(t) && /playerId: p8/.test(t));
  ok('PUI-5d participation section (Apps / minutes with quality)',
    /Apps/.test(t) && /Minutes/.test(t) && /reliable/.test(t));
  ok('PUI-5e match-by-match: one row per loaded match (2)',
    (h.match(/class="pp-match-row"/g) || []).length === 2);
  ok('PUI-5f status words (Started (full) + Sub on)',
    /Started \(full\)/.test(t) && /Sub on/.test(t));
  ok('PUI-5g the (no opponent) honest bucket',
    t.indexOf('(no opponent)') !== -1);
  ok('PUI-5h the per-90 universe sentence',
    /RELIABLE minutes only/.test(t) && /matches included/.test(t));
  ok('PUI-5i tagged-events tally present', /pp-tally/.test(h) && /Shot × 2/.test(t));
  ok('PUI-5j the player\'s shot map SVG rendered (3 located dots)',
    body.querySelectorAll('.sm-pitch circle.sm-dot').length === 3);
  ok('PUI-5k shot-map note (2 shots · 1 goal)', /2 shots · 1 goal/.test(t));
  ok('PUI-5l data quality surfaced', /Data quality:/.test(t));
  ok('PUI-5m no NaN/undefined in the body', !/NaN|undefined/.test(h));

  // determinism: close + reopen
  const firstHtml = body.innerHTML;
  clickOn(win, doc.getElementById('btnClosePlayerProfile'));
  await sleep(30);
  ok('PUI-6 the Close button closes the modal', modal.style.display === 'none');
  clickOn(win, p8Btn);
  await sleep(30);
  ok('PUI-7a deterministic re-open (same body)', body.innerHTML === firstHtml);
  ok('PUI-7b re-opened', modal.style.display === 'flex');

  // overlay click closes
  modal.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await sleep(30);
  ok('PUI-8a overlay click closes the modal', modal.style.display === 'none');

  // Escape closes (real keydown on window — the focus-elsewhere branch)
  clickOn(win, p8Btn);
  await sleep(30);
  ok('PUI-8b re-opened for the Escape check', modal.style.display === 'flex');
  win.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape' }));
  await sleep(30);
  ok('PUI-8c Escape closes the profile modal', modal.style.display === 'none');

  } // end PUI-5..PUI-8 interactive block (RED gate)

  // --- PUI-10: hostile-name player (escaping) ------------------------------------
  const p2Btn = Array.from(content.querySelectorAll('.sn-player-link'))
    .find((b) => b.dataset.playerId === 'p2');
  ok('PUI-10a hostile-name player button present', !!p2Btn);
  if (p2Btn) {
    clickOn(win, p2Btn);
    await sleep(30);
    const bh = body.innerHTML;
    ok('PUI-10b hostile name escaped in the modal (&lt;b&gt; present, no raw <b> from it)',
      bh.indexOf('&lt;b&gt;') !== -1 && bh.indexOf('<b>') === -1);
    // jsdom's innerHTML getter re-serializes &quot; in TEXT nodes back to '"'
    // (the entity is only required in attributes) — the honest oracle for the
    // quote is that the hostile name renders as INTACT TEXT (never markup):
    ok('PUI-10c hostile name renders as intact text (quote + all)',
      body.textContent.indexOf('<b>&"X') !== -1);
    clickOn(win, doc.getElementById('btnClosePlayerProfile'));
  } else {
    ok('PUI-10b hostile name escaped in the modal', false, 'no p2 button');
    ok('PUI-10c hostile quotes escaped', false, 'no p2 button');
  }

  // --- PUI-12: self-disabling (the K1 law) — engine omitted ----------------------
  const { win: w2, doc: d2 } = await boot([sess1, sess2], 'player-profile.js');
  clickOn(w2, d2.getElementById('btnSeasonView'));
  await sleep(50);
  clickOn(w2, d2.getElementById('btnAddSeasonMatches'));
  await sleep(300);
  const c2 = d2.getElementById('seasonStatsContent');
  // All three self-disable checks are gated on the HOOKED app existing (the
  // DM-2b honest-RED law: a negative check is vacuously true when the surface
  // is absent) — in the hooked app with the module omitted, the table must
  // render plain names and the modal must stay closed (the K1 law).
  const ppModal2 = d2.getElementById('playerProfileModal');
  ok('PUI-12a hooked app + engine omitted: no window.PlayerProfileEngine',
    !!ppModal2 && typeof w2.PlayerProfileEngine === 'undefined');
  ok('PUI-12b the table still renders (plain names, no buttons)',
    !!ppModal2 && c2.querySelectorAll('.sn-player-link').length === 0 &&
    /M\. Ahmed \(8\)/.test(c2.textContent));
  ok('PUI-12c the profile modal stays hidden (nothing to open)',
    !!ppModal2 && ppModal2.style.display === 'none');

  // ===========================================================================
  // PP-R: the profile REPORT export (the card as a self-contained print-ready
  // document through the coach-report export pipeline). RED-first: without the
  // hooks the button / retention / guard are absent and every interactive
  // check below fails honestly (the PUI-5 RED-gate pattern).
  // ===========================================================================
  ok('PUI-14a the Export button ships in the profile modal markup (before Close)',
    html.indexOf('id="btnExportPlayerProfile"') !== -1 &&
    html.indexOf('id="btnExportPlayerProfile"') < html.indexOf('id="btnClosePlayerProfile"'));
  ok('PUI-14b the retention law pinned in the renderer (the profile the modal is SHOWING is the one exported — discarded on close)',
    /playerProfileCurrent\s*=\s*profile/.test(rendererSrc) &&
    /playerProfileCurrent\s*=\s*null/.test(rendererSrc));
  ok('PUI-14c the K1 version-skew guard + the export pipeline pinned in the renderer',
    /typeof window\.PlayerProfileEngine\.renderPlayerProfileReport !== 'function'/.test(rendererSrc) &&
    /exportReportHtml\(html, 'player-profile\.html'\)/.test(rendererSrc));

  const calls = { report: [] };
  const { win: wx, doc: dx } = await boot([sess1, sess2], null, {
    exportReportHtml: async (htmlStr, suggestedName) => {
      calls.report.push({ htmlStr, suggestedName });
      return { filePath: '/saved/' + suggestedName, canceled: false };
    }
  });
  clickOn(wx, dx.getElementById('btnSeasonView'));
  await sleep(50);
  clickOn(wx, dx.getElementById('btnAddSeasonMatches'));
  await sleep(300);
  const exportBtn = dx.getElementById('btnExportPlayerProfile');
  const p8BtnX = Array.from(dx.querySelectorAll('.sn-player-link'))
    .find((b) => b.dataset.playerId === 'p8');
  if (!exportBtn || !p8BtnX) {
    ['PUI-15a export IPC called once', 'PUI-15b suggested file name player-profile.html',
     'PUI-15c self-contained report document (doctype + no network)',
     'PUI-15d identity + the card\'s sections carried',
     'PUI-15e team label in the masthead (the SAME input the coach report reads)',
     'PUI-15f the card\'s shot-map SVG rides with its own print styles',
     'PUI-15g no NaN / undefined / Infinity in the exported document',
     'PUI-15h success toast'].forEach((name) => {
      ok(name, false, 'RED — the Export button or the profile link is missing (the hooks are absent)');
    });
  } else {
  clickOn(wx, p8BtnX);
  await sleep(50);
  const teamInput = dx.getElementById('seasonReportTeamName');
  if (teamInput) teamInput.value = 'Test FC';
  clickOn(wx, exportBtn);
  await sleep(400);

  ok('PUI-15a export IPC called once', calls.report.length === 1, 'calls=' + calls.report.length);
  if (calls.report[0]) {
    const r1 = calls.report[0];
    ok('PUI-15b suggested file name player-profile.html',
      r1.suggestedName === 'player-profile.html', r1.suggestedName);
    ok('PUI-15c self-contained report document (doctype + no network / scripts)',
      r1.htmlStr.slice(0, 15) === '<!DOCTYPE html>' &&
      !/https?:\/\/|<script|@import/.test(r1.htmlStr));
    ok('PUI-15d identity + the card\'s sections carried (name, number, playerId, participation, match-by-match)',
      r1.htmlStr.indexOf('M. Ahmed') !== -1 && /\(8\)/.test(r1.htmlStr) &&
      r1.htmlStr.indexOf('playerId: p8') !== -1 &&
      /Participation/.test(r1.htmlStr) && /Match by match/i.test(r1.htmlStr));
    ok('PUI-15e team label in the masthead (the SAME input the coach report reads)',
      r1.htmlStr.indexOf('Test FC — Player profile') !== -1);
    ok('PUI-15f the card\'s shot-map SVG rides with its own print styles',
      r1.htmlStr.indexOf('class="sm-pitch"') !== -1 && /\.sm-line\s*\{/.test(r1.htmlStr));
    ok('PUI-15g no NaN / undefined / Infinity in the exported document',
      !/NaN|undefined|Infinity/.test(r1.htmlStr));
  }
  ok('PUI-15h success toast',
    /Player profile saved: player-profile\.html/.test(dx.body.textContent));

  // --- PUI-19: the hostile-name profile exports escaped ----------------------
  const p2BtnX = Array.from(dx.querySelectorAll('.sn-player-link'))
    .find((b) => b.dataset.playerId === 'p2');
  if (!p2BtnX) {
    ok('PUI-19a the hostile-name profile exports', false, 'RED — no p2 link');
    ok('PUI-19b hostile name escaped in the document (&lt;b&gt; present, no raw <b> from user data)',
      false, 'RED — no p2 link');
  } else {
    clickOn(wx, p2BtnX);
    await sleep(50);
    clickOn(wx, exportBtn);
    await sleep(400);
    const r2x = calls.report[calls.report.length - 1];
    ok('PUI-19a the hostile-name profile exports',
      calls.report.length >= 2 && !!r2x);
    ok('PUI-19b hostile name escaped in the document (&lt;b&gt; present, no raw <b> from user data)',
      !!r2x && r2x.htmlStr.indexOf('&lt;b&gt;') !== -1 && r2x.htmlStr.indexOf('<b>') === -1);
  }
  } // end PUI-15/PUI-19 interactive block (RED gate)

  // --- PUI-16: cancel stays silent -------------------------------------------
  const callsB = { report: [] };
  const { win: wc, doc: dc } = await boot([sess1, sess2], null, {
    exportReportHtml: async (htmlStr, suggestedName) => {
      callsB.report.push({ htmlStr, suggestedName });
      return { canceled: true };
    }
  });
  clickOn(wc, dc.getElementById('btnSeasonView'));
  await sleep(50);
  clickOn(wc, dc.getElementById('btnAddSeasonMatches'));
  await sleep(300);
  const p8BtnC = Array.from(dc.querySelectorAll('.sn-player-link'))
    .find((b) => b.dataset.playerId === 'p8');
  const exportBtnC = dc.getElementById('btnExportPlayerProfile');
  if (!p8BtnC || !exportBtnC) {
    ok('PUI-16a cancel path: the IPC called once', false, 'RED — hooks missing');
    ok('PUI-16b cancel stays silent (no saved toast, no error toast)', false, 'RED — hooks missing');
  } else {
    clickOn(wc, p8BtnC);
    await sleep(50);
    clickOn(wc, exportBtnC);
    await sleep(400);
    ok('PUI-16a cancel path: the IPC called once',
      callsB.report.length === 1, 'calls=' + callsB.report.length);
    ok('PUI-16b cancel stays silent (no saved toast, no error toast)',
      !/Player profile (saved|failed)/.test(dc.body.textContent));
  }

  // --- PUI-17: the error path toasts with the original message ---------------
  const { win: we, doc: de } = await boot([sess1, sess2], null, {
    exportReportHtml: async () => ({ canceled: true, error: 'disk full' })
  });
  clickOn(we, de.getElementById('btnSeasonView'));
  await sleep(50);
  clickOn(we, de.getElementById('btnAddSeasonMatches'));
  await sleep(300);
  const p8BtnE = Array.from(de.querySelectorAll('.sn-player-link'))
    .find((b) => b.dataset.playerId === 'p8');
  const exportBtnE = de.getElementById('btnExportPlayerProfile');
  if (!p8BtnE || !exportBtnE) {
    ok('PUI-17 the error path toasts the original message', false, 'RED — hooks missing');
  } else {
    clickOn(we, p8BtnE);
    await sleep(50);
    clickOn(we, exportBtnE);
    await sleep(400);
    ok('PUI-17 the error path toasts the original message',
      /Player profile failed: disk full/.test(de.body.textContent));
  }

  // --- PUI-18: the K1 version-skew guard (engine present, report renderer
  // absent — an older module build): no dead click, no crash, ZERO IPC ------
  const callsK = { report: [] };
  const { win: wk, doc: dk } = await boot([sess1, sess2], null, {
    exportReportHtml: async (htmlStr, suggestedName) => {
      callsK.report.push({ htmlStr, suggestedName });
      return { canceled: true };
    }
  });
  clickOn(wk, dk.getElementById('btnSeasonView'));
  await sleep(50);
  clickOn(wk, dk.getElementById('btnAddSeasonMatches'));
  await sleep(300);
  let skewP2 = null;
  try {
    delete wk.PlayerProfileEngine.renderPlayerProfileReport;
    const p8BtnK = Array.from(dk.querySelectorAll('.sn-player-link'))
      .find((b) => b.dataset.playerId === 'p8');
    const exportBtnK = dk.getElementById('btnExportPlayerProfile');
    if (!p8BtnK || !exportBtnK) throw new Error('missing button');
    clickOn(wk, p8BtnK);
    await sleep(50);
    const bodyBefore = dk.getElementById('playerProfileBody').innerHTML;
    clickOn(wk, exportBtnK);
    await sleep(300);
    ok('PUI-18a version-skew K1: ZERO export IPC calls (the guard returns before export)',
      callsK.report.length === 0, 'calls=' + callsK.report.length);
    ok('PUI-18b version-skew K1: no crash — the modal stays open, the card intact, no toast',
      dk.getElementById('playerProfileModal').style.display === 'flex' &&
      dk.getElementById('playerProfileBody').innerHTML === bodyBefore &&
      !/Player profile (saved|failed)/.test(dk.body.textContent));
    skewP2 = Array.from(dk.querySelectorAll('.sn-player-link')).find((b) => b.dataset.playerId === 'p2');
  } catch (e) {
    ok('PUI-18a version-skew K1: ZERO export IPC calls', false, 'RED — ' + e.message);
    ok('PUI-18b version-skew K1: no crash — the modal stays open', false, 'RED');
  }
  ok('PUI-18c the skew boot still opens other profiles after the guard (nothing broke)',
    (() => { try {
      if (!skewP2) return false;
      clickOn(wk, skewP2);
      return dk.getElementById('playerProfileModal').style.display === 'flex';
    } catch (e) { return false; } })());

  // ---------------------------------------------------------------------------
  console.log('\n---- player-profile-ui-check: ' + pass + ' passed, ' + fail + ' failed ----');
  if (fail > 0) {
    console.log('FAILURES:');
    failures.forEach((f) => console.log('  - ' + f));
    process.exit(1);
  }
  process.exit(0);
})();
