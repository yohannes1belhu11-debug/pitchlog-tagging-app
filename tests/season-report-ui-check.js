#!/usr/bin/env node
// =============================================================================
// Season Coach Report — UI wiring check (jsdom) (register P3 item 4d, phase 2)
//
// Boots the REAL index.html with the full engine chain (integrity, roster,
// analytics, player-season, recent-form, pass-endlocation, duel-metrics,
// season-csv, season-report, tag-core, analytics-view, renderer) and a
// stubbed window.matchtag, then pins the in-app "Coach report" surface:
//
//   - load order: season-report.js sits AFTER season-csv.js and BEFORE
//     renderer.js (same-slot law as the other engine modules);
//   - the season modal carries the button + the optional team-name input,
//     and the input's label flows into the report masthead (and persists);
//   - clicking the button runs the SAME shared season pipeline and hands the
//     self-contained HTML to file:exportReportHtml (save + open in browser);
//   - the refactored player×match CSV export still works (shared helper);
//   - guards: empty season → actionable toast; missing report engine →
//     silent no-op; canceled save → no success toast.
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
const readSrc = (f) => fs.readFileSync(path.join(srcDir, f), 'utf-8');
const integritySrc = readSrc('integrity.js');
const rosterSrc = readSrc('roster.js');
const analyticsSrc = readSrc('analytics.js');
const playerSeasonSrc = readSrc('player-season.js');
const recentFormSrc = readSrc('recent-form.js');
const passEndSrc = readSrc('pass-endlocation.js');
const duelMetricsSrc = readSrc('duel-metrics.js');
const seasonCsvSrc = readSrc('season-csv.js');
const seasonReportSrc = readSrc('season-report.js');
const tagCoreSrc = readSrc('tag-core.js');
const analyticsViewSrc = readSrc('analytics-view.js');
const seasonViewSrc = readSrc('season-view.js'); // W2-f.3 §19 delta: before renderer.js
const rendererSrc = readSrc('renderer.js');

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
    exportReportHtml: async () => ({ canceled: true }), // PR #28: coach report surface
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

async function boot(loadMultiple, overrides) {
  // https origin (not file://): jsdom gives opaque origins no localStorage,
  // and the coach report's team label persists there. Nothing in the boot
  // chain fetches resources, so the origin choice is free for this suite.
  const dom = new JSDOM(html, { runScripts: 'dangerously', url: 'https://pitchlog.test/' });
  const win = dom.window;
  win.matchtag = baseStub(Object.assign({
    loadMultipleSessions: async () => loadMultiple ? JSON.parse(JSON.stringify(loadMultiple)) : []
  }, overrides || {}));
  win.eval(integritySrc);
  win.eval(rosterSrc);
  win.eval(analyticsSrc);
  win.eval(playerSeasonSrc);
  win.eval(recentFormSrc);
  win.eval(passEndSrc);
  win.eval(duelMetricsSrc);
  win.eval(seasonCsvSrc);
  win.eval(seasonReportSrc);
  win.eval(tagCoreSrc);
  win.eval(analyticsViewSrc);
  win.eval(seasonViewSrc); // W2-f.3 §19 delta: before renderer.js
  win.eval(rendererSrc);
  await sleep(250);
  return { dom, win, doc: win.document };
}

// ---- fixtures (same shapes as the engine tests, condensed) ------------------

const SQUAD = [
  { id: 'p1', number: '1', name: 'G. Tesfaye' },
  { id: 'p8', number: '8', name: 'M. Ahmed' },
  { id: 'p9', number: '9', name: 'S. Bekele' },
  { id: 'p10', number: '10', name: 'D. Bekele' },
  { id: 'p12', number: '12', name: 'S. Chala' }
];
const XI_IDS = ['p1', 'p8', 'p10', 'p9'];
const XI_POS = ['GK', 'CM', 'CM', 'ST'];

function mkEvent(id, time, period, label, team, playerId, extra) {
  return Object.assign({
    id, time, videoTime: time, matchTime: time, matchSeconds: time,
    officialMinute: Math.ceil(time / 60), second: Math.floor(time) % 60,
    period, label, subtype: null, qualifiers: {}, location: null,
    playerId: playerId || null, playerOffId: null, playerOnId: null,
    side: team === 'our' ? 'for' : (team === 'opponent' ? 'against' : null),
    team: team || null, sequenceId: null,
    scoreForBefore: 0, scoreAgainstBefore: 0,
    scoreForAfter: null, scoreAgainstAfter: null,
    isInterval: false, startTime: null, endTime: null, outcome: null
  }, extra || {});
}

