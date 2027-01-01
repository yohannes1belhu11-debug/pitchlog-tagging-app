#!/usr/bin/env node
// PitchLog / MatchTag — polish round P1: break-clock guard (register P1-a)
// ========================================================================
// Functional, DOM-level companion to renderer-wiring-check.js (same
// harness conventions: real index.html + modules + renderer.js in jsdom,
// stubbed window.matchtag, ok()/eq() counters, explicit process.exit,
// hand-computed expectations ONLY).
//
// The defect (live-observed on the Pages build, 2026-12-20, register row
// P1-a): clicking the big Start button during a break started the match
// clock while the period label stayed "Half-time" — the break accumulated
// real seconds into the match timeline. startMatchClock had no period
// guard (only the button was disabled, and only for FT), so any caller
// (touchline bar, future keyboard binding, forced-enabled button) could
// start a break clock.
//
// Fix pinned here (P1 series):
//   - renderMatchClock rule: Start disabled while clockRunning OR period
//     in {FT, HT, ET_HT} (FT pre-existing; HT/ET_HT added); Pause disabled
//     iff not running; End Half disabled on PRE_MATCH/breaks; Next Half
//     enabled iff period in {HT, FT, ET_HT} with the transition labels.
//   - startMatchClock guard: even with the button force-enabled and
//     clicked, a break start is a NO-OP — the clock display stays frozen
//     at the boundary (45:00 at HT) and the period label never changes.
//     (Regression-true: pre-fix the forced click started the clock and
//     the 250 ms display timer ticked the value past 45:00.)
//   - The guard must NOT overblock: PRE_MATCH → 1H entry, resume after a
//     pause (1H/2H), and the Next Half transitions all still work.
//   - F5 backlog (polish round): the stale window.print() comment is
//     retired — index.html's dashboard comment now names
//     exportMatchAnalysisPdf as the print pathway authority (source grep).
//
// jsdom is NOT a project dependency: it lives only in the git-ignored
// tests/.jsdom-scratch folder (see renderer-wiring-check.js header).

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

