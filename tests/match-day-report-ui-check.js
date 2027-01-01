#!/usr/bin/env node
// =============================================================================
// Match-day report — UI wiring check (jsdom) (fresh-menu item 2, "match-day
// report"). RED-first then green. Spec:
// docs/match-day-report-specification.md (PitchLog-MATCH-DAY-REPORT-v1.0).
//
// Boots the REAL index.html DOM with the engine chain (match-day-report.js
// in the standard slot, after season-report.js) and a stubbed window.matchtag,
// then pins the Season view surface:
//
//   - the script slot law in index.html (after season-report.js, before
//     event-link.js);
//   - every loaded match row carries a Report button when the engine is
//     present (K1: absent engine → the row renders exactly as today);
//   - clicking a row's Report builds the SAME export pipeline scoped to THAT
//     ONE session and exports a single-match, print-ready HTML report
//     (match 1's report never contains match 2's context — the scoping law);
//   - the shared-pipeline refactor: the season coach report still exports
//     the SEASON report over all loaded sessions (parity after the
//     extraction);
//   - cancel stays silent; success toasts; hostile names stay escaped;
//   - self-disable (the K1 law): with match-day-report.js omitted the rows
//     render with no Report button, nothing crashes, the coach report is
//     unaffected (gated on the hooked app per the DM-2b honest-RED law).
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
// The boot chain (the season-report-ui-check subset + match-day-report.js in
// its chain slot — after season-report.js, whose parser it consumes).
const SOURCES = ['integrity.js', 'roster.js', 'analytics.js', 'player-season.js', 'recent-form.js',
  'pass-endlocation.js', 'duel-metrics.js', 'season-csv.js', 'season-report.js', 'match-day-report.js',
  'tag-core.js', 'analytics-view.js', 'season-view.js', // W2-f.3 §19 delta: before renderer.js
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

async function boot(loadMultiple, omitSource, overrides) {
  // https origin (not file://): jsdom gives opaque origins no localStorage,
  // and the report surfaces persist the team label there.
  const dom = new JSDOM(html, { runScripts: 'dangerously', url: 'https://pitchlog.test/' });
  const win = dom.window;
  win.matchtag = baseStub(Object.assign({
    loadMultipleSessions: async () => loadMultiple ? JSON.parse(JSON.stringify(loadMultiple)) : []
  }, overrides || {}));
  SOURCES.forEach((f) => {
    if (f === omitSource) return; // the K1 sub-boot omits exactly one module
    win.eval(readSrc(f));
  });
  await sleep(250);
  return { dom, win, doc: win.document };
}

// ---- fixtures (same shapes as the engine suite, condensed) ------------------

const SQUAD = [
  { id: 'p1', number: '1', name: 'G. Tesfaye' },
  { id: 'p8', number: '8', name: 'M. Ahmed' },
  { id: 'p9', number: '9', name: 'S. Bekele' },
  { id: 'p10', number: '10', name: 'D. Bekele' },
  { id: 'p12', number: '12', name: 'S. Chala' }
];
const XI_A = ['p1', 'p8', 'p10', 'p9'];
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

// match 1: hostile opponent (user data — escaping is pinned), a sub, D 1-1.
function session1() {
  const events = [
    mkEvent(1, 100, '1H', 'Recovery', 'our', 'p8', { location: { x: 0.2, y: 0.4 } }),
    mkEvent(2, 300, '1H', 'Pass', 'our', 'p10', { qualifiers: { Outcome: 'Successful' }, location: { x: 0.5, y: 0.5 } }),
    mkEvent(3, 1800, '1H', 'Goal', 'our', 'p9', { location: { x: 0.85, y: 0.5 }, scoreForBefore: 0, scoreAgainstBefore: 0, scoreForAfter: 1, scoreAgainstAfter: 0 }),
    mkEvent(4, 3000, '2H', 'Goal', 'opponent', null, { scoreForBefore: 1, scoreAgainstBefore: 0, scoreForAfter: 1, scoreAgainstAfter: 1 }),
    mkEvent(5, 3720, '2H', 'Sub', 'our', 'p8', { playerOnId: 'p12', playerOffId: 'p8' }),
    mkEvent(6, 4000, '2H', 'Shot', 'our', 'p9', { subtype: 'On target', location: { x: 0.9, y: 0.55 } }),
    mkEvent(7, 5400, '2H', 'FT', null, null)
  ];
  return {
    sourceFile: '/m1.json', __savedAt: '2026-01-10T20:00:00Z', __schemaVersion: 3,
    videoPath: null, tags: [], events,
    squad: SQUAD.map((p) => ({ ...p })),
    matchInfo: {
      competition: 'League', date: '2026-01-10', opponent: 'Riverside <FC> "A"', venue: 'V',
      homeAway: 'home', ourScore: '1', opponentScore: '1', formation: '4-3-3',
      startingXI: XI_POS.map((position, i) => ({ position, playerId: XI_A[i] }))
    },
    matchClock: { clockStartedAt: null, clockBaseSeconds: 5400, clockRunning: false, period: 'FT', scoreFor: 1, scoreAgainst: 1, videoSyncOffset: 0, selectedTeam: 'our', selectedPlayerId: null, activeSequenceId: null, nextSequenceNumber: 1 }
  };
}

// match 2: a different opponent, L 0-2 (the scoping-law oracle).
function session2() {
  const events = [
    mkEvent(1, 200, '1H', 'Pass', 'our', 'p9', { qualifiers: { Outcome: 'Successful' } }),
    mkEvent(2, 3000, '2H', 'Goal', 'opponent', null, { scoreForBefore: 0, scoreAgainstBefore: 0, scoreForAfter: 0, scoreAgainstAfter: 1 }),
    mkEvent(3, 4800, '2H', 'Goal', 'opponent', null, { scoreForBefore: 0, scoreAgainstBefore: 1, scoreForAfter: 0, scoreAgainstAfter: 2 }),
    mkEvent(4, 5400, '2H', 'FT', null, null)
  ];
  return {
    sourceFile: '/m2.json', __savedAt: '2026-01-31T20:00:00Z', __schemaVersion: 3,
    videoPath: null, tags: [], events,
    squad: SQUAD.map((p) => ({ ...p })),
    matchInfo: {
      competition: 'Cup', date: '2026-01-31', opponent: 'City Rovers', venue: 'W',
      homeAway: 'away', ourScore: '0', opponentScore: '2', formation: '4-4-2',
      startingXI: [{ position: 'GK', playerId: 'p1' }, { position: 'CM', playerId: 'p8' }, { position: 'ST', playerId: 'p9' }]
    },
    matchClock: { clockStartedAt: null, clockBaseSeconds: 5400, clockRunning: false, period: 'FT', scoreFor: 0, scoreAgainst: 2, videoSyncOffset: 0, selectedTeam: 'our', selectedPlayerId: null, activeSequenceId: null, nextSequenceNumber: 1 }
  };
}

// =============================================================================
(async () => {
  console.log('== Match-day report — Season view UI wiring check ==\n');

  // --- MD-1: script slot law in index.html ------------------------------------
  const posMdr = html.indexOf('src="match-day-report.js"');
  const posSr = html.indexOf('src="season-report.js"');
  const posEl = html.indexOf('src="event-link.js"');
  const posRenderer = html.indexOf('src="renderer.js"');
  ok('MD-1a match-day-report.js tag exists in index.html', posMdr !== -1);
  ok('MD-1b slot: AFTER season-report.js (its parser), BEFORE event-link.js + renderer.js',
    posMdr !== -1 && posSr !== -1 && posEl !== -1 && posRenderer !== -1 &&
    posSr < posMdr && posMdr < posEl && posMdr < posRenderer);
  ok('MD-1c the renderer consumes window.MatchDayReport (the K1 guard present)',
    /window\.MatchDayReport/.test(rendererSrc));

  // --- MD-2..MD-7: the hooked app ---------------------------------------------
  const calls = { report: [] };
  const { win, doc } = await boot([session1(), session2()], null, {
    exportReportHtml: async (htmlStr, suggestedName) => {
      calls.report.push({ htmlStr, suggestedName });
      return { filePath: '/saved/' + suggestedName, canceled: false };
    }
  });

  // Precondition (not a hooks check): the boot harness must expose the module
  // (the sources list evals it even before index.html carries the tag — the
  // RED verdict below is about the RENDERER hooks, never the boot).
  if (typeof win.MatchDayReport !== 'object' ||
      typeof win.MatchDayReport.buildMatchDay !== 'function' ||
      typeof win.MatchDayReport.renderMatchDayReport !== 'function') {
    console.error('boot broken: window.MatchDayReport not exposed (sources list / module)');
    process.exit(2);
  }

  clickOn(win, doc.getElementById('btnSeasonView'));
  await sleep(50);
  clickOn(win, doc.getElementById('btnAddSeasonMatches'));
  await sleep(400);

  // --- MD-2: the Report button on every loaded match row ----------------------
  const rows = doc.querySelectorAll('#seasonMatchList .season-match-row');
  const reportBtns = doc.querySelectorAll('#seasonMatchList .season-match-report');
  // Precondition (not a hooks check): the sessions must have loaded — a broken
  // loader aborts the harness; the RED verdict is about the hooks.
  if (rows.length !== 2) {
    console.error('boot broken: expected 2 loaded match rows, got ' + rows.length);
    process.exit(2);
  }
  ok('MD-2b every match row carries a Report button',
    reportBtns.length === 2, 'buttons=' + reportBtns.length);
  ok('MD-2c the button is labelled "Report"',
    reportBtns.length === 2 && Array.from(reportBtns).every((b) => /Report/.test(b.textContent)));

  // --- MD-3: click row 1 → the single-match export ----------------------------
  // RED gate: without the hooks there is no button — the checks below fail
  // honestly instead of crashing (the PP PUI-5 pattern).
  if (reportBtns.length !== 2) {
    ['MD-3a export IPC called once', 'MD-3b suggested file name', 'MD-3c self-contained document',
     'MD-3d team label in the masthead', 'MD-3e match 1 context present (escaped)',
     'MD-3f the scoping law: match 2 never in match 1\'s report', 'MD-3g the result chip + score rendered',
     'MD-3h no NaN / undefined / Infinity', 'MD-3i success toast'].forEach(function (name) {
      ok(name, false, 'RED — no Report buttons (the hooks are missing)');
    });
    ['MD-4a second report exported', 'MD-4b match 2 context present',
     'MD-4c the scoping law: match 1 never in match 2\'s report'].forEach(function (name) {
      ok(name, false, 'RED — no Report buttons (the hooks are missing)');
    });
  } else {
  const teamInput = doc.getElementById('seasonReportTeamName');
  if (teamInput) teamInput.value = 'Test FC';
  clickOn(win, reportBtns[0]);
  await sleep(500);

  ok('MD-3a export IPC called once', calls.report.length === 1, 'calls=' + calls.report.length);
  if (calls.report[0]) {
    const r1 = calls.report[0];
    ok('MD-3b suggested file name match-day-report.html',
      r1.suggestedName === 'match-day-report.html', r1.suggestedName);
    ok('MD-3c self-contained document',
      r1.htmlStr.slice(0, 15) === '<!DOCTYPE html>' &&
      !/https?:\/\/|<script|@import/.test(r1.htmlStr));
    ok('MD-3d team label in the masthead (the SAME input the coach report reads)',
      r1.htmlStr.indexOf('Test FC — Match-day report') !== -1);
    ok('MD-3e match 1 context present (hostile opponent escaped)',
      r1.htmlStr.indexOf('Riverside &lt;FC&gt; &quot;A&quot;') !== -1);
    ok('MD-3f the scoping law: match 2 context NEVER in match 1\'s report',
      r1.htmlStr.indexOf('City Rovers') === -1);
    ok('MD-3g the result chip + score rendered',
      r1.htmlStr.indexOf('chip-d') !== -1 && r1.htmlStr.indexOf('1 : 1') !== -1);
    ok('MD-3h no NaN / undefined / Infinity', !/NaN|undefined|Infinity/.test(r1.htmlStr));
  }
  ok('MD-3i success toast',
    /Match report saved: match-day-report\.html/.test(doc.body.textContent));

  // --- MD-4: click row 2 → the OTHER match ------------------------------------
  const btns2 = doc.querySelectorAll('#seasonMatchList .season-match-report');
  clickOn(win, btns2[1]);
  await sleep(500);
  ok('MD-4a second report exported', calls.report.length === 2, 'calls=' + calls.report.length);
  if (calls.report[1]) {
    const r2 = calls.report[1];
    ok('MD-4b match 2 context present',
      r2.htmlStr.indexOf('City Rovers') !== -1);
    ok('MD-4c the scoping law: match 1 context NEVER in match 2\'s report',
      r2.htmlStr.indexOf('Riverside') === -1);
  }
  }

  // --- MD-5: the shared-pipeline refactor parity (the season coach report) ----
  clickOn(win, doc.getElementById('btnExportSeasonCoachReport'));
  await sleep(600);
  ok('MD-5a the season coach report still exports after the extraction',
    calls.report.length === 3, 'calls=' + calls.report.length);
  if (calls.report[2]) {
    const r3 = calls.report[2];
    ok('MD-5b it is the SEASON report (its own file name + masthead)',
      r3.suggestedName === 'season-coach-report.html' &&
      r3.htmlStr.indexOf('Season Report') !== -1);
    ok('MD-5c the season scope preserved: BOTH matches in the season report',
      r3.htmlStr.indexOf('Riverside') !== -1 && r3.htmlStr.indexOf('City Rovers') !== -1);
  }

  // --- MD-6: cancel stays silent ----------------------------------------------
  const callsB = { report: [] };
  const { win: wb, doc: db } = await boot([session1()], null, {
    exportReportHtml: async (htmlStr, suggestedName) => {
      callsB.report.push({ htmlStr, suggestedName });
      return { canceled: true };
    }
  });
  clickOn(wb, db.getElementById('btnSeasonView'));
  await sleep(50);
  clickOn(wb, db.getElementById('btnAddSeasonMatches'));
  await sleep(400);
  const btnB = db.querySelector('#seasonMatchList .season-match-report');
  if (!btnB) {
    ok('MD-6a cancel path: the Report button exists (RED — hooks missing)', false);
  } else {
    clickOn(wb, btnB);
    await sleep(500);
    ok('MD-6a cancel path: the IPC was called once',
      callsB.report.length === 1, 'calls=' + callsB.report.length);
    ok('MD-6b cancel stays silent (no saved toast, no error toast)',
      !/Match report (saved|failed)/.test(db.body.textContent));
  }

  // --- MD-7: self-disabling (the K1 law) — gated on the HOOKED app ------------
  // (the DM-2b honest-RED law: a negative check is vacuously true when the
  // surface is absent — it only has teeth once the hooked app carries it)
  if (reportBtns.length !== 2) {
    ok('MD-7a K1 self-disable (engine omitted → no Report button)', false,
      'RED — the report buttons are absent even with the engine loaded (the hooks are missing)');
  } else {
    const { win: w2, doc: d2 } = await boot([session1(), session2()], 'match-day-report.js');
    clickOn(w2, d2.getElementById('btnSeasonView'));
    await sleep(50);
    clickOn(w2, d2.getElementById('btnAddSeasonMatches'));
    await sleep(400);
    ok('MD-7a K1 self-disable: engine omitted → no window.MatchDayReport',
      typeof w2.MatchDayReport === 'undefined');
    ok('MD-7b the match rows still render, with NO Report button (exactly as today)',
      d2.querySelectorAll('#seasonMatchList .season-match-row').length === 2 &&
      d2.querySelectorAll('#seasonMatchList .season-match-report').length === 0);
    ok('MD-7c the remove buttons still work (the row template is otherwise intact)',
      d2.querySelectorAll('#seasonMatchList .season-match-remove').length === 2);
    const callsK1 = { report: [] };
    // the coach report is unaffected by the match-day engine's absence
    w2.matchtag.exportReportHtml = async (htmlStr, suggestedName) => {
      callsK1.report.push({ htmlStr, suggestedName });
      return { filePath: '/saved/' + suggestedName, canceled: false };
    };
    clickOn(w2, d2.getElementById('btnExportSeasonCoachReport'));
    await sleep(600);
    ok('MD-7d the coach report still exports without the match-day engine',
      callsK1.report.length === 1 && callsK1.report[0].suggestedName === 'season-coach-report.html');
  }

  // ---------------------------------------------------------------------------
  console.log('\n---- match-day-report-ui-check: ' + pass + ' passed, ' + fail + ' failed ----');
  if (fail > 0) {
    console.log('FAILURES:');
    failures.forEach((f) => console.log('  - ' + f));
    process.exit(1);
  }
  process.exit(0);
})().catch((e) => {
  console.error('suite crashed: ' + (e && e.stack ? e.stack : String(e)));
  process.exit(1);
});
