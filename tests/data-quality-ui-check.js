#!/usr/bin/env node
// =============================================================================
// Data-Quality Panel — UI wiring check (jsdom) (fresh-menu item 3, "data-
// quality panel"). RED-first then green. Spec:
// docs/data-quality-panel-specification.md (PitchLog-DATA-QUALITY-PANEL-v1.0).
//
// Boots the REAL index.html with the engine chain (data-quality.js in the
// standard slot, after player-profile.js) and a stubbed window.matchtag, then
// pins the Season view surface:
//
//   - script slot law + the Data quality section markup in index.html;
//   - the honest empty state on a clean boot;
//   - mixed-gap fixtures render per-match rows + the totals strip;
//   - THE LOADER CARRY-THROUGH PIN (the caught wiring gap, spec §5): a loaded
//     session's opponentLines reaches the season surfaces — the panel's
//     lines cell AND the captured season player CSV export (the
//     line_breaking_passes cell for a breaking player is non-empty) AND the
//     match-day report's line-break section;
//   - K1: without data-quality.js the honest engine-absent note, the rest of
//     the Season view byte-identical; without line-break.js the per-dimension
//     absent note with the other dimensions intact;
//   - remove-a-match re-render; hostile-name escaping; determinism.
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
const readSrc = (f) => {
  // Honest RED: the module not built yet — a missing file loads nothing
  // (exactly the K1 absent-engine case the harness must survive).
  try { return fs.readFileSync(path.join(srcDir, f), 'utf-8'); }
  catch (e) { return ''; }
};
const sources = ['integrity.js', 'roster.js', 'analytics.js', 'player-season.js', 'recent-form.js',
  'pass-endlocation.js', 'line-break.js', 'duel-metrics.js', 'season-csv.js', 'season-report.js',
  'match-day-report.js', 'event-link.js', 'shot-map.js', 'opponent-scout.js', 'player-profile.js',
  'data-quality.js', 'tag-core.js', 'analytics-view.js', 'season-view.js', // W2-f.3 §19 delta: before renderer.js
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

let capturedCsv = null;
let capturedReportHtml = null;
async function boot(loadMultiple, omitSource) {
  capturedCsv = null;
  capturedReportHtml = null;
  const dom = new JSDOM(html, { runScripts: 'dangerously', url: 'https://pitchlog.test/' });
  const win = dom.window;
  win.matchtag = baseStub({
    loadMultipleSessions: async () => loadMultiple ? JSON.parse(JSON.stringify(loadMultiple)) : [],
    exportCsv: async (csv) => { capturedCsv = csv; return { canceled: false, filePath: '/season-player.csv' }; },
    exportReportHtml: async (doc) => { capturedReportHtml = doc; return { canceled: false, filePath: '/match-day-report.html' }; }
  });
  sources.filter((f) => f !== omitSource).forEach((f) => win.eval(readSrc(f)));
  await sleep(250);
  return { dom, win, doc: win.document };
}

// ---- fixtures (the PP/line-break UI conventions) --------------------------------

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
  const s = {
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
  if (opts.opponentLines !== undefined) s.opponentLines = opts.opponentLines;
  return s;
}

// Session 1 — gaps everywhere (see tests/data-quality-check.js session A):
// 6 tagged shots (4 unlocated across all three team buckets), 1 linked +
// 2 unlinked presses, a live 1H line with p8's breaking pass and p9's
// unmeasurable 2H pass. Opponent name is hostile on purpose.
const sess1 = mkSession({
  sourceFile: '/dq-a.json', date: '2026-08-01', opponent: 'Defenders <FC>',
  opponentLines: { '1H': 0.5 },
  events: [
    ev({ id: 1, time: 60, label: 'Shot', team: 'our', playerId: 'p8', subtype: 'On target', location: { x: 0.7, y: 0.5 } }),
    ev({ id: 2, time: 120, label: 'Shot', team: 'our', playerId: 'p8', subtype: 'Off target', location: null }),
    ev({ id: 3, time: 180, label: 'Goal', team: 'our', playerId: 'p9', location: { x: 'x' } }),
    ev({ id: 4, time: 240, label: 'Shot', team: 'opponent', subtype: 'Blocked', location: { x: 0.2, y: 0.5 } }),
    ev({ id: 5, time: 300, label: 'Shot', team: 'opponent', subtype: 'On target', location: null }),
    ev({ id: 6, time: 360, label: 'Shot', team: null, subtype: null, location: null }),
    ev({ id: 't1', time: 100, label: 'Turnover', team: 'our' }),
    ev({ id: 'e2', time: 105, label: 'Press', team: 'our', playerId: 'p8', relatedEventId: 't1' }),
    ev({ id: 'e3', time: 200, label: 'Press', team: 'our', playerId: 'p9', relatedEventId: 'nope' }),
    ev({ id: 'e4', time: 300, label: 'Press', team: 'our', playerId: 'p8' }),
    ev({ id: 'e5', time: 400, label: 'Pass', team: 'our', playerId: 'p8',
      location: { x: 0.25, y: 0.5 }, endLocation: { x: 0.75, y: 0.5 } }),
    ev({ id: 'e6', time: 500, label: 'Pass', team: 'our', playerId: 'p9', period: '2H',
      location: { x: 0.3, y: 0.5 }, endLocation: { x: 0.6, y: 0.5 } })
  ]
});

// Session 2 — no shots, no presses, dead lines only (string + null values).
const sess2 = mkSession({
  sourceFile: '/dq-b.json', date: '2026-08-08', opponent: 'Rovers',
  opponentLines: { '1H': '0.66', '2H': null },
  events: [
    ev({ id: 'e1', time: 100, label: 'Pass', team: 'our', playerId: 'p8', period: '2H',
      location: { x: 0.3, y: 0.5 }, endLocation: { x: 0.6, y: 0.5 } })
  ]
});

// Session 3 — legacy file (no opponentLines key), one clean located shot.
const sess3 = mkSession({
  sourceFile: '/dq-c.json', date: '2026-08-15', opponent: 'Wanderers',
  events: [
    ev({ id: 1, time: 60, label: 'Shot', team: 'our', playerId: 'p9', subtype: 'On target', location: { x: 0.9, y: 0.1 } })
  ]
});

async function openSeason(win, doc) {
  clickOn(win, doc.getElementById('btnSeasonView'));
  await sleep(50);
  clickOn(win, doc.getElementById('btnAddSeasonMatches'));
  await sleep(300);
}

function sectionEl(doc) { return doc.getElementById('seasonDataQuality'); }

(async () => {
  console.log('== Data-Quality Panel — Season view UI wiring check ==\n');

  // --- DQU-1: source wiring ------------------------------------------------------
  const posPP = html.indexOf('<script src="player-profile.js"></script>');
  const posDQ = html.indexOf('<script src="data-quality.js"></script>');
  const posMA = html.indexOf('<script src="match-analysis.js"></script>');
  ok('DQU-1a data-quality.js script tag exists', posDQ !== -1);
  ok('DQU-1b after player-profile.js, before match-analysis.js (the standard slot)',
    posPP !== -1 && posDQ !== -1 && posMA !== -1 && posPP < posDQ && posDQ < posMA,
    'pp=' + posPP + ' dq=' + posDQ + ' ma=' + posMA);
  ok('DQU-1c the section markup exists (header + container)',
    html.indexOf('id="seasonDataQuality"') !== -1 && /Data quality/.test(html));
  ok('DQU-1d renderSeasonDataQuality is called wherever the season sections re-render (open + add + remove ≥ 3 call sites)',
    /function renderSeasonDataQuality/.test(rendererSrc) &&
    (rendererSrc.match(/renderSeasonDataQuality\(\)/g) || []).length >= 3,
    'calls=' + (rendererSrc.match(/renderSeasonDataQuality\(\)/g) || []).length);
  ok('DQU-1e THE LOADER CARRY-THROUGH (spec §5): the add-matches loader carries opponentLines verbatim',
    /opponentLines:\s*data\.opponentLines !== undefined \? data\.opponentLines : null/.test(rendererSrc),
    'the push drops opponentLines — the season line-break surfaces cannot populate');

  // --- DQU-2: the honest empty state ----------------------------------------------
  {
    const { dom, win, doc } = await boot([]);
    clickOn(win, doc.getElementById('btnSeasonView'));
    await sleep(50);
    const el = sectionEl(doc);
    ok('DQU-2a the section renders the honest load note on a clean boot',
      !!el && /Load one or more match sessions/.test(el.textContent));
    ok('DQU-2b no row markup with no matches loaded',
      !!el && el.querySelectorAll('.dq-match-row').length === 0);
    dom.window.close();
  }

  // --- DQU-3..DQU-7: mixed-gap fixtures + the loader pin ----------------------------
  // RED gate: without the hooks there is no section/engine — the interactive
  // checks below fail honestly instead of crashing (the MD-3 pattern).
  const INTERACTIVE = [
    'DQU-3a one row per loaded match (3)',
    'DQU-3b hostile opponent name renders as INTACT text (never markup)',
    'DQU-3c shots cell: 6 tagged · 4 not placed with the team split',
    'DQU-3d the no-shots honest word (session 2)',
    'DQU-3e presses cell: 3 Press events · 1 linked · 2 unlinked',
    'DQU-3f the no-presses honest word (sessions 2/3)',
    'DQU-3g lines cell: the recorded disclosure as percentages (1H 50%)',
    'DQU-3h the not-recorded cell + the unmeasured tally (session 2)',
    'DQU-3i totals strip: 4 unlocated · 2 unlinked · 2 of 3 without a recorded line',
    'DQU-3j no NaN/undefined in the section',
    'DQU-4a the panel lines cell proves the loader carried opponentLines (1H 50% from the FILE)',
    'DQU-4b the season player CSV export carries the 82-column header with line_breaking_passes',
    'DQU-4c THE EXPORT PIN: p8\'s SEASON_SUMMARY line_breaking_passes cell is 1 (the loader fixed — season-pooled, populated from the loaded file)',
    'DQU-4d THE MATCH-DAY PIN: the report\'s line-break section populates (attributed count, not the re-export note)',
    'DQU-6a removing a match re-renders the panel (3 → 2 rows)',
    'DQU-6b the removed match\'s gaps left the totals strip',
    'DQU-7a close + reopen the Season view → the section is byte-identical'
  ];
  {
    const { dom, win, doc } = await boot([sess1, sess2, sess3]);
    const el0 = sectionEl(doc);
    const gate = !!(el0 && typeof win.DataQualityEngine === 'object');
    ok('DQU-3 harness precondition (section element + window.DataQualityEngine)', gate,
      'section=' + !!el0 + ' engine=' + (typeof win.DataQualityEngine));
    if (!gate) {
      INTERACTIVE.forEach((name) => ok(name, false, 'RED — the hooks are missing'));
    } else {
      await openSeason(win, doc);
      const el = sectionEl(doc);
      const t = el.textContent;
      ok('DQU-3a one row per loaded match (3)', el.querySelectorAll('.dq-match-row').length === 3,
        'rows=' + el.querySelectorAll('.dq-match-row').length);
      ok('DQU-3b hostile opponent name renders as INTACT text (never markup)',
        t.indexOf('Defenders <FC>') !== -1 && !el.querySelector('fc') &&
        el.querySelectorAll('.dq-match-label').length >= 1);
      ok('DQU-3c shots cell: 6 tagged · 4 not placed with the team split',
        /6 tagged/.test(t) && /4 not placed/.test(t) && /ours 2/.test(t) &&
        /theirs 1/.test(t) && /unattributed 1/.test(t));
      ok('DQU-3d the no-shots honest word (session 2)', /no shots tagged/.test(t));
      ok('DQU-3e presses cell: 3 Press events · 1 linked · 2 unlinked',
        /3 Press events/.test(t) && /1 linked/.test(t) && /2 unlinked/.test(t));
      ok('DQU-3f the no-presses honest word (sessions 2/3)', /no Press events tagged/.test(t));
      ok('DQU-3g lines cell: the recorded disclosure as percentages (1H 50%)', /1H 50%/.test(t));
      ok('DQU-3h the not-recorded cell + the unmeasured tally (session 2)',
        /not recorded/.test(t) && /could not be measured/.test(t));
      ok('DQU-3i totals strip: 4 unlocated · 2 unlinked · 2 of 3 without a recorded line',
        /4 unlocated shots/.test(t) && /2 unlinked presses/.test(t) &&
        /2 of 3 matches without a recorded line/.test(t));
      ok('DQU-3j no NaN/undefined in the section', !/NaN|undefined/.test(el.innerHTML));

      // --- DQU-4: the loader carry-through pin (the caught wiring gap) -------------
      ok('DQU-4a the panel lines cell proves the loader carried opponentLines (1H 50% from the FILE)',
        /1H 50%/.test(t));

      // The export surface: the captured season player CSV's line_breaking_passes
      // cell for the breaking player is NON-EMPTY (populated through the loader).
      clickOn(win, doc.getElementById('btnExportSeasonPlayerCsv'));
      await sleep(250);
      let cell = null, headerOk = false;
      if (capturedCsv) {
        const lines = capturedCsv.split('\n');
        headerOk = lines[0].split(',').length === 82 &&
          lines[0].split(',')[81] === 'line_breaking_passes';
        const row = lines.slice(1).find((l) => {
          const c = l.split(',');
          return c[0] === 'SEASON_SUMMARY' && c[7] === 'p8';
        });
        cell = row ? row.split(',')[81] : null;
      }
      ok('DQU-4b the season player CSV export carries the 82-column header with line_breaking_passes',
        headerOk, 'captured=' + (capturedCsv ? 'yes' : 'none'));
      ok('DQU-4c THE EXPORT PIN: p8\'s SEASON_SUMMARY line_breaking_passes cell is 1 (the loader fixed — season-pooled, populated from the loaded file)',
        cell === '1', 'cell=' + JSON.stringify(cell));

      // The match-day report surface: the row's Report button → the line-break
      // section renders the count (not the not-in-export note).
      const reportBtn = doc.querySelector('.season-match-report');
      if (reportBtn) {
        clickOn(win, reportBtn);
        await sleep(350);
        ok('DQU-4d THE MATCH-DAY PIN: the report\'s line-break section populates (attributed count, not the re-export note)',
          !!capturedReportHtml && /line-breaking passes attributed to exported players/.test(capturedReportHtml) &&
          !/not in this export/.test(capturedReportHtml),
          'captured=' + (!!capturedReportHtml) + ' note=' +
          (!!capturedReportHtml && /not in this export/.test(capturedReportHtml)));
      } else {
        ok('DQU-4d THE MATCH-DAY PIN: the report\'s line-break section populates', false, 'no Report button (RED)');
      }

      // --- DQU-6: remove a match re-renders the panel --------------------------------
      const removeBtn = doc.querySelector('.season-match-remove');
      if (removeBtn) {
        clickOn(win, removeBtn);
        await sleep(150);
        const rows = sectionEl(doc).querySelectorAll('.dq-match-row').length;
        ok('DQU-6a removing a match re-renders the panel (3 → 2 rows)',
          rows === 2, 'rows=' + rows);
        ok('DQU-6b the removed match\'s gaps left the totals strip',
          /2 of 2 matches without a recorded line/.test(sectionEl(doc).textContent),
          sectionEl(doc).textContent.replace(/\s+/g, ' ').slice(0, 160));
      } else {
        ok('DQU-6a removing a match re-renders the panel', false, 'no remove button (RED)');
        ok('DQU-6b the removed match\'s gaps left the totals strip', false, 'no remove button (RED)');
      }

      // --- DQU-7: determinism ----------------------------------------------------------
      const first = sectionEl(doc).innerHTML;
      clickOn(win, doc.getElementById('btnCloseSeasonModal'));
      await sleep(30);
      clickOn(win, doc.getElementById('btnSeasonView'));
      await sleep(50);
      ok('DQU-7a close + reopen the Season view → the section is byte-identical',
        sectionEl(doc).innerHTML === first);
    }
    dom.window.close();
  }

  // --- DQU-5: K1 boots --------------------------------------------------------------
  {
    const { dom, win, doc } = await boot([sess1], 'data-quality.js');
    clickOn(win, doc.getElementById('btnSeasonView'));
    await sleep(50);
    clickOn(win, doc.getElementById('btnAddSeasonMatches'));
    await sleep(300);
    const el = sectionEl(doc);
    ok('DQU-5a without data-quality.js the section renders the honest engine-absent note',
      !!el && /data-quality\.js/.test(el.textContent) && /not loaded/.test(el.textContent));
    ok('DQU-5b nothing crashes: the season stats still render (player rows)',
      !!el && doc.querySelectorAll('.sn-player-link').length >= 1);
    ok('DQU-5c the shot map still renders',
      !!el && !!doc.querySelector('.sm-pitch, #seasonShotMap svg'));
    dom.window.close();
  }
  {
    const { dom, win, doc } = await boot([sess1], 'line-break.js');
    clickOn(win, doc.getElementById('btnSeasonView'));
    await sleep(50);
    clickOn(win, doc.getElementById('btnAddSeasonMatches'));
    await sleep(300);
    const el = sectionEl(doc);
    const t = el ? el.textContent : '';
    ok('DQU-5d without line-break.js the panel renders the per-dimension absent note',
      /line-break\.js/.test(t) && /not loaded/.test(t));
    ok('DQU-5e the other dimensions stay intact (shots + presses cells render)',
      /6 tagged/.test(t) && /4 not placed/.test(t) && /1 linked/.test(t) && /2 unlinked/.test(t));
    ok('DQU-5f the lines dimension renders no guessed numbers (no 1H % disclosure)',
      !!el && el.querySelectorAll('.dq-match-row').length >= 1 && t.indexOf('1H 50%') === -1);
    dom.window.close();
  }

  console.log('\n---- data-quality-ui-check: ' + pass + ' passed, ' + fail + ' failed ----');
  if (fail > 0) {
    console.log('FAILURES:');
    failures.forEach((f) => console.log('  - ' + f));
    process.exit(1);
  }
  process.exit(0);
})().catch((e) => {
  console.error('data-quality-ui-check: harness error — ' + (e && e.stack ? e.stack : e));
  process.exit(2);
});