(async () => {
  const srcDir = path.join(__dirname, '..', 'src');
  const html = fs.readFileSync(path.join(srcDir, 'index.html'), 'utf-8');
  const integritySrc = fs.readFileSync(path.join(srcDir, 'integrity.js'), 'utf-8');
  const rosterSrc = fs.readFileSync(path.join(srcDir, 'roster.js'), 'utf-8');
  const rendererSrc = fs.readFileSync(path.join(srcDir, 'renderer.js'), 'utf-8');
  const analyticsViewSrc = fs.readFileSync(path.join(srcDir, 'analytics-view.js'), 'utf-8');
  const seasonViewSrc = fs.readFileSync(path.join(srcDir, 'season-view.js'), 'utf-8'); // W2-f.3 §19 delta: before renderer.js
  const tagCoreSrc = fs.readFileSync(path.join(srcDir, 'tag-core.js'), 'utf-8');

  const results = [];
  let n = 0;
  function ok(name, cond, detail) {
    n++;
    results.push({ name, pass: !!cond, detail: detail || '' });
    if (!cond) process.exitCode = 1;
  }
  function eq(name, actual, expected) {
    ok(name + ' [actual: ' + JSON.stringify(actual) + ']', actual === expected, 'expected ' + JSON.stringify(expected));
  }

  // --- window.matchtag stub (boot only — no session recovery) -----------
  const stub = {
    openVideo: async () => null,
    saveSession: async () => ({ canceled: true }),
    exportCsv: async () => ({ canceled: true }),
    exportClipPlaylist: async () => ({ canceled: true }),
    loadSession: async () => null,
    loadMultipleSessions: async () => [],
    loadSquad: async () => [{ id: 'player_1', number: '1', name: 'One' }],
    saveSquad: async () => true,
    detachVideo: async () => true,
    reattachVideo: async () => true,
    sendVideoCommand: () => {},
    onVideoState: () => {},
    onVideoClosed: () => {},
    autosaveRead: async () => null, // no recoverable autosave — clean clock state
    autosaveWrite: async () => ({ ok: true }),
    autosaveDelete: async () => ({ ok: true }),
    autosaveFlushSync: () => ({ ok: true }),
    onCloseRequested: () => {},
    onAutosaveFlushRequested: () => {},
    closeProceed: () => {}
  };

  // --- Boot the real renderer inside jsdom ------------------------------
  const dom = new JSDOM(html, { runScripts: 'dangerously', url: 'file://' + path.join(srcDir, 'index.html') });
  const win = dom.window;
  win.matchtag = stub;
  win.eval(integritySrc);
  win.eval(rosterSrc);
  win.eval(tagCoreSrc);
  win.eval(analyticsViewSrc);
  win.eval(seasonViewSrc); // W2-f.3 §19 delta: before renderer.js
  win.eval(rendererSrc);

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  await sleep(250); // let the async boot (loadSquad etc.) settle

  const doc = win.document;
  const $ = (id) => doc.getElementById(id);
  const btnStart = $('btnClockStart');
  const btnPause = $('btnClockPause');
  const btnEndHalf = $('btnClockEndHalf');
  const btnNextHalf = $('btnClockNextHalf');
  const periodEl = $('matchPeriodDisplay');
  const clockEl = $('matchClockDisplay');

  // Hand-computed disabled matrix per period (P1 rule set).
  // [Start, Pause, EndHalf, NextHalf] booleans = disabled?
  const MATRIX = {
    'PRE_MATCH': [false, true, true, true],
    '1H running': [true, false, false, true],
    '1H paused': [false, true, false, true],
    'HT': [true, true, true, false],
    '2H running': [true, false, false, true],
    '2H paused': [false, true, false, true],
    'FT': [true, true, true, false]
  };
  function checkMatrix(name) {
    const exp = MATRIX[name];
    eq(name + ': Start disabled', btnStart.disabled, exp[0]);
    eq(name + ': Pause disabled', btnPause.disabled, exp[1]);
    eq(name + ': End Half disabled', btnEndHalf.disabled, exp[2]);
    eq(name + ': Next Half disabled', btnNextHalf.disabled, exp[3]);
  }

  // --- PRE_MATCH baseline -----------------------------------------------
  checkMatrix('PRE_MATCH');
  eq('PRE_MATCH: period label', periodEl.textContent, 'Pre-match');

  // --- PRE_MATCH → 1H (the guard must NOT block the normal entry) -------
  btnStart.click();
  checkMatrix('1H running');
  eq('1H: period label', periodEl.textContent, '1st Half');

  // --- 1H → HT (End Half) — the break state ------------------------------
  btnEndHalf.click();
  checkMatrix('HT');
  eq('HT: period label', periodEl.textContent, 'Half-time');
  eq('HT: Next Half label', btnNextHalf.textContent, 'Start 2nd Half');
  ok('HT: clock display frozen at the 45:00 boundary',
     clockEl.textContent === '45:00', 'actual ' + clockEl.textContent);

  // --- THE REGRESSION: forced-enabled Start clicked during HT ------------
  btnStart.disabled = false; // simulate any caller that bypasses the render rule
  btnStart.click();
  eq('HT forced click: clock still stopped (Pause disabled)', btnPause.disabled, true);
  eq('HT forced click: period label unchanged', periodEl.textContent, 'Half-time');
  await sleep(1300); // > one 250 ms display tick — a started clock would tick past 45:00
  ok('HT forced click: clock display STILL frozen at 45:00 after 1.3 s',
     clockEl.textContent === '45:00', 'actual ' + clockEl.textContent + ' (drift = break clock ran)');
  btnStart.disabled = true; // restore the rendered rule before the next matrix read
  checkMatrix('HT'); // re-read the matrix after the forced-click episode

  // --- HT → 2H via the DEDICATED button (the only way out) ---------------
  btnNextHalf.click();
  checkMatrix('2H running');
  eq('2H: period label', periodEl.textContent, '2nd Half');

  // --- Resume-after-pause still works inside 2H (no overblock) -----------
  btnPause.click();
  checkMatrix('2H paused');
  btnStart.click();
  checkMatrix('2H running');

  // --- 2H → FT -------------------------------------------------------------
  btnEndHalf.click();
  checkMatrix('FT');
  eq('FT: period label', periodEl.textContent, 'Full-time');
  eq('FT: Next Half label', btnNextHalf.textContent, 'Start Extra Time');

  // --- F5 backlog: the stale window.print() comment is retired -----------
  const idxSrc = fs.readFileSync(path.join(srcDir, 'index.html'), 'utf-8');
  ok('F5: index.html no longer claims the retired window.print() pathway',
     !/window\.print\(\) on the OPEN dashboard/.test(idxSrc));
  ok('F5: index.html names exportMatchAnalysisPdf as the print pathway',
     /exportMatchAnalysisPdf \(renderer\.js\): save dialog/.test(idxSrc));
  ok('F5: the print-only header element sentence survives the rewrite',
     /print-only header element/.test(idxSrc));

  // --- report -------------------------------------------------------------
  const failed = results.filter((r) => !r.pass);
  console.log('polish-clock-guard-tests: ' + (n - failed.length) + '/' + n + ' checks GREEN' + (failed.length ? ' — FAILURES:' : ''));
  for (const f of failed) console.log('  FAIL ' + f.name + (f.detail ? ' — ' + f.detail : ''));
  process.exit(process.exitCode || 0);
})().catch((e) => { console.error('polish-clock-guard-tests: harness error', e); process.exit(2); });