function matchSession(sourceFile, date, opponent, wins) {
  const events = [];
  let id = 1;
  for (let i = 0; i < 4; i++) {
    events.push(mkEvent(id++, 100 + i * 150, '1H', 'Recovery', 'our', 'p8',
      { location: { x: 0.2 + (i % 2) * 0.3, y: 0.4 } }));
  }
  for (let i = 0; i < 3; i++) {
    events.push(mkEvent(id++, 300 + i * 100, '1H', 'Pass', 'our', 'p10', { qualifiers: { Outcome: 'Successful' } }));
  }
  events.push(mkEvent(id++, 900, '1H', 'Pass', 'our', 'p10', { qualifiers: { Outcome: 'Unsuccessful' } }));
  // one our goal (p9) + one opponent goal when the match is a loss
  events.push(mkEvent(id++, 1800, '1H', 'Goal', 'our', 'p9',
    { scoreForBefore: 0, scoreAgainstBefore: 0, scoreForAfter: 1, scoreAgainstAfter: 0 }));
  if (!wins) {
    events.push(mkEvent(id++, 3000, '2H', 'Goal', 'opponent', null,
      { scoreForBefore: 1, scoreAgainstBefore: 0, scoreForAfter: 1, scoreAgainstAfter: 1 }));
    events.push(mkEvent(id++, 4600, '2H', 'Goal', 'opponent', null,
      { scoreForBefore: 1, scoreAgainstBefore: 1, scoreForAfter: 1, scoreAgainstAfter: 2 }));
  }
  const scoreFor = wins ? 1 : 1;
  const scoreAgainst = wins ? 0 : 2;
  return {
    sourceFile,
    __savedAt: date + 'T20:00:00Z',
    __schemaVersion: 3,
    videoPath: null,
    tags: [],
    events,
    squad: SQUAD.map((p) => ({ ...p })),
    matchInfo: {
      competition: 'League', date, opponent, venue: 'V', homeAway: 'home',
      ourScore: String(scoreFor), opponentScore: String(scoreAgainst), formation: '4-3-3',
      startingXI: XI_POS.map((position, i) => ({ position, playerId: XI_IDS[i] }))
    },
    matchClock: {
      clockStartedAt: null, clockBaseSeconds: 5400, clockRunning: false,
      period: 'FT', scoreFor, scoreAgainst, videoSyncOffset: 0,
      selectedTeam: 'our', selectedPlayerId: null, activeSequenceId: null, nextSequenceNumber: 1
    }
  };
}

// =============================================================================
(async () => {
  console.log('== Season coach report — Season view UI wiring check ==\n');

  // --- SCR-1: script order in index.html (same-slot law) ----------------------
  const posCsv = html.indexOf('<script src="season-csv.js"></script>');
  const posReport = html.indexOf('<script src="season-report.js"></script>');
  const posRenderer = html.indexOf('<script src="renderer.js"></script>');
  ok('SCR-1a season-report.js tag exists', posReport !== -1);
  ok('SCR-1b after season-csv.js, before renderer.js', posCsv !== -1 && posRenderer !== -1 &&
    posCsv < posReport && posReport < posRenderer,
    'csv=' + posCsv + ' report=' + posReport + ' renderer=' + posRenderer);
  ok('SCR-1c modal has button + team input',
    html.indexOf('id="btnExportSeasonCoachReport"') !== -1 && html.indexOf('id="seasonReportTeamName"') !== -1);

  // --- SCR-2: happy path — two sessions, team label set, save + open ----------
  const m1 = matchSession('/ui-r1.json', '2025-09-13', 'Riverside FC', true);
  const m2 = matchSession('/ui-r2.json', '2025-09-20', 'Northport', false);
  const calls = { report: [], csv: [] };
  const { win, doc } = await boot([m1, m2], {
    exportReportHtml: async (htmlStr, suggestedName) => {
      calls.report.push({ htmlStr, suggestedName });
      return { canceled: false, filePath: '/tmp/season-coach-report.html' };
    },
    exportCsv: async (csvStr, suggestedName) => {
      calls.csv.push({ csvStr, suggestedName });
      return { canceled: false, filePath: '/tmp/season-player.csv' };
    }
  });

  ok('SCR-2a engines exposed', typeof win.SeasonReport === 'object' &&
    typeof win.SeasonReport.renderReport === 'function' &&
    typeof win.SeasonCsvEngine === 'object');

  clickOn(win, doc.getElementById('btnSeasonView'));
  await sleep(50);
  clickOn(win, doc.getElementById('btnAddSeasonMatches'));
  await sleep(300);
  ok('SCR-2b two sessions loaded', doc.querySelectorAll('#seasonMatchList .season-match-row').length === 2);

  const teamInput = doc.getElementById('seasonReportTeamName');
  ok('SCR-2c team input present + empty by default', !!teamInput && teamInput.value === '');
  teamInput.value = 'Test FC';
  clickOn(win, doc.getElementById('btnExportSeasonCoachReport'));
  await sleep(300);
  ok('SCR-2d report IPC called once', calls.report.length === 1, 'calls=' + calls.report.length);
  if (calls.report.length === 1) {
    const rep = calls.report[0];
    ok('SCR-2e suggested file name', rep.suggestedName === 'season-coach-report.html', rep.suggestedName);
    ok('SCR-2f self-contained document', rep.htmlStr.slice(0, 15) === '<!DOCTYPE html>' &&
      rep.htmlStr.indexOf('</html>') !== -1);
    ok('SCR-2g team label in masthead', rep.htmlStr.indexOf('Test FC — Season Report') !== -1);
    ok('SCR-2h season label derived from dates', rep.htmlStr.indexOf('2025/26') !== -1);
    ok('SCR-2i match results carry the opponents', rep.htmlStr.indexOf('Riverside FC') !== -1 &&
      rep.htmlStr.indexOf('Northport') !== -1);
    ok('SCR-2j no NaN/undefined/Infinity', !/NaN|undefined|Infinity/.test(rep.htmlStr));
    ok('SCR-2k no external references', !/https?:\/\/|<script|@import/.test(rep.htmlStr));
    ok('SCR-2l record tally 1W 0D 1L', rep.htmlStr.indexOf('1W · 0D · 1L') !== -1);
  }
  ok('SCR-2m team label persisted', win.localStorage.getItem('pitchlog-season-report-team') === 'Test FC');
  ok('SCR-2n success toast', /Coach report saved: season-coach-report\.html/.test(doc.body.textContent));

  // --- SCR-3: the refactored CSV export still works (shared helper) -----------
  clickOn(win, doc.getElementById('btnExportSeasonPlayerCsv'));
  await sleep(300);
  ok('SCR-3a CSV export IPC called once', calls.csv.length === 1, 'calls=' + calls.csv.length);
  if (calls.csv.length === 1) {
    ok('SCR-3b CSV export payload sane', calls.csv[0].csvStr.indexOf('SEASON_SUMMARY') !== -1 &&
      calls.csv[0].suggestedName === 'season-player.csv');
  }

  // --- SCR-4: guards -----------------------------------------------------------
  // Missing report engine → silent no-op (no second IPC call).
  const before = calls.report.length;
  win.SeasonReport = null;
  clickOn(win, doc.getElementById('btnExportSeasonCoachReport'));
  await sleep(200);
  ok('SCR-4a missing engine → silent no-op', calls.report.length === before);

  // Empty season → actionable toast (fresh boot, no sessions).
  const calls2 = { report: 0, toasts: [] };
  const b2 = await boot([], {
    exportReportHtml: async () => { calls2.report++; return { canceled: false, filePath: '/x.html' }; }
  });
  clickOn(b2.win, b2.doc.getElementById('btnSeasonView'));
  await sleep(50);
  clickOn(b2.win, b2.doc.getElementById('btnAddSeasonMatches'));
  await sleep(150);
  clickOn(b2.win, b2.doc.getElementById('btnExportSeasonCoachReport'));
  await sleep(200);
  ok('SCR-4b empty season → actionable toast, no IPC', calls2.report === 0 &&
    /Nothing to export — no season matches are loaded/.test(b2.doc.body.textContent));

  // Canceled save → no success toast.
  const b3 = await boot([m1], {
    exportReportHtml: async () => ({ canceled: true })
  });
  clickOn(b3.win, b3.doc.getElementById('btnSeasonView'));
  await sleep(50);
  clickOn(b3.win, b3.doc.getElementById('btnAddSeasonMatches'));
  await sleep(150);
  clickOn(b3.win, b3.doc.getElementById('btnExportSeasonCoachReport'));
  await sleep(200);
  ok('SCR-4c canceled save → no success toast', !/Coach report saved:/.test(b3.doc.body.textContent));

  // --- summary -----------------------------------------------------------------
  console.log('\nSEASON-REPORT UI CHECK: ' + pass + '/' + (pass + fail) + ' checks passed');
  if (fail > 0) {
    console.log('FAILED:');
    failures.forEach((f) => console.log('  - ' + f));
  }
  // Explicit exit: the booted renderer keeps jsdom timers alive (match clock,
  // autosave) — without this node would never settle (house convention).
  process.exit(fail > 0 ? 1 : 0);
})().catch((e) => { console.error(e && e.stack || e); process.exit(1); });
